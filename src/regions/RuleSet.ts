import type { Ranges } from "../game/Token.ts";
import { USUAL_RULES, type CountingRules } from "../squares/SquareMap.ts";
import type { ConeEnd } from "./Volume.ts";

export type RegionKind = "sphere" | "cone" | "cube" | "cylinder" | "line" | "wall" | "painted";

/** Something about a region that can be set. All are in squares, but for turn, which is in degrees. */
export type Measure = "radius" | "length" | "width" | "side" | "up" | "down" | "lift" | "turn";

export type Sizes = Partial<Record<Measure, number>>;

/** How a rule set would have a shape to begin with, and what of it people usually choose. */
export interface Template {
  /** What the rules call it. */
  label: string;
  /** What to call one of them, if that is something else. */
  noun?: string;
  /** A cone with no width is always as wide as it is long. */
  sizes: Sizes;
  /** What is on show. The rest is folded away. */
  main: readonly Measure[];
  /** Sizes with names, for a shape that comes in only a few. */
  presets?: readonly { name: string; sizes: Sizes }[];
  end?: ConeEnd;
}

export type RuleSetName = "d20" | "swade" | "other";

/** What a family of games has in common, so that the app can offer what its players are likely to need. */
export class RuleSet {
  readonly name: RuleSetName;
  readonly title: string;
  readonly templates: Readonly<Record<RegionKind, Template>>;
  /** The shapes, those wanted most often first. */
  readonly order: readonly RegionKind[];
  /** The least that a size changes by, in squares. */
  readonly step: number;
  /** What a square stands for, if its rules are written in feet. */
  private readonly feet?: number;
  /** The radius, from its middle, that an area carried by a token starts with. */
  readonly around: number;
  /** How it counts movement. */
  readonly rules: CountingRules;
  /** How far most characters can go. */
  readonly ranges: Ranges = { move: 6, run: 12 };

  private constructor(
    name: RuleSetName, title: string, order: readonly RegionKind[], step: number, templates: Record<RegionKind, Template>,
    around: number, feet?: number, rules: Partial<CountingRules> = {},
  ) {
    this.name = name;
    this.title = title;
    this.order = order;
    this.step = step;
    this.templates = templates;
    this.around = around;
    this.feet = feet;
    this.rules = { ...USUAL_RULES, ...rules };
  }

  /** A distance in squares, and in feet if that is how the rules put it. */
  inWords(squares: number): string {
    const tidy = (value: number) => Math.round(value * 10) / 10;
    return `${tidy(squares)} square${tidy(squares) === 1 ? "" : "s"}${this.feet ? ` (${tidy(squares * this.feet)} ft)` : ""}`;
  }

  /** An area in squares, and in square feet if its rules are written in feet. */
  areaInWords(squares: number): string {
    const tidy = (value: number) => Math.round(value * 10) / 10;
    return `${tidy(squares)} square${tidy(squares) === 1 ? "" : "s"}${this.feet ? ` (${Math.round(squares * this.feet ** 2)} sq ft)` : ""}`;
  }

  static readonly ALL: readonly RuleSet[] = [
    // D&D 5e. A cone is as wide at any point as that point is far from its tip. The order is by how many
    // spells use each, with cones moved up as so many monsters breathe them.
    new RuleSet("d20", "D20 (D&D 5e)", ["sphere", "cone", "cube", "cylinder", "wall", "line", "painted"], 1, {
      sphere: { label: "Sphere", sizes: { radius: 4 }, main: ["radius"] },
      cone: { label: "Cone", sizes: { length: 3 }, main: ["length"], end: "flat" },
      cube: { label: "Cube", sizes: { side: 4 }, main: ["side"] },
      cylinder: { label: "Cylinder", sizes: { radius: 1, up: 8 }, main: ["radius", "up"] },
      wall: { label: "Wall", sizes: { width: 0.2, up: 4, radius: 2 }, main: ["radius", "up"] },
      line: { label: "Line", sizes: { length: 12, width: 1, up: 1 }, main: ["length"] },
      painted: { label: "Paint", noun: "Shape", sizes: { up: 4 }, main: ["up"] },
      // An area is measured from the edge of a creature's space, half a square out. This is 10 ft.
      // Every diagonal is one square, unless a table takes up the other way, which is optional.
    }, 2.5, 5, { everySecondDiagonalIsTwo: false }),
    // The printed templates: round ones 2, 4 and 6 across, one cone and one stream. The rest have no usual size.
    new RuleSet("swade", "Savage Worlds (SWADE)", ["sphere", "cone", "line", "wall", "painted", "cylinder", "cube"], 0.5, {
      sphere: {
        label: "Blast", sizes: { radius: 2 }, main: [],
        presets: [{ name: "Small", sizes: { radius: 1 } }, { name: "Medium", sizes: { radius: 2 } }, { name: "Large", sizes: { radius: 3 } }],
      },
      cone: { label: "Cone", sizes: { length: 9, width: 3 }, main: [], end: "ball" },
      line: { label: "Stream", sizes: { length: 12, width: 1, up: 1 }, main: [] },
      wall: { label: "Barrier", sizes: { width: 0.1, up: 1, radius: 1 }, main: ["radius", "up"] },
      painted: { label: "Paint", noun: "Shape", sizes: { up: 1 }, main: ["up"] },
      cylinder: { label: "Cylinder", sizes: { radius: 2, up: 2 }, main: ["radius", "up", "down"] },
      cube: { label: "Cube", sizes: { side: 2 }, main: ["side"] },
    }, 2),
    new RuleSet("other", "Other", ["sphere", "cone", "cube", "cylinder", "line", "wall", "painted"], 0.5, {
      sphere: { label: "Sphere", sizes: { radius: 2 }, main: ["radius", "lift"] },
      cone: { label: "Cone", sizes: { length: 4, width: 3, lift: 0.5 }, main: ["length", "width", "lift"], end: "arc" },
      cube: { label: "Cube", sizes: { side: 2 }, main: ["side", "turn", "lift"] },
      cylinder: { label: "Cylinder", sizes: { radius: 2, up: 4 }, main: ["radius", "up", "down"] },
      line: { label: "Line", sizes: { length: 6, width: 1, up: 1 }, main: ["length", "width", "up", "lift"] },
      wall: { label: "Wall", sizes: { width: 0.5, up: 2, radius: 2 }, main: ["radius", "width", "up", "down"] },
      painted: { label: "Paint", noun: "Shape", sizes: { up: 2 }, main: ["up", "down"] },
    }, 2),
  ];

  static named(name: string | null | undefined): RuleSet {
    return RuleSet.ALL.find((set) => set.name === name) ?? RuleSet.ALL.at(-1)!;
  }
}
