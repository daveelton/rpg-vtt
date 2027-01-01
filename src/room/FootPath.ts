import { Vector3 } from "three";
import { FIGURE, RoomSurfaces } from "./RoomSurfaces.ts";

/** How a figure gets from one standing place to another close by. */
export interface FootPath {
  /** The line walked, both ends included. It bends only where it has to. */
  points: Vector3[];
  length: number;
  /** The narrowest place passed through, in metres. Anything WIDE or more is given as WIDE. */
  width: number;
  /** The highest lip climbed, in metres, or 0 if it is all done on foot. */
  climb: number;
  /** How far it goes, in metres, up or down something that is easy to climb. That isn't counted under climb. */
  easyClimb?: number;
}

/** Finds short walks between neighbouring standing places, round corners where needed. */
export class FootPathFinder {
  /** Widths beyond this aren't measured: nobody calls it a squeeze. */
  static readonly WIDE = 2;
  /** A way that is longer than the straight line by more than this isn't one move. */
  private static readonly DETOUR = 1.25;
  private static readonly PITCH = 0.1;

  private readonly surfaces: RoomSurfaces;

  constructor(surfaces: RoomSurfaces) {
    this.surfaces = surfaces;
  }

  /** inside: the ground the walk must stay on. */
  find(from: Vector3, to: Vector3, inside: (x: number, y: number) => boolean): FootPath | undefined {
    const points = this.surfaces.canWalk(from, to) ? [from, to] : this.search(from, to, inside);
    if (points) return { points, length: FootPathFinder.lengthOf(points), width: this.narrowest(points), climb: 0 };
    // Either way up or down will do: a lip met from one side can hide behind another.
    const up = this.surfaces.climb(from, to);
    const down = up ? undefined : this.surfaces.climb(to, from);
    const climb = up ?? (down && { ...down, points: down.points.toReversed() });
    if (!climb) return undefined;
    return { points: climb.points, length: FootPathFinder.lengthOf(climb.points), width: FootPathFinder.WIDE, climb: climb.highest };
  }

  private static lengthOf(points: readonly Vector3[]): number {
    return points.slice(1).reduce((sum, p, i) => sum + p.distanceTo(points[i]), 0);
  }

  /** Shortest way over a fine grid (A*), then pulled tight. */
  private search(from: Vector3, to: Vector3, inside: (x: number, y: number) => boolean): Vector3[] | undefined {
    const pitch = FootPathFinder.PITCH;
    const flat = (a: Vector3, x: number, y: number) => Math.hypot(a.x - x, a.y - y);
    const longest = FootPathFinder.DETOUR * flat(from, to.x, to.y);
    interface Node { at: Vector3; walked: number; guess: number; done: boolean; from?: Node }
    const nodes = new Map<string, Node>();
    const first: Node = { at: from, walked: 0, guess: flat(to, from.x, from.y), done: false };
    const open = [first];
    while (open.length > 0) {
      let next = 0;
      for (let i = 1; i < open.length; i++) if (open[i].guess < open[next].guess) next = i;
      const [node] = open.splice(next, 1);
      if (node.done) continue;
      node.done = true;
      if (flat(to, node.at.x, node.at.y) < 1.5 * pitch && this.surfaces.canWalk(node.at, to)) {
        const line = [to];
        for (let n: Node | undefined = node; n; n = n.from) line.unshift(n.at);
        return this.pullTight(line);
      }
      const column = Math.round(node.at.x / pitch), row = Math.round(node.at.y / pitch);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        if (!i && !j) continue;
        // A pace that way, or further if there is only a slot in the floor to step over.
        for (let pace = 1; pace * pitch <= FIGURE.stride + pitch; pace++) {
          const x = (column + i * pace) / 10, y = (row + j * pace) / 10; // exact tenths
          if (!inside(x, y) || flat(from, x, y) + flat(to, x, y) > longest) break;
          const z = this.surfaces.walk(node.at, x, y);
          if (z === undefined) {
            if (this.surfaces.isOpen(x, y, node.at.z)) continue;
            break;
          }
          const at = new Vector3(x, y, z);
          const key = `${column + i * pace},${row + j * pace},${Math.round(z / 0.5)}`;
          const walked = node.walked + flat(node.at, x, y);
          const known = nodes.get(key);
          if (known && known.walked <= walked + 1e-9) break;
          if (!known && !this.surfaces.fits(at)) break;
          const better: Node = { at, walked, guess: walked + flat(to, x, y), done: false, from: node };
          if (known) known.done = true;
          nodes.set(key, better);
          open.push(better);
          break;
        }
      }
    }
    return undefined;
  }

  private pullTight(line: readonly Vector3[]): Vector3[] {
    const tight = [line[0]];
    for (let i = 0; i < line.length - 1;) {
      let far = line.length - 1;
      while (far > i + 1 && !this.surfaces.canWalk(line[i], line[far])) far--;
      tight.push(line[far]);
      i = far;
    }
    return tight;
  }

  private narrowest(points: readonly Vector3[]): number {
    let width = FootPathFinder.WIDE;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const run = Math.hypot(b.x - a.x, b.y - a.y);
      if (run < 1e-6) continue;
      const heading = Math.atan2(b.y - a.y, b.x - a.x);
      const paces = Math.ceil(run / FootPathFinder.PITCH);
      for (let p = 0; p <= paces; p++) {
        // On the grid that widths are measured on, so that a place beside a slot isn't measured inside it.
        const x = RoomSurfaces.snap(a.x + ((b.x - a.x) * p) / paces), y = RoomSurfaces.snap(a.y + ((b.y - a.y) * p) / paces);
        const z = this.surfaces.walk(a, x, y);
        if (z !== undefined) width = Math.min(width, this.widthAcross(new Vector3(x, y, z), heading));
      }
    }
    return width;
  }

  /** Clear distance from side to side, measured squarely across the way and at a slant to it. */
  private widthAcross(at: Vector3, heading: number): number {
    const wide = FootPathFinder.WIDE;
    return Math.min(...[-Math.PI / 6, 0, Math.PI / 6].map((slant) => {
      const angle = heading + Math.PI / 2 + slant;
      const left = this.surfaces.clearRun(at, angle, wide);
      return left + this.surfaces.clearRun(at, angle + Math.PI, wide - left);
    }));
  }
}
