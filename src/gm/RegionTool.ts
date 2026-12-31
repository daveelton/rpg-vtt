import type { Vector3 } from "three";
import { RegionsView } from "../board/RegionsView.ts";
import { VolumeShading } from "../board/VolumeShading.ts";
import type { Game } from "../game/Game.ts";
import type { Token } from "../game/Token.ts";
import { Anchor } from "../regions/Anchor.ts";
import type { Region } from "../regions/Region.ts";
import type { RegionKind } from "../regions/RuleSet.ts";
import type { Settings } from "../settings/Settings.ts";
import type { Square } from "../squares/SquareMap.ts";
import { RegionsPanel } from "./panels/RegionsPanel.ts";

/** How the region being worked on is following the pointer. */
interface InHand {
  /** What the pointer does: carries it about, points it, adds to its path, or paints its squares. */
  step: "spot" | "aim" | "path" | "paint";
  /** Whether it isn't in the game yet. */
  readonly isNew: boolean;
  /** The points of a path that have been clicked. The one under the pointer comes after them. */
  readonly points: Vector3[];
  /** The squares as they were before each stroke of paint. */
  readonly strokes: ReadonlySet<Square>[];
  /** Whether the stroke being painted adds squares, or takes them away. */
  adds?: boolean;
}

/**
 * Lays regions on the board and changes them. The one being worked on is a clone, and
 * goes into the game only once it is in place or a control is let go. So the game, and
 * whoever watches it, never has one that is half done.
 */
export class RegionTool {
  readonly view = new RegionsView();
  readonly panel: RegionsPanel;
  private readonly game: Game;
  /** A clone of the region picked in the list, or a new one. */
  private working?: Region;
  private inHand?: InHand;
  /** The number of the region moved last, unless a token has been moved since. */
  private lastMover?: number;
  private readonly inView: () => readonly Square[];
  private readonly asPlayers: () => boolean;
  private readonly onTakeUp: () => void;
  private readonly onChange: () => void;
  private readonly settings: Settings;

  private static readonly COLORS = ["#ff7a1a", "#3fa7ff", "#a45cff", "#2fbf71", "#e0457b"];

  /** inView: the squares on show. asPlayers: whether to show only what the players see. onTakeUp: told when a region starts to follow the pointer. onChange: told when there is something new to draw. */
  constructor(settings: Settings, game: Game, inView: () => readonly Square[], asPlayers: () => boolean, onTakeUp: () => void, onChange: () => void) {
    this.settings = settings;
    this.game = game;
    this.inView = inView;
    this.asPlayers = asPlayers;
    this.onTakeUp = onTakeUp;
    this.onChange = onChange;
    this.panel = new RegionsPanel({
      start: (kind) => this.start(kind),
      move: (region) => this.takeUp(region, region.placing === "paint" ? "paint" : "spot"),
      remove: (region) => this.remove(region),
      hide: (region) => this.hide(region),
      choose: (region) => { this.letGo(); this.working = region?.clone(); this.show(); },
      changing: () => this.draw(),
      changed: () => this.keep(),
      done: () => this.finish(),
      own: (region, owner) => this.own(region, owner),
      carry: (region, isCarried) => this.carry(region, isCarried),
      setRing: (region, isRing) => this.setRing(region, isRing),
    }, VolumeShading.MOST);
    this.followSettings();
  }

  /** After a change in the settings. Regions already there keep to the rules they were made for. */
  followSettings(): void {
    this.panel.offer(this.settings.ruleSet);
    this.view.strength = this.settings.regionStrength;
    this.draw();
  }

  /** After a change to the regions in the game, which may have been to take one back. */
  followGame(): void {
    if (!this.inHand) this.working = this.inGame(this.working)?.clone();
    this.show();
  }

  private inGame(region: Region | undefined): Region | undefined {
    return this.game.regions.find(({ id }) => id === region?.id);
  }

  /** Those in the game, with the one being worked on as it is now. */
  private get regions(): Region[] {
    const { working } = this, all = this.game.regions.map((region) => (region.id === working?.id ? working : region));
    return working && !all.includes(working) ? [...all, working] : all;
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
    if (!this.inHand || !this.working) return "";
    const { working: region, inHand: { step, points } } = this, what = region.template.label.toLowerCase();
    if (step === "paint") {
      const count = region.where.squares.size;
      return `${count === 0 ? "" : `${count} square${count === 1 ? "" : "s"}. `}Click squares, or drag over them, to add them or take them away. Press Enter when done.`;
    }
    if (step === "path") {
      if (points.length === 0) return `Click where the ${what} starts. Press Escape to give up.`;
      return `${region.rules.inWords(region.face!.long)} long, area ${region.rules.areaInWords(region.face!.area)}. Click where it goes next. To finish, click the same place again or press Enter. Click the start to close it.`;
    }
    if (step === "aim") return `${this.inHand.isNew ? "" : `${region.rules.inWords(this.farMoved ?? 0)} from where it was. `}Point where the ${what} should go, and click. Press Escape to give up.`;
    const part = region.placing === "aim" ? "start" : region.placing === "path" ? "first point" : "middle";
    const places = { middle: "the middle", corner: "a corner", either: "the middle or a corner" }[region.snap];
    const far = this.farMoved;
    return `${far === undefined ? "" : `${region.rules.inWords(far)} from where it was. `}Click ${places} of a square for the ${part} of the ${what}. Press Escape to give up.`;
  }

  /** How far the region in hand is from where it was, if it was anywhere. */
  private get farMoved(): number | undefined {
    const before = this.inHand && ["spot", "aim"].includes(this.inHand.step) && !this.inHand.isNew ? this.inGame(this.working) : undefined;
    return before && this.working!.distanceFrom(before, this.game.rules);
  }

  /** How far the region moved last went, in words. */
  get lastMoved(): string | undefined {
    const region = this.game.regions.find(({ id }) => id === this.lastMover);
    return region?.lastMove ? `${region.name} last moved ${region.rules.inWords(region.lastMove)}.` : undefined;
  }

  /** A token has been moved since. */
  forgetMover(): void {
    this.lastMover = undefined;
  }

  /** What a click on a region on the board would do. */
  adviceOn(region: Region): string {
    const { name = region.name, owner, placing = region.placing } = this.inGame(region) ?? {};
    const whose = this.game.tokens.find(({ id }) => id === owner)?.details.name;
    return `${name}${whose ? `, owned by ${whose}` : ""}. ${placing === "paint" ? "Click to find it in the list." : "Click to move it."}`;
  }

  /** What stepBack would take back, if a region is in hand. */
  get lastStep(): string | undefined {
    if (!this.inHand) return undefined;
    return this.inHand.points.length > 0 ? "point" : this.inHand.strokes.length > 0 ? "painting" : "placing";
  }

  private start(kind: RegionKind): void {
    this.letGo();
    const { regions } = this.game;
    if (this.isFull) return;
    const rules = this.settings.ruleSet, { label, noun = label } = rules.templates[kind];
    const color = RegionTool.COLORS.find((c) => !regions.some((region) => region.color === c)) ?? RegionTool.COLORS[regions.length % RegionTool.COLORS.length];
    this.begin(this.game.newRegion(kind, rules, noun, color), true);
  }

  /** Whether there are as many regions as can be drawn. */
  private get isFull(): boolean {
    return this.game.regions.length >= VolumeShading.MOST;
  }

  /** Gives a token an area round it, which goes where it goes. */
  surround(token: Token): void {
    this.letGo();
    if (!this.isFull) {
      const rules = this.settings.ruleSet, region = this.game.newRegion("sphere", rules, "Area", token.details.color);
      region.sizes.radius = rules.around;
      region.owner = token.id;
      region.isCarried = true;
      this.working = region;
      this.keep();
    }
    this.panel.reveal();
  }

  /** Gives the region being worked on to a token, or to the GM, who carries nothing. */
  private own(region: Region, owner: number | undefined): void {
    region.owner = owner;
    this.carry(region, region.isCarried && owner !== undefined);
  }

  /** Has its owner carry the region being worked on, or leaves it where it is. */
  private carry(region: Region, isCarried: boolean): void {
    region.isCarried = isCarried;
    if (isCarried) region.lastMove = undefined; // its owner's moves are what count now
    if (this.inHand && isCarried) this.putDown();
    else this.keep();
  }

  /** Puts a region on the board from nothing. */
  private begin(region: Region, isNew: boolean): void {
    this.hold(region, region.placing === "aim" ? "spot" : region.placing, isNew);
  }

  /** On a click on the board: takes a region up, to be put somewhere else. A painting is only shown in the list. */
  pick(clicked: Region): void {
    const region = this.inGame(clicked); // what was clicked may be only what the players see of it
    if (!region) return;
    if (region.placing === "paint") {
      this.working = region.clone();
      this.show();
    } else this.takeUp(region, "spot");
    this.panel.reveal();
  }

  private takeUp(region: Region, step: "spot" | "paint"): void {
    if (this.inHand && this.working?.id === region.id) return; // it already is
    this.letGo();
    this.hold(region.clone(), step, false);
  }

  private hold(region: Region, step: InHand["step"], isNew: boolean): void {
    this.onTakeUp();
    this.working = region;
    this.inHand = { step, isNew, points: [], strokes: [] };
    this.show();
  }

  /** Makes a wall a ring, or one that follows a path. Either way it has to be placed afresh. */
  private setRing(region: Region, isRing: boolean): void {
    if (region.isRing === isRing) return;
    region.isRing = isRing;
    region.lastMove = undefined;
    region.isCarried = false; // a path can't be
    region.where = { path: [], isClosed: false, squares: new Set() };
    this.begin(region, this.inHand?.isNew ?? false);
  }

  /** Follows the pointer. place: the point on the ground, in the scene's axes. */
  point(square: Square, place: Vector3): void {
    if (!this.inHand || !this.working || this.isPainting) return;
    const { working: region, inHand: { step, points } } = this;
    if (step === "spot") region.moveTo(square, place);
    else if (step === "aim") region.pointAt(place);
    else {
      const anchor = Anchor.nearest(square, place, this.game.squares.squareSize), last = points.at(-1);
      const isClosed = points.length > 2 && anchor.isAt(points[0]);
      region.where = { ...region.where, isClosed, path: isClosed || (last && anchor.isAt(last)) ? [...points] : [...points, anchor.foot] };
    }
    this.draw();
  }

  click(square: Square, place: Vector3): void {
    if (!this.inHand || !this.working || this.isPainting) return;
    this.point(square, place);
    const { working: region, inHand, inHand: { step, points } } = this;
    if (step === "path") {
      const { path, isClosed } = region.where;
      if (isClosed || path.length === points.length) return this.finish(); // back at the start, or at the last point again
      points.push(path.at(-1)!);
    } else if (step === "spot" && region.placing === "aim") {
      inHand.step = "aim";
    } else return this.putDown();
    this.show();
  }

  /** Begins to paint, at a square: it is added, or taken away if it was there. */
  startStroke(square: Square): void {
    if (!this.inHand || !this.working) return;
    const { squares } = this.working.where;
    this.inHand.strokes.push(squares);
    this.inHand.adds = !squares.has(square);
    this.stroke(square);
  }

  /** Goes on doing the same to each square passed over. */
  stroke(square: Square): void {
    if (!this.working || this.inHand?.adds === undefined) return;
    const { working: region, inHand: { adds } } = this, squares = new Set(region.where.squares);
    if (squares.has(square) === adds) return;
    if (adds) squares.add(square);
    else squares.delete(square);
    region.where = { ...region.where, squares };
    this.draw();
  }

  endStroke(): void {
    if (this.inHand) this.inHand.adds = undefined;
  }

  /** Takes back the last point or stroke of what is in hand. With none left, gives up on it. */
  stepBack(): void {
    if (!this.inHand || !this.working) return;
    const { working: region, inHand: { points, strokes } } = this;
    if (points.length > 0) {
      points.pop();
      region.where = { ...region.where, isClosed: false, path: [...points] };
    } else if (strokes.length > 0) {
      region.where = { ...region.where, squares: strokes.pop()! };
    } else return this.giveUp();
    this.show();
  }

  /** Leaves a path or a painting as it is. If that isn't enough to make a shape, gives up on it. */
  finish(): void {
    if (!this.inHand || !this.working) return;
    const { working: region, inHand: { step, points } } = this;
    if (step === "path" && points.length >= 2) region.where = { ...region.where, path: [...points] };
    else if (step !== "paint" || region.where.squares.size === 0) return this.giveUp();
    this.putDown();
  }

  /** On being interrupted, or on Escape. A path or a painting is kept, as it may have been much work. */
  letGo(): void {
    if (this.isPainting || this.inHand?.step === "path") this.finish();
    else this.giveUp();
  }

  /** A new region goes, and one that was being changed goes back to how it was. */
  private giveUp(): void {
    if (!this.inHand) return;
    this.inHand = undefined;
    this.followGame();
  }

  /** The region is in place. */
  private putDown(): void {
    const far = this.farMoved;
    if (far) {
      this.working!.lastMove = far;
      this.lastMover = this.working!.id;
    }
    this.inHand = undefined;
    this.keep();
  }

  /** Puts the region being worked on into the game, unless it is still in hand. */
  private keep(): void {
    if (this.working && !this.inHand) this.game.putRegion(this.working.clone());
    this.show();
  }

  /** Hides a region from the players, or shows it. One in hand is hidden from the moment it is in place. */
  private hide(region: Region): void {
    const changed = region.id === this.working?.id ? this.working : region.clone();
    changed.hidden = !changed.hidden;
    if (changed === this.working) this.keep();
    else this.game.putRegion(changed);
  }

  private remove(region: Region): void {
    if (this.working?.id === region.id) this.working = this.inHand = undefined;
    this.game.removeRegion(region);
    this.show();
  }

  private show(): void {
    this.panel.show(this.regions, this.working, this.game.tokens, this.inHand?.step === "path" || this.isPainting);
    this.draw();
  }

  /** Draws the regions afresh, as after a change in which squares are on show. */
  draw(): void {
    const { game, working, inHand } = this;
    if (working) this.panel.measure(working);
    if (this.asPlayers()) {
      // One in hand still shows, or there would be no seeing where it goes.
      const others = game.regionsSeen.filter(({ id }) => !inHand || id !== working?.id);
      this.view.show(inHand && working ? [...others, working] : others, this.inView());
    } else {
      this.view.show(this.regions, this.inView(), (region) => !game.seenOfRegion(region));
    }
    this.onChange();
  }
}
