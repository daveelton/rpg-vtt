import type { Vector3 } from "three";
import type { FootPath } from "../room/FootPath.ts";

/** The part of a square that can be stood on: a rectangle lying on the surface. */
export interface SquareShape {
  minX: number; maxX: number; minY: number; maxY: number;
  /** Height at any point: z = base + slopeX * x + slopeY * y. */
  base: number; slopeX: number; slopeY: number;
}

/** The middle of a square, in the scene's axes. */
export type Place = [x: number, y: number, z: number];

/** One square: a place a token can be. What it links to is where it can go next. */
export class Square {
  private static made = 0;
  readonly id = Square.made++;
  /** The middle of the square, in the scene's axes. */
  readonly centre: Vector3;
  /** Where a token stands: the middle, or the nearest clear place if that is blocked. */
  readonly spot: Vector3;
  readonly shape: SquareShape;
  /** How long its sides are, in metres. */
  readonly size: number;
  /** The rooms it belongs to: one, or both sides of a doorway for the floor between. */
  rooms: readonly string[] = [];
  /** Whether the ground is uneven, as on top of a boulder. A new game starts with these marked as rough ground. */
  isRough = false;
  /** The squares that can be moved to from here, and how each is walked to. */
  readonly links = new Map<Square, FootPath>();

  constructor(centre: Vector3, spot: Vector3, shape: SquareShape, size: number) {
    this.size = size;
    this.centre = centre;
    this.spot = spot;
    this.shape = shape;
  }

  /** Where it is, for writing down. Unlike a number, this outlasts changes to how squares are found. */
  get place(): Place {
    return [this.centre.x, this.centre.y, this.centre.z];
  }

  linkTo(other: Square, way: FootPath): void {
    this.links.set(other, way);
    other.links.set(this, { ...way, points: way.points.toReversed() });
  }

  /** Puts the links in this order. */
  sortLinks(order: readonly Square[]): void {
    const ways = order.map((other) => [other, this.links.get(other)!] as const);
    this.links.clear();
    for (const [other, way] of ways) this.links.set(other, way);
  }

  unlink(other: Square): void {
    this.links.delete(other);
    other.links.delete(this);
  }
}

/** All the squares of a room, or of a scene of joined rooms. The game is played on this; the 3D model only draws it. */
export class SquareMap {
  readonly squareSize: number;
  readonly squares: readonly Square[];
  /** Places a figure would fit but nobody goes: those that can't be got to even by climbing, and the tops of walls. */
  readonly leftOut: readonly Square[];

  constructor(squareSize: number, squares: readonly Square[], leftOut: readonly Square[]) {
    this.squareSize = squareSize;
    this.squares = squares;
    this.leftOut = leftOut;
  }

  /** Several rooms' squares as one map. Links between the rooms are made separately. */
  static together(maps: readonly SquareMap[]): SquareMap {
    const size = maps[0].squareSize;
    if (maps.some((map) => map.squareSize !== size)) throw new Error("Rooms with different square sizes can't be joined");
    return new SquareMap(size, maps.flatMap((map) => map.squares), maps.flatMap((map) => map.leftOut));
  }

  /** The square whose centre is at x, y, and nearest to height z. */
  at(x: number, y: number, z: number): Square | undefined {
    return this.squares
      .filter((s) => Math.abs(s.centre.x - x) < 0.01 && Math.abs(s.centre.y - y) < 0.01)
      .sort((a, b) => Math.abs(a.centre.z - z) - Math.abs(b.centre.z - z))[0];
  }

  /** The square nearest to a place, including those nobody can get to. */
  nearest([x, y, z]: Place): Square {
    const far = ({ centre }: Square) => Math.hypot(centre.x - x, centre.y - y, centre.z - z);
    return [...this.squares, ...this.leftOut].reduce((best, s) => (far(s) < far(best) ? s : best));
  }

  /** Groups of squares with no way between them, largest first. counts: which moves join two squares. */
  static groups(squares: readonly Square[], counts: (way: FootPath, to: Square) => boolean = () => true): Square[][] {
    const seen = new Set<Square>();
    const groups: Square[][] = [];
    for (const first of squares) {
      if (seen.has(first)) continue;
      const group = new Set([first]);
      for (const square of group) for (const [next, way] of square.links) if (counts(way, next)) group.add(next);
      group.forEach((square) => seen.add(square));
      groups.push([...group]);
    }
    return groups.sort((a, b) => b.length - a.length);
  }
}

/** How moves are counted. These differ between games, so they will become settings. */
export interface CountingRules {
  /** Diagonals cost 1, 2, 1, 2 and so on along a route. Otherwise they all cost 1. */
  everySecondDiagonalIsTwo: boolean;
  /** Passing anywhere narrower than this, in metres, is a squeeze, which makes the move challenging. */
  squeezeBelow: number;
  /** Squares of movement that each square of a challenging move uses up. */
  challengingCost: number;
  /** Squares of movement for each square's length of something easy to climb, such as a ladder. */
  easyClimbCost: number;
}

/** A door is about 0.8 m wide, and nobody squeezes through a door. */
export const USUAL_RULES: CountingRules = { everySecondDiagonalIsTwo: true, squeezeBelow: 0.75, challengingCost: 2, easyClimbCost: 2 };

/** Why a move is challenging. metres: the height climbed or the width squeezed through. */
export interface Challenge {
  kind: "climb" | "squeeze" | "ground";
  metres: number;
}

/** A way of arriving at a square. */
interface Arrival {
  square: Square;
  /** Whether the next diagonal is one that costs 2. */
  diagonalOwed: boolean;
  /** Squares gone, whatever they cost. */
  squares: number;
  /** Movement used up: its squares, and the extra for challenging moves and climbs. */
  cost: number;
  /** How many metres were climbed the easy way. */
  climbed: number;
  challenges: readonly Challenge[];
  length: number;
  from?: Arrival;
}

/** The cheapest way from one square to every other it can reach. */
export class Routes {
  readonly start: Square;
  private readonly rules: CountingRules;
  private readonly hardGround: ReadonlySet<Square>;
  /**
   * Up to two arrivals for each square, by what the next diagonal would cost. Both
   * are needed: the cheaper way to a square can be the dearer way to go on from it.
   */
  private readonly arrivals = new Map<Square, Arrival[]>();

  /**
   * easyOnly: leave out ways with a challenging move in them.
   * hardGround: squares that are challenging to enter, whatever way they are entered.
   * barred: for each square, those that can't be moved to from it just now, as a door is shut.
   */
  constructor(
    start: Square, rules: CountingRules = USUAL_RULES, easyOnly = false, hardGround: ReadonlySet<Square> = new Set(),
    barred: ReadonlyMap<Square, ReadonlySet<Square>> = new Map(),
  ) {
    this.hardGround = hardGround;
    this.start = start;
    this.rules = rules;
    const first: Arrival = { square: start, diagonalOwed: false, squares: 0, cost: 0, climbed: 0, challenges: [], length: 0 };
    this.arrivals.set(start, [first]);
    // Cheapest first. Every move costs something, so all the arrivals at one cost are final when reached.
    const byCost: Arrival[][] = [[first]];
    for (let cost = 0; cost < byCost.length; cost++) {
      for (const arrival of byCost[cost] ?? []) {
        if (!this.arrivals.get(arrival.square)!.includes(arrival)) continue; // since bettered
        for (const [next, way] of arrival.square.links) {
          if (barred.get(arrival.square)?.has(next)) continue;
          const challenge = this.challengeOf(way, next);
          if (challenge && easyOnly) continue;
          const onward = way.easyClimb ? this.climb(arrival, next, way, challenge) : this.move(arrival, next, way, challenge);
          if (this.keepIfBest(onward)) (byCost[onward.cost] ??= []).push(onward);
        }
      }
    }
  }

  /** Whether a move is a climb or a squeeze, leaving aside any ground marked as challenging. */
  static isChallenging(way: FootPath, rules: CountingRules): boolean {
    return way.climb > 0 || way.width < rules.squeezeBelow;
  }

  private challengeOf(way: FootPath, to: Square): Challenge | undefined {
    if (way.climb > 0) return { kind: "climb", metres: way.climb };
    if (way.width < this.rules.squeezeBelow) return { kind: "squeeze", metres: way.width };
    return this.hardGround.has(to) ? { kind: "ground", metres: 0 } : undefined;
  }

  private move(from: Arrival, square: Square, way: FootPath, challenge: Challenge | undefined): Arrival {
    const a = from.square.centre, b = square.centre;
    // Rooms' grids may not quite line up, so a step to one side at a door isn't a diagonal.
    const [short, long] = [Math.abs(a.x - b.x), Math.abs(a.y - b.y)].sort((p, q) => p - q);
    const diagonal = short > long / 2;
    const dear = diagonal && from.diagonalOwed;
    return {
      square, from,
      diagonalOwed: this.rules.everySecondDiagonalIsTwo && diagonal !== from.diagonalOwed,
      squares: from.squares + (dear ? 2 : 1),
      cost: from.cost + (dear ? 2 : 1) + (challenge ? this.rules.challengingCost - 1 : 0),
      climbed: from.climbed,
      challenges: challenge ? [...from.challenges, challenge] : from.challenges,
      length: from.length + way.length,
    };
  }

  /** By something easy to climb: what counts is how far up it goes, and not which square is beside which. */
  private climb(from: Arrival, square: Square, way: FootPath, challenge: Challenge | undefined): Arrival {
    const squares = way.easyClimb! / square.size;
    return {
      square, from, diagonalOwed: from.diagonalOwed,
      squares: from.squares + Math.max(1, Math.round(squares)),
      cost: from.cost + Math.max(1, Math.round(squares * this.rules.easyClimbCost)) + (challenge ? this.rules.challengingCost - 1 : 0),
      climbed: from.climbed + way.easyClimb!,
      challenges: challenge ? [...from.challenges, challenge] : from.challenges,
      length: from.length + way.length,
    };
  }

  private keepIfBest(arrival: Arrival): boolean {
    const others = this.arrivals.get(arrival.square) ?? [];
    const rival = others.find((o) => o.diagonalOwed === arrival.diagonalOwed);
    if (rival && Routes.compare(rival, arrival) <= 0) return false;
    this.arrivals.set(arrival.square, [...others.filter((o) => o !== rival), arrival]);
    return true;
  }

  /** Cheapest first. Among ways that cost the same, the least climbing, then the straightest. */
  private static compare(a: Arrival, b: Arrival): number {
    const climbs = (arrival: Arrival) => arrival.challenges.filter(({ kind }) => kind === "climb").length;
    return a.cost - b.cost || climbs(a) - climbs(b) || (Math.abs(a.length - b.length) < 1e-6 ? 0 : a.length - b.length);
  }

  private best(square: Square): Arrival | undefined {
    return [...(this.arrivals.get(square) ?? [])].sort(Routes.compare)[0];
  }

  /** Squares to get there, or undefined if there is no way. Leaves out the extra for challenging moves and climbs. */
  distanceTo(square: Square): number | undefined {
    return this.best(square)?.squares;
  }

  /** Metres climbed on the way there by what is easy to climb, such as ladders. */
  climbedTo(square: Square): number {
    return this.best(square)?.climbed ?? 0;
  }

  /** Movement used up in getting there, with the extra for challenging moves and climbs. Infinity if there is no way. */
  costTo(square: Square): number {
    return this.best(square)?.cost ?? Infinity;
  }

  /** The challenging moves on the way there, in order. */
  challengesTo(square: Square): readonly Challenge[] {
    return this.best(square)?.challenges ?? [];
  }

  /** Whether this has a cheaper way there than the other routes do. */
  beats(other: Routes, square: Square): boolean {
    return this.costTo(square) < other.costTo(square);
  }

  /** The squares walked through, from the start to the one given. Empty if there is no way. */
  pathTo(square: Square): Square[] {
    const path: Square[] = [];
    for (let at = this.best(square); at; at = at.from) path.unshift(at.square);
    return path;
  }
}
