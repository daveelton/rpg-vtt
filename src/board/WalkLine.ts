import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";

/** The line a token follows along a path of squares, lying on their surfaces. */
export class WalkLine {
  readonly points: { at: Vector3; square: Square }[] = [];
  readonly length: number;
  private readonly lift: number;

  constructor(path: readonly Square[], lift: number) {
    this.lift = lift;
    if (path.length === 1) this.add(path[0], path[0].spot);
    for (let i = 0; i + 1 < path.length; i++) this.step(path[i], path[i + 1]);
    this.length = this.points.slice(1).reduce((sum, { at }, i) => sum + at.distanceTo(this.points[i].at), 0);
  }

  /** The point some way along, and the square it is in. */
  at(distance: number): { at: Vector3; square: Square } {
    for (let i = 1; i < this.points.length; i++) {
      const [from, to] = [this.points[i - 1], this.points[i]];
      const run = from.at.distanceTo(to.at);
      if (distance <= run && run > 0) return { at: from.at.clone().lerp(to.at, distance / run), square: distance < run / 2 ? from.square : to.square };
      distance -= run;
    }
    return this.points.at(-1)!;
  }

  static heightOn({ shape }: Square, x: number, y: number): number {
    return shape.base + shape.slopeX * x + shape.slopeY * y;
  }

  private add(square: Square, { x, y }: { x: number; y: number }): void {
    this.points.push({ at: new Vector3(x, y, WalkLine.heightOn(square, x, y) + this.lift), square });
  }

  private step(square: Square, next: Square): void {
    const way = square.links.get(next);
    if (!way) { // no way between them: straight there
      this.add(square, square.spot);
      this.add(next, next.spot);
      return;
    }
    if (way.climb > 0 || way.easyClimb) {
      // Up and down each lip, or whatever it goes by, just as it is climbed.
      way.points.forEach((p, i) => this.points.push({ at: p.clone().setZ(p.z + this.lift), square: i < way.points.length / 2 ? square : next }));
      return;
    }
    /** Below zero on this square's side, above it on the next one's. */
    const side = (x: number, y: number) =>
      Math.hypot(x - square.centre.x, y - square.centre.y) - Math.hypot(x - next.centre.x, y - next.centre.y);
    way.points.forEach((p, i) => {
      if (i > 0) {
        // Where the line passes from one square to the other, both their surfaces are followed.
        const from = way.points[i - 1];
        const a = side(from.x, from.y), b = side(p.x, p.y);
        if (a < 0 && b >= 0) {
          const edge = from.clone().lerp(p, a / (a - b));
          this.add(square, edge);
          this.add(next, edge);
        }
      }
      this.add(side(p.x, p.y) < 0 ? square : next, p);
    });
  }
}
