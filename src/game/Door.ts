import type { Square } from "../squares/SquareMap.ts";

/** A door as the game knows it: which rooms it is seen from, and which moves it stands in the way of when shut. */
export class Door {
  /** The same in every window and every save of a game. */
  readonly id: string;
  /** What it is called, for people to read. */
  readonly title: string;
  /** The room it belongs to, and the one it leads to if there is one. It can be seen from either. */
  readonly rooms: readonly string[];
  /** Pairs of squares that can't be moved between while it is shut. None for a door that leads nowhere. */
  readonly crossings: readonly (readonly [Square, Square])[];

  constructor(id: string, title: string, rooms: readonly string[], crossings: readonly (readonly [Square, Square])[]) {
    this.id = id;
    this.title = title;
    this.rooms = rooms;
    this.crossings = crossings;
  }

  /** What shut doors bar: for each square, those that can't be moved to from it. */
  static barred(shut: Iterable<Door>): ReadonlyMap<Square, ReadonlySet<Square>> {
    const barred = new Map<Square, Set<Square>>();
    const bar = (from: Square, to: Square) => barred.set(from, (barred.get(from) ?? new Set()).add(to));
    for (const { crossings } of shut) for (const [a, b] of crossings) {
      bar(a, b);
      bar(b, a);
    }
    return barred;
  }
}
