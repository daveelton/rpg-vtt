import { Routes, type CountingRules, type Square } from "../squares/SquareMap.ts";
import type { Ranges, Token } from "./Token.ts";

/** Which of a token's two ranges a square is in. */
export type Range = "move" | "run" | "beyond";

/**
 * Everything a token could do from where it stands. Ranges are a guide: they are
 * shown, and nothing is refused.
 */
export class Options {
  readonly token: Token;
  readonly ranges: Ranges;
  readonly easy: Routes;
  /** Ways that may include challenging moves. */
  readonly any: Routes;

  constructor(token: Token, ranges: Ranges, rules: CountingRules, hardGround: ReadonlySet<Square>) {
    this.token = token;
    this.ranges = ranges;
    this.easy = new Routes(token.square, rules, true, hardGround);
    this.any = new Routes(token.square, rules, false, hardGround);
  }

  rangeOf(square: Square): Range {
    const cost = this.any.costTo(square);
    return cost <= this.ranges.move ? "move" : cost <= this.ranges.run ? "run" : "beyond";
  }

  /** Whether a challenging way there is worth offering beside the easy one. */
  hasShortcut(square: Square): boolean {
    return this.any.beats(this.easy, square);
  }

  /** The way the token takes: the easy one if it can be done at a run, or else the cheaper. */
  chosen(square: Square): Routes {
    return this.easy.costTo(square) <= this.ranges.run || !this.hasShortcut(square) ? this.easy : this.any;
  }
}
