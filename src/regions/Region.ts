import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";
import type { RuleSet, Template } from "./RuleSet.ts";
import { Cone, Cube, Sphere, type Volume } from "./Volume.ts";

export type RegionKind = "sphere" | "cone" | "cube";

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
 * anchor, which is under the middle of a sphere or a cube, or under the tip of a cone.
 */
export class Region {
  readonly kind: RegionKind;
  readonly name: string;
  /** The rules it was made for. It keeps to them if the setting is changed later. */
  readonly rules: RuleSet;
  readonly template: Template;
  color: string;
  /** In squares: a sphere's radius, a cone's length or a cube's side. */
  size: number;
  /** In squares, across a cone's far end. Left out, it is always as wide as it is long. */
  width?: number;
  /** In metres above the ground of the anchor: a sphere's centre, a cone's tip or the underside of a cube. */
  height: number;
  /** Of a cube, about the upright, in degrees. */
  turn = 0;
  anchor?: Anchor;
  /** The place on the ground that a cone points at. */
  aim?: Vector3;
  private readonly squareSize: number;

  /** kind: one that the rules have. */
  constructor(kind: RegionKind, rules: RuleSet, name: string, color: string, squareSize: number) {
    this.kind = kind;
    this.rules = rules;
    this.template = rules.templates[kind]!;
    this.name = name;
    this.color = color;
    this.squareSize = squareSize;
    this.size = this.template.size;
    this.width = this.template.width;
    this.height = this.template.height ?? 0;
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
    // A cube is let into the ground a little, or it would only rest on the squares and not cross them.
    if (this.kind === "cube") return new Cube(from.setZ(from.z + size / 2 - 0.1), size, (this.turn * Math.PI) / 180);
    // Level with the ground it points along, and up or down to another storey.
    const direction = this.aim?.clone().sub(foot) ?? new Vector3(0, 1, 0);
    if (direction.length() < 0.2) direction.set(0, 1, 0);
    return new Cone(from, direction, size, (this.width ?? this.size) * this.squareSize, this.template.end ?? "arc");
  }
}
