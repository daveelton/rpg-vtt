import { Vector3 } from "three";
import type { Square } from "./SquareMap.ts";

/** The outer edge of the ground some squares cover, seen from above, at the level most of them are on. Holes inside it are left out. */
export class Footprint {
  /** Closed lines, each point once. There is more than one if the squares are in separate patches. */
  readonly loops: Vector3[][] = [];

  /** squares: of one grid. */
  constructor(squares: readonly Square[], size: number) {
    if (squares.length === 0) return;
    const origin = squares[0].centre;
    const cellOf = ({ centre }: Square) => [Math.round((centre.x - origin.x) / size), Math.round((centre.y - origin.y) / size)];
    const cells = squares.map(cellOf);
    const covered = new Set(cells.map((cell) => cell.join()));
    const level = new Map<string, number>();
    for (const { spot } of squares) level.set(spot.z.toFixed(1), (level.get(spot.z.toFixed(1)) ?? 0) + 1);
    const z = Number([...level].sort((a, b) => b[1] - a[1])[0][0]);

    // Everything that can be reached from beyond the squares without crossing one is outside.
    const [minX, minY] = [0, 1].map((k) => Math.min(...cells.map((cell) => cell[k])) - 1);
    const [maxX, maxY] = [0, 1].map((k) => Math.max(...cells.map((cell) => cell[k])) + 1);
    const outside = new Set([`${minX},${minY}`]);
    for (const key of outside) {
      const [x, y] = key.split(",").map(Number);
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const next = `${nx},${ny}`;
        if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY && !covered.has(next)) outside.add(next);
      }
    }

    // Each side of a square that faces outside, going round with the squares on the left.
    const sides = new Map<string, string[]>();
    for (const key of covered) {
      const [x, y] = key.split(",").map(Number);
      for (const [nx, ny, x0, y0, x1, y1] of [[x, y - 1, x, y, x + 1, y], [x + 1, y, x + 1, y, x + 1, y + 1], [x, y + 1, x + 1, y + 1, x, y + 1], [x - 1, y, x, y + 1, x, y]]) {
        if (!outside.has(`${nx},${ny}`)) continue;
        const from = `${x0},${y0}`;
        sides.set(from, [...(sides.get(from) ?? []), `${x1},${y1}`]);
      }
    }
    const place = (corner: string) => {
      const [x, y] = corner.split(",").map(Number);
      return new Vector3(origin.x + (x - 0.5) * size, origin.y + (y - 0.5) * size, z);
    };
    for (const start of sides.keys()) {
      const loop: Vector3[] = [];
      for (let next = sides.get(start)?.pop(); next; next = sides.get(next)?.pop()) loop.push(place(next));
      if (loop.length > 0) this.loops.push(Footprint.straightened(loop));
    }
  }

  /** Leaves out the points that aren't corners. */
  private static straightened(points: readonly Vector3[]): Vector3[] {
    return points.filter((point, i) => {
      const before = points.at(i - 1)!, after = points[(i + 1) % points.length];
      return Math.abs((point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x)) > 1e-6;
    });
  }
}
