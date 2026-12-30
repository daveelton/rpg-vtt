import { Group, Vector2 } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { Square } from "../squares/SquareMap.ts";

/** Draws the way a token would go. It shows through walls and floors, so none of it is lost. */
export class PathView {
  readonly group = new Group();
  private readonly materials: { order: number; material: LineMaterial }[];

  /** layer: paths on a higher layer are drawn over the others. */
  constructor(color: string, width: number, layer: number) {
    this.materials = [["#2b1a00", width + 4] as const, [color, width] as const].map(([line, linewidth], order) => ({
      order: 2 * layer + order,
      material: new LineMaterial({ color: line, linewidth, depthTest: false, transparent: true }),
    }));
    const resize = () => this.materials.forEach(({ material }) => material.resolution.copy(new Vector2(innerWidth, innerHeight)));
    addEventListener("resize", resize);
    resize();
  }

  show(path: readonly Square[]): void {
    for (const line of this.group.children) (line as Line2).geometry.dispose();
    this.group.clear();
    if (path.length < 2) return;
    const points = PathView.along(path);
    for (const { material, order } of this.materials) {
      const line = new Line2(new LineGeometry().setPositions(points), material);
      line.renderOrder = 10 + order;
      this.group.add(line);
    }
  }

  /** Along the line walked, bending where two squares meet so that it follows the stairs. */
  private static along(path: readonly Square[]): number[] {
    const lift = 0.12;
    const line: number[] = [];
    for (let i = 0; i + 1 < path.length; i++) {
      const [square, next] = [path[i], path[i + 1]];
      const height = (s: Square, x: number, y: number) => s.shape.base + s.shape.slopeX * x + s.shape.slopeY * y + lift;
      const isNear = (s: Square, x: number, y: number) => Math.hypot(x - s.centre.x, y - s.centre.y);
      const { points, climb } = square.links.get(next)!;
      if (climb > 0) {
        // Up and down each lip, just as it is climbed.
        for (const p of points) line.push(p.x, p.y, p.z + lift);
        continue;
      }
      points.forEach((p, k) => {
        if (k > 0) {
          // Where the line passes from one square to the other, both their surfaces are followed.
          const from = points[k - 1];
          const side = (t: number) => {
            const x = from.x + (p.x - from.x) * t, y = from.y + (p.y - from.y) * t;
            return { x, y, over: isNear(square, x, y) - isNear(next, x, y) };
          };
          const a = side(0).over, b = side(1).over;
          if (a < 0 && b >= 0) {
            const { x, y } = side(a / (a - b));
            line.push(x, y, height(square, x, y), x, y, height(next, x, y));
          }
        }
        const nearest = isNear(square, p.x, p.y) < isNear(next, p.x, p.y) ? square : next;
        line.push(p.x, p.y, height(nearest, p.x, p.y));
      });
    }
    return line;
  }
}
