import { Vector2, Vector3 } from "three";
import { FIGURE } from "../room/RoomSurfaces.ts";
import type { Square } from "../squares/SquareMap.ts";
import type { Outline } from "./Outline.ts";

/** One solid shape in the air, in the scene's axes. */
export abstract class Piece {
  /** Nothing further than reach from here, as seen from above, is inside. */
  abstract readonly from: Vector3;
  abstract readonly reach: number;
  /** How far a point is outside it, in metres, near enough. Below zero inside. */
  abstract outside(point: Vector3): number;
}

export class Sphere extends Piece {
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

/**
 * How the far end of a cone is closed. arc: every part of it as far from the tip. flat: cut
 * straight across, so that it is its full width there. ball: a ball the cone's sides run into,
 * as on the Savage Worlds template.
 */
export type ConeEnd = "arc" | "flat" | "ball";

export class Cone extends Piece {
  /** The tip. */
  readonly from: Vector3;
  readonly reach: number;
  readonly direction: Vector3;
  readonly end: ConeEnd;
  readonly length: number;
  /** Between its middle line and its side, in radians. */
  readonly angle: number;
  /** The radius of the ball at its end, if it has one. */
  readonly ball: number;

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

/** Let into the ground by this much, or a shape would only rest on the squares and not cross them. */
export const SUNK = 0.1;

/** A straight beam, which may slope. */
export class Beam extends Piece {
  /** The middle of its near end, on the ground. */
  readonly from: Vector3;
  readonly reach: number;
  readonly direction: Vector3;
  /** Level, and to the right of the direction. */
  readonly side: Vector3;
  readonly up: Vector3;
  readonly length: number;
  readonly width: number;
  readonly height: number;
  readonly sunk = SUNK;

  constructor(from: Vector3, direction: Vector3, length: number, width: number, height: number) {
    super();
    this.from = from;
    this.direction = direction.clone().normalize();
    this.side = Math.hypot(direction.x, direction.y) < 1e-6 ? new Vector3(1, 0, 0) : new Vector3(this.direction.y, -this.direction.x, 0).normalize();
    this.up = this.side.clone().cross(this.direction);
    this.length = length;
    this.width = width;
    this.height = height;
    this.reach = Math.hypot(length, width / 2, height);
  }

  outside(point: Vector3): number {
    const to = point.clone().sub(this.from), along = to.dot(this.direction), rise = to.dot(this.up);
    return Math.max(-along, along - this.length, Math.abs(to.dot(this.side)) - this.width / 2, rise - this.height, -this.sunk - rise);
  }
}

/** An outline on the floor that goes straight up, from one height to another. */
export class Prism extends Piece {
  readonly from: Vector3;
  readonly reach: number;
  readonly outline: Outline;
  readonly bottom: number;
  readonly top: number;

  constructor(outline: Outline, bottom: number, top: number) {
    super();
    this.outline = outline;
    this.bottom = bottom;
    this.top = top;
    this.from = new Vector3(outline.middle.x, outline.middle.y, (bottom + top) / 2);
    this.reach = outline.reach;
  }

  outside({ x, y, z }: Vector3): number {
    const upright = Math.max(z - this.top, this.bottom - z);
    return upright > 0 ? upright : Math.max(upright, this.outline.outside(x, y));
  }
}

/** All the space a region takes up, which may be in several pieces. */
export class Volume {
  readonly pieces: readonly Piece[];

  constructor(pieces: readonly Piece[]) {
    this.pieces = pieces;
  }

  /** How far its largest piece goes from its middle or its tip. */
  get reach(): number {
    return Math.max(...this.pieces.map(({ reach }) => reach));
  }

  outside(point: Vector3): number {
    return Math.min(...this.pieces.map((piece) => piece.outside(point)));
  }

  /**
   * Whether any of the space that a figure on a square takes up is inside, from its feet to its
   * head. So a line that slopes up to a stage still crosses the floor in front. Meeting along an
   * edge doesn't count.
   */
  crosses({ shape }: Square): boolean {
    const { minX, maxX, minY, maxY, base, slopeX, slopeY } = shape;
    const point = new Vector3(), steps = 8, half = Math.hypot(maxX - minX, maxY - minY) / 2;
    const near = this.pieces.filter(({ from, reach }) => Math.hypot((minX + maxX) / 2 - from.x, (minY + maxY) / 2 - from.y) <= reach + half);
    if (near.length === 0) return false;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = minX + ((maxX - minX) * i) / steps, y = minY + ((maxY - minY) * j) / steps;
        for (let k = 0; k <= 3; k++) {
          point.set(x, y, base + slopeX * x + slopeY * y + (FIGURE.headroom * k) / 3);
          if (near.some((piece) => piece.outside(point) < -0.001)) return true;
        }
      }
    }
    return false;
  }
}
