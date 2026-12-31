import { Group, Vector2 } from "three";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { Routes, type CountingRules, type Square } from "../squares/SquareMap.ts";
import type { FootPath } from "../room/FootPath.ts";
import { WalkLine } from "./WalkLine.ts";

/**
 * Marks in red where one square joins another by a climb or a squeeze: the face to be
 * climbed, or a line across the narrow place.
 */
export class ChallengesView {
  static readonly COLOR = "#e5232b";
  readonly group = new Group();
  private readonly material = new LineMaterial({ color: ChallengesView.COLOR, linewidth: 5 });

  constructor() {
    const resize = () => this.material.resolution.copy(new Vector2(innerWidth, innerHeight));
    addEventListener("resize", resize);
    resize();
  }

  /** Shows the joins between these squares that are challenging. No squares, no marks. */
  show(squares: readonly Square[], rules: CountingRules, size: number): void {
    for (const lines of this.group.children) (lines as LineSegments2).geometry.dispose();
    this.group.clear();
    const shown = new Set(squares), corners: number[] = [];
    for (const square of squares) for (const [next, way] of square.links) {
      if (square.id < next.id && shown.has(next) && Routes.isChallenging(way, rules) && ChallengesView.isWorthMarking(square, next)) {
        corners.push(...ChallengesView.mark(square, next, way, size));
      }
    }
    if (corners.length > 0) this.group.add(new LineSegments2(new LineSegmentsGeometry().setPositions(corners), this.material));
  }

  /** A diagonal is left out if there is a square to go round by: the sides say enough, and all of them would be a tangle. */
  private static isWorthMarking(a: Square, b: Square): boolean {
    const [short, long] = [Math.abs(a.centre.x - b.centre.x), Math.abs(a.centre.y - b.centre.y)].sort((p, q) => p - q);
    return short < long / 2 || ![...a.links.keys()].some((other) => b.links.has(other));
  }

  /** Pairs of ends of lines. */
  private static mark(a: Square, b: Square, way: FootPath, size: number): number[] {
    const [dx, dy] = [b.centre.x - a.centre.x, b.centre.y - a.centre.y];
    const length = Math.hypot(dx, dy), reach = (0.4 * size) / length, lift = 0.07;
    const [x, y] = [a.centre.x + dx / 2, a.centre.y + dy / 2];
    const ends = [-1, 1].map((side) => [x - side * dy * reach, y + side * dx * reach]);
    const [low, high] = [WalkLine.heightOn(a, x, y) + lift, WalkLine.heightOn(b, x, y) + lift].sort((p, q) => p - q);
    const across = (z: number) => ends.flatMap(([ex, ey]) => [ex, ey, z]);
    if (way.climb === 0 || high - low < 0.1) return across(high);
    return [...across(low), ...across(high), ...ends.flatMap(([ex, ey]) => [ex, ey, low, ex, ey, high])];
  }
}
