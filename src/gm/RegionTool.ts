import type { Vector3 } from "three";
import { RegionsView } from "../board/RegionsView.ts";
import { VolumeShading } from "../board/VolumeShading.ts";
import { Anchor } from "../regions/Anchor.ts";
import { Region, type Whereabouts } from "../regions/Region.ts";
import type { RegionKind } from "../regions/RuleSet.ts";
import type { Settings } from "../settings/Settings.ts";
import type { Square } from "../squares/SquareMap.ts";
import { RegionsPanel } from "./panels/RegionsPanel.ts";

/** A region being put on the board. */
interface InHand {
  readonly region: Region;
  /** What the pointer does: carries it about, points it, adds to its path, or paints its squares. */
  step: "spot" | "aim" | "path" | "paint";
  /** The points of a path that have been clicked. The one under the pointer comes after them. */
  readonly points: Vector3[];
  /** How it was before, unless it is new. */
  readonly before?: { where: Whereabouts; isRing: boolean };
  /** Whether the stroke being painted adds squares, or takes them away. */
  adds?: boolean;
}

/**
 * A prototype for laying regions on the board: which there are, and the one being placed.
 * They are only in the GM's window for now. They aren't saved, and can't be undone.
 */
export class RegionTool {
  readonly view = new RegionsView();
  readonly panel: RegionsPanel;
  private readonly regions: Region[] = [];
  private chosen?: Region;
  private inHand?: InHand;
  private readonly squareSize: number;
  private readonly inView: () => readonly Square[];
  private readonly onTakeUp: () => void;
  private readonly onChange: () => void;
  private readonly settings: Settings;
  private made = 0;

  private static readonly COLORS = ["#ff7a1a", "#3fa7ff", "#a45cff", "#2fbf71", "#e0457b"];

  /** inView: the squares on show. onTakeUp: told when a region starts to follow the pointer. onChange: told when there is something new to draw. */
  constructor(settings: Settings, squareSize: number, inView: () => readonly Square[], onTakeUp: () => void, onChange: () => void) {
    this.settings = settings;
    this.squareSize = squareSize;
    this.inView = inView;
    this.onTakeUp = onTakeUp;
    this.onChange = onChange;
    this.panel = new RegionsPanel({
      start: (kind) => this.start(kind),
      move: (region) => this.takeUp(region, region.placing === "paint" ? "paint" : "spot"),
      remove: (region) => { this.drop(region); this.show(); },
      choose: (region) => { this.letGo(); this.chosen = region; this.show(); },
      changed: () => this.draw(),
      done: () => this.finish(),
      setRing: (region, isRing) => this.setRing(region, isRing),
    }, VolumeShading.MOST);
    this.follow();
  }

  /** After a change in the settings. Regions already there keep to the rules they were made for. */
  follow(): void {
    this.panel.offer(this.settings.ruleSet);
    this.view.strength = this.settings.regionStrength;
    this.draw();
  }

  /** Whether a region is following the pointer. */
  get isPlacing(): boolean {
    return this.inHand !== undefined;
  }

  get isPainting(): boolean {
    return this.inHand?.step === "paint";
  }

  /** Whether squares are being painted as the pointer passes over them. */
  get isStroking(): boolean {
    return this.inHand?.adds !== undefined;
  }

  /** What to do next, while a region is in hand. */
  get advice(): string {
    if (!this.inHand) return "";
    const { region, step, points } = this.inHand, what = region.template.label.toLowerCase();
    if (step === "paint") {
      const count = region.where.squares.size;
      return `${count === 0 ? "" : `${count} square${count === 1 ? "" : "s"}. `}Click squares, or drag over them, to add them or take them away. Press Enter when done.`;
    }
    if (step === "path") {
      if (points.length === 0) return `Click where the ${what} starts. Press Escape to give up.`;
      return `${region.rules.inWords(region.pathLength)} long. Click where it goes next. To finish, click the same place again or press Enter. Click the start to close it.`;
    }
    if (step === "aim") return `Point where the ${what} should go, and click. Press Escape to give up.`;
    const part = region.placing === "aim" ? "start" : region.placing === "path" ? "first point" : "middle";
    const places = { middle: "the middle", corner: "a corner", either: "the middle or a corner" }[region.snap];
    return `Click ${places} of a square for the ${part} of the ${what}. Press Escape to give up.`;
  }

  private start(kind: RegionKind): void {
    this.letGo();
    if (this.regions.length >= VolumeShading.MOST) return;
    const rules = this.settings.ruleSet, { label, noun = label } = rules.templates[kind];
    const region = new Region(kind, rules, this.freeName(noun), RegionTool.COLORS[this.made++ % RegionTool.COLORS.length], this.squareSize);
    this.regions.push(region);
    this.begin(region);
  }

  private freeName(label: string): string {
    const taken = new Set(this.regions.map(({ name }) => name));
    let free = label;
    for (let n = 2; taken.has(free); n++) free = `${label} ${n}`;
    return free;
  }

  /** Puts a region on the board from nothing. */
  private begin(region: Region, before?: InHand["before"]): void {
    this.hold({ region, step: region.placing === "aim" ? "spot" : region.placing, points: [], before });
  }

  private takeUp(region: Region, step: "spot" | "paint"): void {
    if (this.inHand?.region === region) return; // it already is
    this.letGo();
    this.hold({ region, step, points: [], before: { where: { ...region.where, squares: new Set(region.where.squares) }, isRing: region.isRing } });
  }

  private hold(inHand: InHand): void {
    this.onTakeUp();
    this.chosen = inHand.region;
    this.inHand = inHand;
    this.show();
  }

  /** Makes a wall a ring, or one that follows a path. Either way it has to be placed afresh. */
  private setRing(region: Region, isRing: boolean): void {
    if (region.isRing === isRing) return;
    const before = this.inHand?.region === region ? this.inHand.before : { where: region.where, isRing: region.isRing };
    region.isRing = isRing;
    region.where = { path: [], isClosed: false, squares: new Set() };
    this.begin(region, before);
  }

  /** Follows the pointer. place: the point on the ground, in the scene's axes. */
  point(square: Square, place: Vector3): void {
    if (!this.inHand || this.isPainting) return;
    const { region, step, points } = this.inHand;
    if (step === "spot") region.moveTo(square, place);
    else if (step === "aim") region.pointAt(place);
    else {
      const anchor = Anchor.nearest(square, place, this.squareSize), last = points.at(-1);
      const isClosed = points.length > 2 && anchor.isAt(points[0]);
      region.where = { ...region.where, isClosed, path: isClosed || (last && anchor.isAt(last)) ? [...points] : [...points, anchor.foot] };
    }
    this.draw();
  }

  click(square: Square, place: Vector3): void {
    if (!this.inHand || this.isPainting) return;
    this.point(square, place);
    const { inHand, inHand: { region, step, points } } = this;
    if (step === "path") {
      const { path, isClosed } = region.where;
      if (isClosed || path.length === points.length) this.finish(); // back at the start, or at the last point again
      else points.push(path.at(-1)!);
    } else if (step === "spot" && region.placing === "aim" && !inHand.before) {
      inHand.step = "aim";
    } else {
      this.inHand = undefined;
    }
    this.show();
  }

  /** Begins to paint, at a square: it is added, or taken away if it was there. */
  startStroke(square: Square): void {
    if (!this.inHand) return;
    this.inHand.adds = !this.inHand.region.where.squares.has(square);
    this.stroke(square);
  }

  /** Goes on doing the same to each square passed over. */
  stroke(square: Square): void {
    if (!this.inHand || this.inHand.adds === undefined) return;
    const { region, adds } = this.inHand, squares = new Set(region.where.squares);
    if (squares.has(square) === adds) return;
    if (adds) squares.add(square);
    else squares.delete(square);
    region.where = { ...region.where, squares };
    this.draw();
  }

  endStroke(): void {
    if (this.inHand) this.inHand.adds = undefined;
  }

  /** Leaves a path or a painting as it is. If that isn't enough to make a shape, gives up on it. */
  finish(): void {
    if (!this.inHand) return;
    const { region, step, points } = this.inHand;
    if (step === "path" && points.length >= 2) region.where = { ...region.where, path: [...points] };
    else if (step !== "paint" || region.where.squares.size === 0) return this.giveUp();
    this.inHand = undefined;
    this.show();
  }

  /** On being interrupted, or on Escape. A path or a painting is kept, as it may have been much work. */
  letGo(): void {
    if (this.isPainting || this.inHand?.step === "path") this.finish();
    else this.giveUp();
  }

  /** A new region goes, and one that was being changed goes back to how it was. */
  private giveUp(): void {
    if (!this.inHand) return;
    const { region, before } = this.inHand;
    this.inHand = undefined;
    if (before) Object.assign(region, before);
    else this.drop(region);
    this.show();
  }

  private drop(region: Region): void {
    this.regions.splice(this.regions.indexOf(region), 1);
    if (this.chosen === region) this.chosen = undefined;
    if (this.inHand?.region === region) this.inHand = undefined;
  }

  private show(): void {
    this.panel.show(this.regions, this.chosen, this.inHand?.step === "path" || this.isPainting);
    this.draw();
  }

  /** Draws the regions afresh, as after a change in which squares are on show. */
  draw(): void {
    this.view.show(this.regions, this.inView());
    this.onChange();
  }
}
