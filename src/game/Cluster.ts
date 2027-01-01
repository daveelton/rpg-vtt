import { Routes, type Square } from "../squares/SquareMap.ts";
import { Door } from "./Door.ts";
import type { Game } from "./Game.ts";

/** Squares for a group to stand on round one place: close together, and with no shut door or hard way between them. */
export class Cluster {
  /** In squares. Corner to corner is close, and leaves each token's sides clear so that it can be told apart. */
  private static readonly APART = 1.3;
  /** Squares with an easy way to them, those with the shortest first. */
  private readonly near: readonly Square[];
  /** All the others, those closest by first. */
  private readonly rest: readonly Square[];
  private readonly taken: ReadonlySet<Square>;
  private readonly size: number;

  /** middle: where the first of them stands. taken: squares that somebody else is on. */
  constructor(game: Game, middle: Square, taken: Iterable<Square> = []) {
    this.taken = new Set(taken);
    this.size = game.squares.squareSize;
    const shut = game.doors.filter((door) => !game.isOpen(door));
    const routes = new Routes(middle, game.rules, true, game.hardGround, Door.barred(shut));
    const all = game.squares.squares.map((square) => ({ square, cost: routes.costTo(square), far: square.centre.distanceTo(middle.centre) }));
    const inOrder = (some: typeof all) => some.sort((a, b) => (a.cost === b.cost ? 0 : a.cost - b.cost) || a.far - b.far).map(({ square }) => square);
    this.near = inOrder(all.filter(({ cost }) => cost < Infinity));
    this.rest = inOrder(all.filter(({ cost }) => cost === Infinity));
  }

  /** Gives fewer than asked for only if the map has no more squares. */
  places(count: number): Square[] {
    const chosen: Square[] = [];
    const choose = (from: readonly Square[], apart: number) => {
      for (const square of from) {
        if (chosen.length === count) return;
        if ([...chosen, ...this.taken].every((other) => other !== square && other.centre.distanceTo(square.centre) > apart * this.size)) chosen.push(square);
      }
    };
    // With this many squares to choose from, nobody need stand side by side unless the place is cramped.
    choose(this.near.slice(0, Math.max(12, count * 4)), Cluster.APART);
    choose(this.near, 0);
    choose(this.rest, 0);
    return chosen;
  }
}
