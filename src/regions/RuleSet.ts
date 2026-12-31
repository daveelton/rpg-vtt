import type { RegionKind } from "./Region.ts";
import type { ConeEnd } from "./Volume.ts";

/** How a rule set would have a shape to begin with, in squares, and what of it people usually choose. */
export interface Template {
  /** A sphere's radius, a cone's length or a cube's side. */
  size: number;
  /** Across a cone's far end. Left out, it is always as wide as it is long. */
  width?: number;
  end?: ConeEnd;
  /** Of a cone's tip above the ground, in metres. On the ground if left out, so that it is its full width there. */
  height?: number;
  /** The most that its size is likely to be. */
  most: number;
  step: number;
  /** size: its size is all there is to choose. fixed: nothing is. everything: there is no usual way, so show it all. Or a few sizes with names. */
  choice: "size" | "fixed" | "everything" | { name: string; size: number }[];
}

export type RuleSetName = "d20" | "swade" | "other";

/** What a family of games has in common, so that the app can offer what its players are likely to need. */
export class RuleSet {
  readonly name: RuleSetName;
  readonly title: string;
  /** The shapes it uses. */
  readonly templates: Partial<Record<RegionKind, Template>>;
  /** What a square stands for, if its rules are written in feet. */
  private readonly feet?: number;

  private constructor(name: RuleSetName, title: string, templates: Partial<Record<RegionKind, Template>>, feet?: number) {
    this.name = name;
    this.title = title;
    this.templates = templates;
    this.feet = feet;
  }

  /** A distance in squares, and in feet if that is how the rules put it. */
  inWords(squares: number): string {
    return `${squares} square${squares === 1 ? "" : "s"}${this.feet ? ` (${squares * this.feet} ft)` : ""}`;
  }

  static readonly ALL: readonly RuleSet[] = [
    // D&D 5e: a cone is as wide at any point as that point is far from its tip.
    new RuleSet("d20", "D20 (D&D 5e)", {
      sphere: { size: 4, most: 20, step: 1, choice: "size" },
      cone: { size: 3, end: "flat", most: 30, step: 1, choice: "size" },
      cube: { size: 3, most: 20, step: 1, choice: "size" },
    }, 5),
    // The printed templates: round ones 2, 4 and 6 across, and one cone.
    new RuleSet("swade", "Savage Worlds (SWADE)", {
      sphere: { size: 2, most: 15, step: 0.5, choice: [{ name: "Small", size: 1 }, { name: "Medium", size: 2 }, { name: "Large", size: 3 }] },
      cone: { size: 9, width: 3, end: "ball", most: 15, step: 0.5, choice: "fixed" },
    }),
    new RuleSet("other", "Other", {
      sphere: { size: 2, most: 15, step: 0.5, choice: "everything" },
      cone: { size: 4, width: 3, end: "arc", height: 1, most: 15, step: 0.5, choice: "everything" },
      cube: { size: 2, most: 15, step: 0.5, choice: "everything" },
    }),
  ];

  static named(name: string | null | undefined): RuleSet {
    return RuleSet.ALL.find((set) => set.name === name) ?? RuleSet.ALL.at(-1)!;
  }
}
