import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";
import { Cone, Sphere, type Volume } from "./Volume.ts";

export type RegionKind = "sphere" | "cone";

/**
 * A template laid on the board, such as a blast or a breath of fire. It hangs on one
 * square, its anchor: the one under the centre of a sphere, or under the tip of a cone.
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
  anchor?: Square;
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

  /** The ground at the middle of the anchor. */
  get foot(): Vector3 | undefined {
    if (!this.anchor) return undefined;
    const { centre: { x, y }, shape } = this.anchor;
    return new Vector3(x, y, shape.base + shape.slopeX * x + shape.slopeY * y);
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
