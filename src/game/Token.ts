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
  /** Drawn as a ball that fills its square, as for a flaming sphere, and not as a figure. */
  isBall?: boolean;
}

/** A character or creature on the board. */
export class Token {
  /** The same in every window and every save of a game. */
  readonly id: number;
  details: TokenDetails;
  square: Square;
  /** How far it went the last time it was moved. None if it hasn't been, or was put somewhere there was no way to. */
  lastMove?: Moved;

  /** How far it last went, in words, if it has been moved. */
  get lastMoved(): string | undefined {
    if (!this.lastMove) return undefined;
    const { squares, used } = this.lastMove;
    return `${squares} square${squares === 1 ? "" : "s"}${used === squares ? "" : `, using ${used}`}`;
  }

  /** What the players may know of it once they see it. How far it can go is told only of their own. */
  get detailsForPlayers(): TokenDetails {
    const { name, color, isPlayer, isBall, move, run } = this.details;
    return isPlayer ? { name, color, isPlayer, isBall, move, run } : { name, color, isPlayer, isBall };
  }

  constructor(id: number, details: TokenDetails, square: Square) {
    this.id = id;
    this.details = details;
    this.square = square;
  }
}
