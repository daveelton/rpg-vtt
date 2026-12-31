import type { Square } from "../squares/SquareMap.ts";

/** How far a token can go, in squares of movement. */
export interface Ranges { move: number; run: number }

/** How far a token went: in squares, and in movement used up, which challenging moves add to. */
export interface Moved { squares: number; used: number }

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
  /** How far it went the last time it was moved. None if it hasn't been, or was put somewhere there was no way to. */
  lastMove?: Moved;

  constructor(id: number, details: TokenDetails, square: Square) {
    this.id = id;
    this.details = details;
    this.square = square;
  }
}
