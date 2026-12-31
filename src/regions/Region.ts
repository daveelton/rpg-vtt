import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";
import { Cone, Sphere, type Volume } from "./Volume.ts";

export type RegionKind = "sphere" | "cone";

/** Where a region is held: the middle of a square, or one of its corners. */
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

  static middleOf(square: Square): Anchor {
    return new Anchor(square, square.centre.x, square.centre.y);
  }

  /** The middle or the corner of a square that is nearest to a place in it. */
  static nearest(square: Square, place: Vector3, squareSize: number): Anchor {
    const { x, y } = square.centre, half = squareSize / 2;
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => new Anchor(square, x + i * half, y + j * half));
    const far = ({ foot }: Anchor) => Math.hypot(foot.x - place.x, foot.y - place.y);
    return corners.reduce((best, corner) => (far(corner) < far(best) ? corner : best), Anchor.middleOf(square));
  }
}

/**
 * A template laid on the board, such as a blast or a breath of fire. It hangs on its
 * anchor, which is under the centre of a sphere, or under the tip of a cone.
 */
export class Region {
  readonly kind: RegionKind;
  readonly name: string;
  color: string;
  /** In squares: a sphere's radius, or a cone's length. */
  size: number;
  /** In squares, across a cone's far end. */
  width = 3;
  /** Of the centre or the tip, in metres above the ground of the anchor. */
  height: number;
  anchor?: Anchor;
  /** The place on the ground that a cone points at. */
  aim?: Vector3;
  private readonly squareSize: number;

  constructor(kind: RegionKind, name: string, color: string, squareSize: number) {
    this.kind = kind;
    this.name = name;
    this.color = color;
    this.squareSize = squareSize;
    this.size = kind === "sphere" ? 2 : 4;
    this.height = kind === "sphere" ? 0 : 1; // a cone comes from someone's hands or mouth
  }

  /** The ground at the anchor. */
  get foot(): Vector3 | undefined {
    return this.anchor?.foot;
  }

  /** Puts the anchor on the nearest middle or corner. A cone goes on pointing the same way. */
  moveTo(square: Square, place: Vector3): void {
    const from = this.foot;
    this.anchor = Anchor.nearest(square, place, this.squareSize);
    if (from && this.aim) this.aim = this.aim.clone().add(this.anchor.foot).sub(from);
  }

  get volume(): Volume | undefined {
    const { foot } = this;
    if (!foot) return undefined;
    const from = foot.clone().setZ(foot.z + this.height), size = this.size * this.squareSize;
    if (this.kind === "sphere") return new Sphere(from, size);
    // Level with the ground it points along, and up or down to another storey.
    const direction = this.aim?.clone().sub(foot) ?? new Vector3(0, 1, 0);
    if (direction.length() < 0.2) direction.set(0, 1, 0);
    return new Cone(from, direction, size, this.width * this.squareSize);
  }
}
