import type { Place, Square } from "../squares/SquareMap.ts";

/**
 * What a scene's markers file says: for each room, names and places the maker of the
 * map suggests for tokens. Places are in the room's own axes, in metres.
 */
export type MarkerList = Record<string, { name?: string; at: Place; /** Where the players start, and not a suggestion for a token. */ start?: boolean }[]>;

/** A suggestion for a token: only a name, on a square. For the GM to use as often as they like, or ignore. */
export interface Marker {
  name: string;
  square: Square;
  /** Whether it is where the players start, however many there are. A map may have several such places, and the first is used. */
  isStart: boolean;
}
