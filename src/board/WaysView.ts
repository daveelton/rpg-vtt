import { Group } from "three";
import type { Options } from "../game/Options.ts";
import { Html } from "../page/Html.ts";
import type { Challenge, Routes, Square } from "../squares/SquareMap.ts";
import { PathView } from "./PathView.ts";

/** Shows the ways a token could go to a square, on the board and in words. */
export class WaysView {
  static readonly EASY = "#ffd34d";
  static readonly HARD = "#ff6a1f";

  readonly group = new Group();
  private readonly easy = new PathView(WaysView.EASY, 4, 1);
  private readonly hard = new PathView(WaysView.HARD, 11, 0); // wide enough to show either side of the easy way

  constructor() {
    this.group.add(this.hard.group, this.easy.group);
  }

  /** Draws the easy way, and a challenging one if it is worth offering. Gives a line of words for each. */
  show(options: Options | undefined, to: Square | undefined): HTMLElement[] {
    if (!options || !to) {
      this.easy.show([]);
      this.hard.show([]);
      return [];
    }
    const ways: [Routes, string][] = [[options.easy, WaysView.EASY]];
    if (options.hasShortcut(to)) ways.push([options.any, WaysView.HARD]);
    this.easy.show(options.easy.pathTo(to));
    this.hard.show(ways.length > 1 ? options.any.pathTo(to) : []);
    return ways.filter(([routes]) => routes.distanceTo(to) !== undefined).map(([routes, color]) => {
      const line = WaysView.line(color, WaysView.costOf(routes, to));
      if (ways.length > 1 && routes === options.chosen(to)) {
        line.style.fontWeight = "600";
        line.append(` (${options.token.details.name} goes this way)`);
      }
      return line;
    });
  }

  /** A line of words, with a dash of colour before it to say what it is about. */
  static line(color: string | undefined, text: string): HTMLElement {
    if (!color) return Html.make("div", {}, text);
    const key = Html.make("span", { className: "key" });
    key.style.background = color;
    return Html.make("div", {}, key, ` ${text}`);
  }

  private static costOf(routes: Routes, to: Square): string {
    const squares = routes.distanceTo(to)!, challenges = routes.challengesTo(to);
    const climbed = routes.climbedTo(to), used = routes.costTo(to);
    const count = `${squares} square${squares === 1 ? "" : "s"}${climbed > 0 ? `, with an easy climb of ${climbed.toFixed(1)} m` : ""}`;
    if (challenges.length === 0) return used === squares ? count : `${count}: uses ${used}`;
    const names = challenges.map(({ kind, metres }: Challenge) => (kind === "ground" ? "marked" : `${metres.toFixed(1)} m ${kind}`));
    return `${count}, ${challenges.length} challenging (${names.join(", ")}): uses ${used}`;
  }
}
