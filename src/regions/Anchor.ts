import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";

/** Which places a region can be held at. */
export type Snap = "middle" | "corner" | "either";

/**
 * Where a region is held: the middle or a corner of a square, or of a place on the grid beside it
 * where nobody can stand, such as under a column. There, the ground is taken to be level with the square's.
 */
export class Anchor {
  readonly square: Square;
  /** The point on the ground. */
  readonly foot: Vector3;

  private constructor(square: Square, x: number, y: number) {
    this.square = square;
    // A corner may lie past the ground there is, as beside a wall or on the edge of a stage.
    const { minX, maxX, minY, maxY, base, slopeX, slopeY } = square.shape;
    const within = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
    this.foot = new Vector3(x, y, base + slopeX * within(x, minX, maxX) + slopeY * within(y, minY, maxY));
  }

  /** Held to a point in a square, whether or not a region would snap to it. */
  static at(square: Square, x: number, y: number): Anchor {
    return new Anchor(square, x, y);
  }

  static middleOf(square: Square): Anchor {
    return new Anchor(square, square.centre.x, square.centre.y);
  }

  /** The middle or the corner, as allowed, that is nearest to a place in a square or beside it, on the square's own grid. */
  static nearest(square: Square, place: Vector3, squareSize: number, snap: Snap = "either"): Anchor {
    const half = squareSize / 2;
    const [x, y] = [[square.centre.x, place.x], [square.centre.y, place.y]].map(([middle, at]) =>
      (Math.abs(at - middle) < half + 0.01 ? middle : middle + Math.round((at - middle) / squareSize) * squareSize));
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => new Anchor(square, x + i * half, y + j * half));
    const all = [...(snap === "corner" ? [] : [new Anchor(square, x, y)]), ...(snap === "middle" ? [] : corners)];
    const far = ({ foot }: Anchor) => Math.hypot(foot.x - place.x, foot.y - place.y);
    return all.reduce((best, anchor) => (far(anchor) < far(best) ? anchor : best));
  }

  isAt(other: Vector3): boolean {
    return this.foot.distanceTo(other) < 0.05;
  }
}
