import { Vector3, type Box3 } from "three";
import type { EasyClimb } from "../room/Climbables.ts";
import { FootPathFinder } from "../room/FootPath.ts";
import { FIGURE, type RoomSurfaces } from "../room/RoomSurfaces.ts";
import { HighPlaces } from "./HighPlaces.ts";
import { Square, SquareMap, type SquareShape } from "./SquareMap.ts";

/**
 * Lays squares on a room using only its shape. No part is named and nothing is
 * set by hand:
 *  1. in each square of the grid, every surface a figure can stand on may be a
 *     square. It stands in the middle, or at the nearest clear place;
 *  2. neighbours link when a figure can walk from one to the other without leaving
 *     the two of them, bending round corners if it must, or else can climb across;
 *  3. squares stay if links lead to them from the main floor or a doorway, or if
 *     they are level with the main floor but cut off from it, as by a barricade.
 *     The tops of walls are left out (HighPlaces).
 * What is easy to climb is the one thing that has to be said, in the name of the part (Climbables).
 */
export class SquareFinder {
  /** Test points across a square, each way. */
  private static readonly SAMPLES = 10;
  /** A square with less standing room than this share of itself is not worth having. */
  private static readonly LEAST_ROOM = 0.35;

  /** Unevenness that makes ground rough. Stairs, slopes and tables come to under 0.1, and boulders to 0.14 or more. */
  private static readonly ROUGH = 0.12;

  /** The furthest that a figure in the middle of a square is shifted to give it room. */
  private static readonly SHIFT = 0.4;

  /** Room each way that lets a token stand in the middle of what is left of a square, and not where it was first found to fit. */
  private static readonly ELBOW = 0.45;

  /** Surfaces closer in height than this, in one square, share one square: a planter top and the floor beside it, say. */
  private static readonly STOREY = FIGURE.headroom;

  private readonly surfaces: RoomSurfaces;
  private readonly size: number;
  private readonly paths: FootPathFinder;
  /** A corner of the grid. */
  private readonly origin: Vector3;
  /** Steps from the middle of a square to places all over it, nearest first. */
  private readonly offsets: [number, number][] = [];

  constructor(surfaces: RoomSurfaces, squareSize: number, origin: Vector3) {
    this.origin = origin;
    this.surfaces = surfaces;
    this.size = squareSize;
    this.paths = new FootPathFinder(surfaces);
    const tenths = Math.round(squareSize * 5) - 1;
    for (let i = -tenths; i <= tenths; i++) for (let j = -tenths; j <= tenths; j++) if (i || j) this.offsets.push([i / 10, j / 10]);
    this.offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  }

  /** bounds: the room's extent. doorways: the space each door leaf fills when shut. */
  find(bounds: Box3, doorways: readonly Box3[]): SquareMap {
    const candidates = this.candidates(bounds);
    this.link(candidates);
    const climbs = this.surfaces.climbables.ways(candidates, this.surfaces, this.size);
    const wallTops = this.wallTops(candidates, doorways, new Set(climbs.map(({ to }) => to)));
    for (const top of wallTops) for (const other of [...top.links.keys()]) top.unlink(other);
    this.findRoughGround(candidates);
    SquareFinder.linkByClimbs(climbs);
    const groups = SquareMap.groups(candidates.filter((square) => !wallTops.has(square)));
    const floor = this.commonHeight(groups[0] ?? []);
    const kept = groups.filter((group, i) =>
      i === 0 || group.some((s) => Math.abs(s.centre.z - floor) < 0.05 || this.isAtDoorway(s, doorways)));
    const squares = kept.flat();
    const inUse = new Set(squares);
    return new SquareMap(this.size, squares, candidates.filter((s) => !inUse.has(s)));
  }

  /** Links the squares that easy climbs go between, in place of any harder climb. Gives those it linked. */
  private static linkByClimbs(climbs: readonly EasyClimb[]): [Square, Square][] {
    const found: [Square, Square][] = [];
    for (const { from, to, way } of climbs) {
      const known = from.links.get(to);
      if (known && known.climb === 0 && (known.easyClimb ?? 0) <= way.easyClimb!) continue;
      from.linkTo(to, way);
      found.push([from, to]);
    }
    return found;
  }

  /** Links two rooms' squares wherever something easy to climb goes from one room to the other. Gives those it linked. */
  linkByClimbing(here: readonly Square[], there: readonly Square[]): [Square, Square][] {
    const isHere = new Set(here);
    const across = this.surfaces.climbables.ways([...here, ...there], this.surfaces, this.size).filter(({ from, to }) => isHere.has(from) !== isHere.has(to));
    return SquareFinder.linkByClimbs(across).map(([a, b]) => (isHere.has(a) ? [a, b] : [b, a]));
  }

  /**
   * Guesses at the tops of walls, unless the model says. Nobody belongs up there, even where rough rock could be climbed.
   * climbedTo: squares with an easy way up to them, which shows that somebody does.
   */
  private wallTops(candidates: readonly Square[], doorways: readonly Box3[], climbedTo: ReadonlySet<Square>): Set<Square> {
    if (this.surfaces.namesCutAway) return new Set();
    const places = new HighPlaces(this.surfaces, this.size);
    // The largest area is the floor, whatever is round it: this may be the top of a hill.
    const [, ...areas] = SquareMap.groups(candidates, (way) => way.climb === 0);
    return new Set(areas.filter((area) => !area.some((square) => climbedTo.has(square) || this.isAtDoorway(square, doorways)) && places.isWallTop(area)).flat());
  }

  /**
   * Marks the squares on ground too uneven to be a floor, a stair or furniture: boulders, rubble,
   * a heap of something. The top of one higher than a single climb is out of reach, though it may have footholds
   * all the way up. Crates are different, as they are climbed one at a time.
   */
  private findRoughGround(candidates: readonly Square[]): void {
    for (const square of candidates) {
      square.isRough = this.unevenness(square) > SquareFinder.ROUGH;
      if (!square.isRough) continue;
      for (const [next, way] of [...square.links]) if (way.climb > 0 && Math.abs(next.spot.z - square.spot.z) > FIGURE.climb) square.unlink(next);
    }
  }

  /** How far the ground under a tile strays from being as flat as the tile, in metres, on the whole. */
  private unevenness({ spot, shape: { minX, maxX, minY, maxY, base, slopeX, slopeY } }: Square): number {
    const n = SquareFinder.SAMPLES, off: number[] = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = minX + ((i + 0.5) / n) * (maxX - minX), y = minY + ((j + 0.5) / n) * (maxY - minY);
      const z = this.surfaces.walk(spot, x, y);
      if (z !== undefined && !SquareFinder.isSteep(spot, x, y, z)) off.push(z - base - slopeX * x - slopeY * y);
    }
    const mean = off.reduce((sum, v) => sum + v, 0) / off.length;
    return Math.sqrt(off.reduce((sum, v) => sum + (v - mean) ** 2, 0) / off.length);
  }

  private candidates(bounds: Box3): Square[] {
    const found: Square[] = [];
    const first = (v: number, origin: number) => origin + (Math.floor((v - origin) / this.size + 1e-6) + 0.5) * this.size;
    for (let y = first(bounds.min.y, this.origin.y); y < bounds.max.y; y += this.size) {
      for (let x = first(bounds.min.x, this.origin.x); x < bounds.max.x; x += this.size) {
        const here: Square[] = [];
        const add = (spot: Vector3) => {
          const centre = new Vector3(x, y, spot.z);
          const shape = this.shapeAround(centre, spot);
          const isAside = Math.hypot(spot.x - x, spot.y - y) > SquareFinder.SHIFT;
          if (shape) here.push(new Square(centre, isAside ? this.middleOf(shape, spot) : spot, shape, this.size));
        };
        for (const z of this.surfaces.standingHeights(x, y)) add(this.withRoom(new Vector3(x, y, z)));
        this.addToOneSide(x, y, here, add);
        found.push(...here);
      }
    }
    return found;
  }

  /** Shifts a standing place a little if something close by, such as a handrail, leaves no elbow room. */
  private withRoom(middle: Vector3): Vector3 {
    if (this.surfaces.fits(middle)) return middle;
    for (const [dx, dy] of this.offsets) {
      if (Math.hypot(dx, dy) > SquareFinder.SHIFT) break;
      const x = middle.x + dx, y = middle.y + dy;
      const z = this.surfaces.walk(middle, x, y);
      if (z !== undefined && this.surfaces.fits(new Vector3(x, y, z))) return new Vector3(x, y, z);
    }
    return middle;
  }

  /** Where a storey's middle is blocked, stands to one side: at the nearest place with elbow room, or else that just fits. */
  private addToOneSide(x: number, y: number, here: readonly Square[], add: (spot: Vector3) => void): void {
    const tried: number[] = [];
    const isTaken = (z: number) => [...here.map((s) => s.spot.z), ...tried].some((other) => Math.abs(other - z) < SquareFinder.STOREY);
    for (const halfWidth of [2 * FIGURE.halfWidth, FIGURE.halfWidth]) {
      for (const [dx, dy] of this.offsets) {
        const px = Math.round((x + dx) * 10) / 10, py = Math.round((y + dy) * 10) / 10;
        for (const z of this.surfaces.standingHeights(px, py)) {
          const spot = new Vector3(px, py, z);
          if (isTaken(z) || !this.surfaces.fits(spot, halfWidth)) continue;
          tried.push(z);
          add(spot);
        }
      }
    }
  }

  private link(squares: readonly Square[]): void {
    const cell = (s: Square) => [Math.floor((s.centre.x - this.origin.x) / this.size), Math.floor((s.centre.y - this.origin.y) / this.size)];
    const byCell = new Map<string, Square[]>();
    for (const square of squares) {
      const key = cell(square).join();
      byCell.set(key, [...(byCell.get(key) ?? []), square]);
    }
    for (const square of squares) {
      const [cx, cy] = cell(square);
      // Half the neighbours: the others look back at this one.
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        for (const other of byCell.get(`${cx + dx},${cy + dy}`) ?? []) {
          this.linkIfWalkable(square, other);
        }
      }
    }
  }

  /** Links two sets of squares wherever they are side by side and a figure can get across. Gives those it linked. */
  linkAcross(here: readonly Square[], there: readonly Square[]): [Square, Square][] {
    const found: [Square, Square][] = [];
    for (const a of here) for (const b of there) {
      if (Math.hypot(a.centre.x - b.centre.x, a.centre.y - b.centre.y) < 1.45 * this.size && this.linkIfWalkable(a, b)) found.push([a, b]);
    }
    return found;
  }

  private linkIfWalkable(a: Square, b: Square): boolean {
    const half = this.size / 2 + 1e-6;
    const [ax, ay, bx, by] = [a.centre.x, a.centre.y, b.centre.x, b.centre.y];
    const [short, long] = [Math.abs(ax - bx), Math.abs(ay - by)].sort((p, q) => p - q);
    // Side by side, the ground between them counts too: between two rooms there is the thickness of the walls.
    const inEither = short < long / 2
      ? (x: number, y: number) => x >= Math.min(ax, bx) - half && x <= Math.max(ax, bx) + half && y >= Math.min(ay, by) - half && y <= Math.max(ay, by) + half
      : (x: number, y: number) => [a, b].some(({ centre }) => Math.abs(x - centre.x) <= half && Math.abs(y - centre.y) <= half);
    const way = this.paths.find(a.spot, b.spot, inEither);
    if (way) a.linkTo(b, way);
    return way !== undefined;
  }

  /** Whether a place is up or down the side of something, steeper than any stair, and so isn't ground to stand on. */
  private static isSteep(spot: Vector3, x: number, y: number, z: number): boolean {
    return Math.abs(z - spot.z) > FIGURE.step + Math.hypot(x - spot.x, y - spot.y);
  }

  /** The part of a square that is clear for a token standing there: a rectangle beside whatever else is in it, laid along the surface. */
  private shapeAround(centre: Vector3, spot: Vector3): SquareShape | undefined {
    const n = SquareFinder.SAMPLES, pitch = this.size / n;
    const [left, front] = [centre.x - this.size / 2, centre.y - this.size / 2];
    const points: (Vector3 | undefined)[][] = [];
    let reached = 0;
    for (let i = 0; i < n; i++) {
      points.push([]);
      for (let j = 0; j < n; j++) {
        const x = left + (i + 0.5) * pitch, y = front + (j + 0.5) * pitch;
        const z = this.surfaces.walk(spot, x, y);
        if (z !== undefined) reached++;
        points[i].push(z === undefined || SquareFinder.isSteep(spot, x, y, z) ? undefined : new Vector3(x, y, z));
      }
    }
    if (reached < SquareFinder.LEAST_ROOM * n * n) return undefined;
    const [i0, i1, j0, j1] = SquareFinder.clearest(points, Math.min(n - 1, Math.floor((spot.x - left) / pitch)), Math.min(n - 1, Math.floor((spot.y - front) / pitch)));
    const inside = points.slice(i0, i1).flatMap((column) => column.slice(j0, j1)).filter((p) => p !== undefined);
    return { minX: left + i0 * pitch, maxX: left + i1 * pitch, minY: front + j0 * pitch, maxY: front + j1 * pitch, ...this.layAlong(inside) };
  }

  /** The best rectangle round a point: as much ground as can be had with little in the way. Gives its columns and rows, the ends not included. */
  private static clearest(points: readonly (readonly (Vector3 | undefined)[])[], column: number, row: number): [i0: number, i1: number, j0: number, j1: number] {
    const n = points.length;
    // Each place in the way costs as much as this many clear ones are worth.
    const cost = 1.5;
    let best: [number, number, number, number] = [column, column + 1, row, row + 1], most = -Infinity;
    for (let i0 = 0; i0 <= column; i0++) {
      const worth = new Array<number>(n).fill(0); // of each row, over the columns so far
      for (let i1 = i0 + 1; i1 <= n; i1++) {
        for (let j = 0; j < n; j++) worth[j] += points[i1 - 1][j] ? 1 : -cost;
        if (i1 <= column) continue;
        for (let j0 = 0; j0 <= row; j0++) {
          let total = 0;
          for (let j1 = j0 + 1; j1 <= n; j1++) {
            total += worth[j1 - 1];
            if (j1 > row && total > most) [most, best] = [total, [i0, i1, j0, j1]];
          }
        }
      }
    }
    return best;
  }

  /** The middle of a tile that lies to one side of its square, if a figure can stand there. */
  private middleOf({ minX, maxX, minY, maxY }: SquareShape, spot: Vector3): Vector3 {
    const x = Math.round(5 * (minX + maxX)) / 10, y = Math.round(5 * (minY + maxY)) / 10;
    const z = this.surfaces.walk(spot, x, y);
    const middle = z === undefined ? spot : new Vector3(x, y, z);
    return this.surfaces.fits(middle, SquareFinder.ELBOW) ? middle : spot;
  }

  /** The best-fitting slope through the points, raised to lie on the highest of them. */
  private layAlong(points: readonly Vector3[]): Pick<SquareShape, "base" | "slopeX" | "slopeY"> {
    const mean = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length);
    let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0;
    for (const p of points) {
      const x = p.x - mean.x, y = p.y - mean.y, z = p.z - mean.z;
      xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z;
    }
    const det = xx * yy - xy * xy;
    const slopeX = det > 1e-9 ? (xz * yy - yz * xy) / det : 0;
    const slopeY = det > 1e-9 ? (yz * xx - xz * xy) / det : 0;
    const base = Math.max(...points.map((p) => p.z - slopeX * p.x - slopeY * p.y));
    return { base, slopeX, slopeY };
  }

  private commonHeight(squares: readonly Square[]): number {
    const count = new Map<string, number>();
    for (const s of squares) count.set(s.centre.z.toFixed(1), (count.get(s.centre.z.toFixed(1)) ?? 0) + 1);
    return Number([...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0);
  }

  private isAtDoorway(square: Square, doorways: readonly Box3[]): boolean {
    return doorways.some((door) =>
      Math.abs(door.min.z - square.centre.z) < 0.3 &&
      door.distanceToPoint(new Vector3(square.centre.x, square.centre.y, door.min.z)) < this.size);
  }
}
