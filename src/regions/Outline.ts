import { Vector2 } from "three";

/** One side of an outline. The inside is on the left, going from a to b. */
export type Edge = readonly [a: Vector2, b: Vector2];

/** A rectangle in line with the grid. */
export interface Cell { minX: number; maxX: number; minY: number; maxY: number }

/** A shape on the floor, seen from above. It may have holes, and be in several parts. */
export class Outline {
  readonly edges: readonly Edge[];
  /** Fills it in, three corners at a time. */
  readonly triangles: readonly Vector2[];
  /** A circle with all of it inside. */
  readonly middle: Vector2;
  readonly reach: number;

  private constructor(edges: readonly Edge[], triangles: readonly Vector2[]) {
    this.edges = edges;
    this.triangles = triangles;
    const corners = edges.flat(), xs = corners.map(({ x }) => x), ys = corners.map(({ y }) => y);
    this.middle = new Vector2((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
    this.reach = Math.max(0, ...corners.map((corner) => corner.distanceTo(this.middle)));
  }

  /** How far a point is outside it. Below zero inside. */
  outside(x: number, y: number): number {
    let far = Infinity, turns = 0;
    for (const [a, b] of this.edges) {
      const [ex, ey, px, py] = [b.x - a.x, b.y - a.y, x - a.x, y - a.y];
      const part = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey)));
      far = Math.min(far, Math.hypot(px - part * ex, py - part * ey));
      const left = ex * py - ey * px;
      if (a.y <= y ? b.y > y && left > 0 : b.y <= y && left < 0) turns += a.y <= y ? 1 : -1;
    }
    return turns !== 0 ? -far : far;
  }

  /** The points where it turns a corner, leaving out the many slight ones of a circle. */
  get corners(): Vector2[] {
    const ways = new Map<string, { at: Vector2; ways: Vector2[] }>();
    for (const [a, b] of this.edges) {
      for (const at of [a, b]) {
        const key = Outline.keyOf(at);
        if (!ways.has(key)) ways.set(key, { at, ways: [] });
        ways.get(key)!.ways.push(b.clone().sub(a).normalize());
      }
    }
    return [...ways.values()].filter(({ ways: [first, ...others] }) => others.some((way) => Math.abs(first.cross(way)) > 0.5)).map(({ at }) => at);
  }

  /** The same to a centimetre is the same. */
  private static keyOf({ x, y }: Vector2): string {
    return `${Math.round(x * 100)},${Math.round(y * 100)}`;
  }

  private static loop(points: readonly Vector2[]): Edge[] {
    return points.map((point, i) => [point, points[(i + 1) % points.length]]);
  }

  private static round(middle: Vector2, radius: number): Vector2[] {
    return Array.from({ length: 64 }, (_, i) => (i / 64) * 2 * Math.PI)
      .map((turn) => new Vector2(middle.x + radius * Math.cos(turn), middle.y + radius * Math.sin(turn)));
  }

  static circle(middle: Vector2, radius: number): Outline {
    const edges = Outline.loop(Outline.round(middle, radius));
    return new Outline(edges, edges.flatMap(([a, b]) => [middle, a, b]));
  }

  /** A square, turned about its middle by some radians. */
  static square(middle: Vector2, side: number, turn: number): Outline {
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      .map(([x, y]) => new Vector2((x * side) / 2, (y * side) / 2).rotateAround(new Vector2(), turn).add(middle));
    return new Outline(Outline.loop(corners), [0, 1, 2, 0, 2, 3].map((i) => corners[i]));
  }

  /** The space between two circles. */
  static ring(middle: Vector2, radius: number, thickness: number): Outline {
    const outer = Outline.round(middle, radius + thickness / 2), inner = Outline.round(middle, Math.max(0.01, radius - thickness / 2));
    return Outline.band(outer, inner, true);
  }

  /** A strip along a line of points, with square ends and pointed corners. closed: from the last point back to the first. */
  static path(points: readonly Vector2[], thickness: number, closed: boolean): Outline {
    const count = points.length, half = thickness / 2;
    /** The direction from one point to the next, turned to the right. */
    const across = (i: number) => {
      const way = points[(i + 1) % count].clone().sub(points[i]).normalize();
      return new Vector2(way.y, -way.x);
    };
    const offsets = points.map((_, i) => {
      const before = i > 0 || closed ? across((i + count - 1) % count) : undefined;
      const after = i < count - 1 || closed ? across(i) : undefined;
      if (!before || !after) return (before ?? after)!.multiplyScalar(half);
      const between = before.clone().add(after);
      if (between.length() < 0.2) return after.multiplyScalar(half); // it doubles back on itself
      between.normalize();
      return between.multiplyScalar(half / Math.max(0.35, between.dot(after))); // a sharp corner isn't let run on for ever
    });
    const right = points.map((point, i) => point.clone().add(offsets[i])), left = points.map((point, i) => point.clone().sub(offsets[i]));
    return Outline.band(right, left, closed);
  }

  /** The space between two lines with as many points each, the first on the right of the second. */
  private static band(right: readonly Vector2[], left: readonly Vector2[], closed: boolean): Outline {
    const back = left.toReversed();
    const edges = closed ? [...Outline.loop(right), ...Outline.loop(back)] : Outline.loop([...right, ...back]);
    const triangles: Vector2[] = [];
    for (let i = 0; i < (closed ? right.length : right.length - 1); i++) {
      const next = (i + 1) % right.length;
      triangles.push(right[i], right[next], left[next], right[i], left[next], left[i]);
    }
    return new Outline(edges, triangles);
  }

  /** Squares side by side. Where two of them meet, there is no edge. */
  static cells(cells: readonly Cell[]): Outline {
    const edges = new Map<string, Edge>(), triangles: Vector2[] = [];
    for (const { minX, maxX, minY, maxY } of cells) {
      const corners = [new Vector2(minX, minY), new Vector2(maxX, minY), new Vector2(maxX, maxY), new Vector2(minX, maxY)];
      triangles.push(...[0, 1, 2, 0, 2, 3].map((i) => corners[i]));
      for (const [a, b] of Outline.loop(corners)) {
        const [from, to] = [Outline.keyOf(a), Outline.keyOf(b)];
        if (!edges.delete(`${to} ${from}`)) edges.set(`${from} ${to}`, [a, b]);
      }
    }
    return new Outline([...edges.values()], triangles);
  }
}
