import { Vector3 } from "three";
import type { Square } from "../squares/SquareMap.ts";

/** A solid shape in the air, in the scene's axes. */
export abstract class Volume {
  /** How far a point is outside it, in metres, near enough. Below zero inside. */
  abstract outside(point: Vector3): number;
  /** No point further than reach from here is inside. */
  abstract readonly from: Vector3;
  abstract readonly reach: number;

  /** Whether any of the ground of a square is inside. */
  crosses({ shape }: Square): boolean {
    const { minX, maxX, minY, maxY, base, slopeX, slopeY } = shape;
    const point = new Vector3(), steps = 8;
    const middle = point.set((minX + maxX) / 2, (minY + maxY) / 2, 0);
    if (Math.hypot(middle.x - this.from.x, middle.y - this.from.y) > this.reach + Math.hypot(maxX - minX, maxY - minY) / 2) return false;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = minX + ((maxX - minX) * i) / steps, y = minY + ((maxY - minY) * j) / steps;
        if (this.outside(point.set(x, y, base + slopeX * x + slopeY * y)) < 0) return true;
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

  outside(point: Vector3): number {
    return point.distanceTo(this.from) - this.reach;
  }
}

/** A cone with a rounded end, so that every part of the end is the same distance from its tip. */
export class Cone extends Volume {
  readonly from: Vector3;
  readonly reach: number;
  readonly direction: Vector3;
  /** Between its middle line and its side, in radians. */
  readonly angle: number;

  /** width: across the far end. */
  constructor(tip: Vector3, direction: Vector3, length: number, width: number) {
    super();
    this.from = tip;
    this.reach = length;
    this.direction = direction.clone().normalize();
    this.angle = Math.atan(width / 2 / length);
  }

  outside(point: Vector3): number {
    const to = point.clone().sub(this.from), length = to.length();
    const along = to.dot(this.direction), across = Math.sqrt(Math.max(0, length ** 2 - along ** 2));
    return Math.max(length - this.reach, across * Math.cos(this.angle) - along * Math.sin(this.angle));
  }
}
