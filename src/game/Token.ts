import type { Square } from "../squares/SquareMap.ts";

/** How far a token can go, in squares of movement. */
export interface Ranges { move: number; run: number }

/** What the GM sets for a token. A range left out is the game's usual one. */
export interface TokenDetails extends Partial<Ranges> {
  name: string;
  color: string;
  /** Whether a player runs it. All the others can be hidden at once. */
  isPlayer: boolean;
  /** Kept from the players, whatever else is shown. */
  hidden?: boolean;
}

/** A character or creature on the board. */
export class Token {
  /** The same in every window and every save of a game. */
  readonly id: number;
  details: TokenDetails;
  square: Square;

  constructor(id: number, details: TokenDetails, square: Square) {
    this.id = id;
    this.details = details;
    this.square = square;
  }
}
