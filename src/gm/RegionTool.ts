import type { Vector3 } from "three";
import { RegionsView } from "../board/RegionsView.ts";
import { VolumeShading } from "../board/VolumeShading.ts";
import { Region, type RegionKind } from "../regions/Region.ts";
import type { Square } from "../squares/SquareMap.ts";
import type { Settings } from "../settings/Settings.ts";
import { RegionsPanel } from "./panels/RegionsPanel.ts";

/**
 * A prototype for laying regions on the board: which there are, and the one being placed.
 * They are only in the GM's window for now. They aren't saved, and can't be undone.
 */
export class RegionTool {
  readonly view = new RegionsView();
  readonly panel: RegionsPanel;
  private readonly regions: Region[] = [];
  private chosen?: Region;
  /** The region following the pointer, and whether it is the anchor or a cone's aim that does. before: where it was, unless it is new. */
  private inHand?: { region: Region; step: "anchor" | "aim"; before?: Pick<Region, "anchor" | "aim"> };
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
      move: (region) => this.takeUp(region, { anchor: region.anchor, aim: region.aim }),
      remove: (region) => { this.drop(region); this.show(); },
      choose: (region) => { this.chosen = region; this.show(); },
      changed: () => this.draw(),
    });
    this.follow();
  }

  /** After a change in the settings. Regions already there keep to the rules they were made for. */
  follow(): void {
    this.panel.offer(this.settings.ruleSet);
    this.view.strength = this.settings.regionStrength;
    this.draw();
  }

  get isAiming(): boolean {
    return this.inHand !== undefined;
  }

  /** What to do next, while a region is in hand. */
  get advice(): string {
    if (!this.inHand) return "";
    const { region, step } = this.inHand;
    return step === "aim" ? "Point where the cone should go, and click. Press Escape to give up."
      : `Click the middle or a corner of a square for the ${region.kind === "cone" ? "tip" : "middle"} of the ${region.kind}. Press Escape to give up.`;
  }

  private start(kind: RegionKind): void {
    if (this.regions.length >= VolumeShading.MOST) return;
    this.letGo();
    const color = RegionTool.COLORS[this.made++ % RegionTool.COLORS.length];
    const region = new Region(kind, this.settings.ruleSet, `${kind[0].toUpperCase()}${kind.slice(1)} ${this.made}`, color, this.squareSize);
    this.regions.push(region);
    this.takeUp(region);
  }

  private takeUp(region: Region, before?: Pick<Region, "anchor" | "aim">): void {
    this.letGo();
    this.onTakeUp();
    this.chosen = region;
    this.inHand = { region, step: "anchor", before };
    this.show();
  }

  /** Follows the pointer. place: the point on the ground, in the scene's axes. */
  point(square: Square, place: Vector3): void {
    if (!this.inHand) return;
    const { region, step } = this.inHand;
    if (step === "aim") region.aim = place;
    else region.moveTo(square, place);
    this.draw();
  }

  /** Fixes what follows the pointer: the anchor first, then a cone's aim. */
  click(square: Square, place: Vector3): void {
    if (!this.inHand) return;
    this.point(square, place);
    if (this.inHand.step === "anchor" && this.inHand.region.kind === "cone") this.inHand.step = "aim";
    else this.inHand = undefined;
    this.show();
  }

  /** Gives up placing: a new region goes, and one being moved goes back. */
  letGo(): void {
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
    this.panel.show(this.regions, this.chosen);
    this.draw();
  }

  /** Draws the regions afresh, as after a change in which squares are on show. */
  draw(): void {
    this.view.show(this.regions, this.inView());
    this.onChange();
  }
}
