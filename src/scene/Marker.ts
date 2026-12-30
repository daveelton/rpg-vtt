import type { Place, Square } from "../squares/SquareMap.ts";

/**
 * What a scene's markers file says: for each room, names and places the maker of the
 * map suggests for tokens. Places are in the room's own axes, in metres.
 */
export type MarkerList = Record<string, { name: string; at: Place }[]>;

/** A suggestion for a token: only a name, on a square. For the GM to use as often as they like, or ignore. */
export interface Marker {
  name: string;
  square: Square;
}
