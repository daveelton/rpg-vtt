import type { Square } from "../squares/SquareMap.ts";

export interface TokenDetails {
  name: string;
  color: string;
  /** Whether a player runs it. All the others can be hidden at once. */
  isPlayer: boolean;
  /** Squares it can move, and squares it can go at a run. */
  move: number;
  run: number;
}

/** A character or creature on the board. */
export class Token {
  readonly details: TokenDetails;
  square: Square;

  constructor(details: TokenDetails, square: Square) {
    this.details = details;
    this.square = square;
  }
}
