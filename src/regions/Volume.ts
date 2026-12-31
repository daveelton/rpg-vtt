import { Vector2, Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";

/** What the graphics card needs to work out the same shape (VolumeShading). */
export interface Packed {
  form: "sphere" | "cone" | "flatCone" | "ballCone" | "cube";
  /** A radius, a cone's length, or half a cube's side. */
  size: number;
  /** The way a cone points. For a cube, the way its side faces. */
  way: Vector3;
  /** Between a cone's middle line and its side, in radians. */
  angle: number;
  /** The radius of the ball at the end of a cone, if it has one. */
  ball: number;
}

/** A solid shape in the air, in the scene's axes. */
export abstract class Volume {
  /** The centre, or a cone's tip. */
  abstract readonly from: Vector3;
  /** Nothing further than this from there is inside. */
  abstract readonly reach: number;
  abstract readonly packed: Packed;
  /** How far a point is outside it, in metres, near enough. Below zero inside. */
  abstract outside(point: Vector3): number;

  /** Whether any of the ground of a square is inside. Meeting along an edge doesn't count. */
  crosses({ shape }: Square): boolean {
    const { minX, maxX, minY, maxY, base, slopeX, slopeY } = shape;
    const point = new Vector3(), steps = 8;
    const middle = point.set((minX + maxX) / 2, (minY + maxY) / 2, 0);
    if (Math.hypot(middle.x - this.from.x, middle.y - this.from.y) > this.reach + Math.hypot(maxX - minX, maxY - minY) / 2) return false;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = minX + ((maxX - minX) * i) / steps, y = minY + ((maxY - minY) * j) / steps;
        if (this.outside(point.set(x, y, base + slopeX * x + slopeY * y)) < -0.001) return true;
      }
    }
    return false;
  }
}

export class Sphere extends Volume {
  readonly from: Vector3;
  readonly reach: number;

  constructor(centre: Vector3, radius: number) {
    super();
    this.from = centre;
    this.reach = radius;
  }

  get packed(): Packed {
    return { form: "sphere", size: this.reach, way: new Vector3(), angle: 0, ball: 0 };
  }

  outside(point: Vector3): number {
    return point.distanceTo(this.from) - this.reach;
  }
}

/**
 * How the far end of a cone is closed. arc: every part of it as far from the tip. flat: cut
 * straight across, so that it is its full width there. ball: a ball the cone's sides run into,
 * as on the Savage Worlds template.
 */
export type ConeEnd = "arc" | "flat" | "ball";

export class Cone extends Volume {
  readonly from: Vector3;
  readonly reach: number;
  readonly direction: Vector3;
  readonly end: ConeEnd;
  private readonly length: number;
  private readonly angle: number;
  private readonly ball: number;

  /** width: across the far end, or at the widest place if that is a ball. */
  constructor(tip: Vector3, direction: Vector3, length: number, width: number, end: ConeEnd) {
    super();
    this.from = tip;
    this.direction = direction.clone().normalize();
    this.length = length;
    this.end = end;
    this.ball = end === "ball" ? Math.min(width / 2, length * 0.45) : 0; // any wider, and it would swallow the tip
    this.angle = end === "ball" ? Math.asin(this.ball / (length - this.ball)) : Math.atan(width / 2 / length);
    this.reach = end === "flat" ? length / Math.cos(this.angle) : length;
  }

  get packed(): Packed {
    const form = { arc: "cone", flat: "flatCone", ball: "ballCone" } as const;
    return { form: form[this.end], size: this.length, way: this.direction, angle: this.angle, ball: this.ball };
  }

  outside(point: Vector3): number {
    const to = point.clone().sub(this.from), far = to.length();
    const along = to.dot(this.direction), across = Math.sqrt(Math.max(0, far ** 2 - along ** 2));
    const side = across * Math.cos(this.angle) - along * Math.sin(this.angle);
    if (this.end === "arc") return Math.max(far - this.length, side);
    if (this.end === "flat") return Math.max(along - this.length, side);
    const middle = this.length - this.ball;
    return Math.min(Math.hypot(along - middle, across) - this.ball, Math.max(along - middle * Math.cos(this.angle) ** 2, side));
  }

  /** Its outline from the tip to the middle of the far end: how far out, and how far along. */
  get profile(): Vector2[] {
    const { length, angle, ball } = this, tip = new Vector2(0, 0), steps = 16;
    if (this.end === "flat") return [tip, new Vector2(length * Math.tan(angle), length), new Vector2(0, length)];
    // From where the side ends, round to the middle line.
    const [middle, radius, start] = this.end === "ball" ? [length - ball, ball, Math.PI / 2 + angle] : [0, length, angle];
    return [tip, ...Array.from({ length: steps + 1 }, (_, i) => start * (1 - i / steps))
      .map((turn) => new Vector2(radius * Math.sin(turn), middle + radius * Math.cos(turn)))];
  }
}

export class Cube extends Volume {
  readonly from: Vector3;
  readonly reach: number;
  readonly side: number;
  /** About the upright, in radians. None is in line with the scene's axes. */
  readonly turn: number;

  constructor(centre: Vector3, side: number, turn: number) {
    super();
    this.from = centre;
    this.side = side;
    this.turn = turn;
    this.reach = (side / 2) * Math.sqrt(3);
  }

  get packed(): Packed {
    return { form: "cube", size: this.side / 2, way: new Vector3(Math.cos(this.turn), Math.sin(this.turn), 0), angle: 0, ball: 0 };
  }

  outside(point: Vector3): number {
    const { x, y, z } = point.clone().sub(this.from), [c, s] = [Math.cos(this.turn), Math.sin(this.turn)];
    return Math.max(Math.abs(c * x + s * y), Math.abs(c * y - s * x), Math.abs(z)) - this.side / 2;
  }
}
