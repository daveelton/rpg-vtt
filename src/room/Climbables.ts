import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";
import type { FootPath } from "./FootPath.ts";
import { FIGURE, type RoomSurfaces } from "./RoomSurfaces.ts";

/** A place on something climbable: a small cube that some of it passes through. */
interface Hold { x: number; y: number; z: number; names: Set<string> }

/** An easy way up from one square to another. names: the parts climbed. */
export interface EasyClimb { from: Square; to: Square; way: FootPath; names: ReadonlySet<string> }

/**
 * The parts of a room that whoever made it says are easy to climb, by putting "climbable" in
 * their names: a ladder, rigging, vines on a cliff, a bookcase. They lead from any square beside
 * them to any other that is higher or lower. Nothing is guessed from their shape.
 */
export class Climbables {
  static readonly NAME = /(?<!un|not[-_ ]?|non[-_ ]?)climbable/i;
  /** The side of a hold, in metres. */
  private static readonly SIZE = 0.25;
  /** How far up from one hold to the next, in holds: enough for rungs with nothing between them. */
  private static readonly STRETCH = 2;
  /** How far from the middle of a token's square it can be got onto, in squares. Just over half of one, and more for a ladder at a corner. */
  private static readonly REACH = 0.8;
  /** How far below somebody's feet it can be got onto, for a ladder that ends short of a floor. And how far above, for one that hangs over the ground. */
  private static readonly BELOW = 0.6;
  private static readonly ABOVE = 1;
  /** Anything this high off the ground, with no gap, keeps somebody from reaching past it. */
  private static readonly CHEST = 1.2;

  private readonly holds = new Map<string, Hold>();

  private static key(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  /** Adds a triangle of a part. Nine numbers, in the scene's axes. */
  add(t: readonly number[], name: string): void {
    const [a, b, c] = [0, 3, 6].map((i) => new Vector3(t[i], t[i + 1], t[i + 2]));
    const paces = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (Climbables.SIZE * 0.8)));
    for (let i = 0; i <= paces; i++) for (let j = 0; i + j <= paces; j++) {
      const [u, v, w] = [i / paces, j / paces, (paces - i - j) / paces];
      const [x, y, z] = (["x", "y", "z"] as const).map((k) => Math.floor((a[k] * u + b[k] * v + c[k] * w) / Climbables.SIZE));
      const key = Climbables.key(x, y, z), hold = this.holds.get(key);
      if (hold) hold.names.add(name);
      else this.holds.set(key, { x, y, z, names: new Set([name]) });
    }
  }

  /** Those of several rooms as one, as a ladder may go from one room up into another. */
  static together(all: readonly Climbables[]): Climbables {
    const both = new Climbables();
    for (const { holds } of all) for (const [key, hold] of holds) {
      const known = both.holds.get(key);
      both.holds.set(key, known ? { ...hold, names: new Set([...known.names, ...hold.names]) } : hold);
    }
    return both;
  }

  get isEmpty(): boolean {
    return this.holds.size === 0;
  }

  /** Every easy way that they give between these squares. surfaces: what may stand between a square and something to climb. */
  ways(squares: readonly Square[], surfaces: RoomSurfaces, squareSize: number): EasyClimb[] {
    return this.pieces().flatMap((piece) => {
      const levels = Climbables.levels(Climbables.stops(piece, squares, surfaces, squareSize));
      return levels.flatMap((low, i) => levels.slice(i + 1).flatMap((high) => this.between(low, high)));
    });
  }

  /** The holds, in sets that somebody could climb all over without getting off. */
  private pieces(): Hold[][] {
    const seen = new Set<Hold>(), pieces: Hold[][] = [];
    for (const first of this.holds.values()) {
      if (seen.has(first)) continue;
      seen.add(first);
      const piece = [first];
      for (const hold of piece) for (const next of this.beside(hold)) if (!seen.has(next)) {
        seen.add(next);
        piece.push(next);
      }
      pieces.push(piece);
    }
    return pieces;
  }

  private *beside({ x, y, z }: Hold): Generator<Hold> {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -Climbables.STRETCH; dz <= Climbables.STRETCH; dz++) {
      const next = dx || dy || dz ? this.holds.get(Climbables.key(x + dx, y + dy, z + dz)) : undefined;
      if (next) yield next;
    }
  }

  private static placeOf({ x, y, z }: Hold): Vector3 {
    return new Vector3(x + 0.5, y + 0.5, z + 0.5).multiplyScalar(Climbables.SIZE);
  }

  /** The squares from which a piece can be got onto, and by which holds. Of those at one height, each hold is for the nearest. */
  private static stops(piece: readonly Hold[], squares: readonly Square[], surfaces: RoomSurfaces, squareSize: number): Map<Square, Hold[]> {
    const reach = Climbables.REACH * squareSize, stops = new Map<Square, Hold[]>();
    const places = piece.map((hold) => ({ hold, place: Climbables.placeOf(hold) }));
    const [low, high] = [0, 1].map((end) => new Vector3(...(["x", "y", "z"] as const).map((k) => places.reduce((v, { place }) => (end ? Math.max : Math.min)(v, place[k]), end ? -Infinity : Infinity))));
    const near = squares.filter(({ spot: { x, y, z } }) =>
      x > low.x - reach && x < high.x + reach && y > low.y - reach && y < high.y + reach && z > low.z - Climbables.ABOVE && z < high.z + Climbables.BELOW);
    for (const { hold, place } of places) {
      const at = near.map((square) => ({ square, far: Math.hypot(place.x - square.spot.x, place.y - square.spot.y), up: place.z - square.spot.z }))
        .filter(({ far, up }) => far <= reach && up >= -Climbables.BELOW && up <= Climbables.ABOVE)
        .sort((a, b) => a.far - b.far);
      const taken: Square[] = [];
      for (const { square } of at) {
        if (taken.some(({ spot }) => Math.abs(spot.z - square.spot.z) <= FIGURE.step) || Climbables.isBlocked(square, place, surfaces)) continue;
        taken.push(square);
        stops.set(square, [...(stops.get(square) ?? []), hold]);
      }
    }
    return stops;
  }

  /** Whether a wall, or something else as high as a chest, stands between a square and a hold. */
  private static isBlocked({ spot }: Square, place: Vector3, surfaces: RoomSurfaces): boolean {
    const far = Math.hypot(place.x - spot.x, place.y - spot.y), pace = 0.05;
    for (let run = pace; run < far - Climbables.SIZE / 2; run += pace) {
      const part = run / far;
      if (surfaces.isSolid(spot.x + (place.x - spot.x) * part, spot.y + (place.y - spot.y) * part, spot.z + Climbables.CHEST)) return true;
    }
    return false;
  }

  /** Sorts stops into those that can be walked between without climbing, from the lowest up. */
  private static levels(stops: ReadonlyMap<Square, Hold[]>): Map<Square, Hold[]>[] {
    const rest = new Set([...stops.keys()].sort((a, b) => a.spot.z - b.spot.z)), levels: Map<Square, Hold[]>[] = [];
    for (const first of rest) {
      const level = new Set([first]);
      for (const square of level) for (const other of rest) {
        const way = square.links.get(other);
        if (Math.abs(square.spot.z - other.spot.z) <= FIGURE.step || (way?.climb === 0 && !way.easyClimb)) level.add(other);
      }
      for (const square of level) rest.delete(square);
      levels.push(new Map([...level].map((square) => [square, stops.get(square)!])));
    }
    return levels;
  }

  /** Joins each square of two levels to the nearest one of the other, as the climb goes. */
  private between(low: ReadonlyMap<Square, Hold[]>, high: ReadonlyMap<Square, Hold[]>): EasyClimb[] {
    const found = new Map<Square, Map<Square, EasyClimb>>();
    for (const [starts, ends] of [[low, high], [high, low]]) for (const [square, holds] of starts) {
      const climb = this.shortest(square, holds, ends);
      if (!climb) continue;
      const [from, to] = starts === low ? [square, climb.to] : [climb.to, square];
      if (to.spot.z - from.spot.z <= FIGURE.step || found.get(from)?.has(to)) continue;
      const points = starts === low ? climb.points : climb.points.toReversed();
      const lengthOf = (line: readonly Vector3[]) => line.slice(1).reduce((sum, p, i) => sum + p.distanceTo(line[i]), 0);
      const way: FootPath = { points, length: lengthOf(points), width: 2, climb: 0, easyClimb: Math.round(lengthOf(points.slice(1, -1)) * 10) / 10 };
      found.set(from, (found.get(from) ?? new Map()).set(to, { from, to, way, names: climb.names }));
    }
    return [...found.values()].flatMap((ways) => [...ways.values()]);
  }

  /** The shortest climb from one square to any of some others. */
  private shortest(from: Square, holds: readonly Hold[], ends: ReadonlyMap<Square, Hold[]>): { to: Square; points: Vector3[]; names: ReadonlySet<string> } | undefined {
    const offAt = new Map<Hold, Square[]>();
    for (const [square, theirs] of ends) for (const hold of theirs) offAt.set(hold, [...(offAt.get(hold) ?? []), square]);
    // What it is to get on or off, so that a climb starts in front of somebody and not at arm's length.
    const aside = (hold: Hold, { spot }: Square) => {
      const place = Climbables.placeOf(hold);
      return 2 * Math.hypot(place.x - spot.x, place.y - spot.y) + Math.abs(place.z - spot.z);
    };
    interface Step { hold: Hold; far: number; before?: Step }
    const best = new Map<Hold, number>(), pace = 0.05, byLength: Step[][] = [];
    const put = (step: Step) => {
      if (step.far >= (best.get(step.hold) ?? Infinity)) return;
      best.set(step.hold, step.far);
      (byLength[Math.floor(step.far / pace)] ??= []).push(step);
    };
    for (const hold of holds) put({ hold, far: aside(hold, from) });
    let end: { to: Square; last: Step; far: number } | undefined;
    for (let i = 0; i < byLength.length && i * pace < (end?.far ?? Infinity); i++) for (const step of byLength[i] ?? []) {
      if (step.far > best.get(step.hold)!) continue;
      for (const to of offAt.get(step.hold) ?? []) {
        const far = step.far + aside(step.hold, to);
        if (far < (end?.far ?? Infinity)) end = { to, last: step, far };
      }
      for (const next of this.beside(step.hold)) {
        const { x, y, z } = step.hold;
        put({ hold: next, far: step.far + Math.hypot(next.x - x, next.y - y, next.z - z) * Climbables.SIZE, before: step });
      }
    }
    if (!end) return undefined;
    const line: Vector3[] = [], names = new Set<string>();
    for (let step: Step | undefined = end.last; step; step = step.before) {
      line.unshift(Climbables.placeOf(step.hold));
      step.hold.names.forEach((name) => names.add(name));
    }
    // Onto it at one floor, and off at the other.
    const climb = Climbables.straighten(line.length > 1 ? line : [line[0], line[0].clone()]);
    const [foot, head] = [climb[0], climb.at(-1)!];
    if (climb.length === 2 && Math.hypot(foot.x - head.x, foot.y - head.y) < 3 * Climbables.SIZE) {
      for (const end of climb) end.set((foot.x + head.x) / 2, (foot.y + head.y) / 2, end.z); // straight up
    }
    for (const end of climb.length === 2 ? climb : []) {
      // Up the middle of a ladder, and not along one of its sides.
      const width = [...this.holds.values()].map((hold) => Climbables.placeOf(hold)).filter((place) => place.distanceTo(end) < 3 * Climbables.SIZE);
      end.setX(width.reduce((sum, { x }) => sum + x, 0) / width.length).setY(width.reduce((sum, { y }) => sum + y, 0) / width.length);
    }
    climb[0].z = from.spot.z;
    climb.at(-1)!.z = end.to.spot.z;
    return { to: end.to, names, points: [from.spot, ...climb, end.to.spot] };
  }

  /** Leaves out the bends that come only of going from hold to hold. */
  private static straighten(line: readonly Vector3[]): Vector3[] {
    const [first, last] = [line[0], line.at(-1)!], along = last.clone().sub(first), length = along.lengthSq();
    let worst = 0, far = Climbables.SIZE * 1.5;
    for (let i = 1; i < line.length - 1; i++) {
      const part = length > 0 ? Math.max(0, Math.min(1, line[i].clone().sub(first).dot(along) / length)) : 0;
      const off = line[i].distanceTo(first.clone().addScaledVector(along, part));
      if (off > far) [worst, far] = [i, off];
    }
    return worst === 0 ? [first, last] : [...Climbables.straighten(line.slice(0, worst + 1)), ...Climbables.straighten(line.slice(worst)).slice(1)];
  }
}
