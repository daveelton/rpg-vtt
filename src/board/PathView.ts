import { Group, Vector2 } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { Square } from "../squares/SquareMap.ts";
import { WalkLine } from "./WalkLine.ts";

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
    const points = new WalkLine(path, 0.12).points.flatMap(({ at }) => at.toArray());
    for (const { material, order } of this.materials) {
      const line = new Line2(new LineGeometry().setPositions(points), material);
      line.renderOrder = 10 + order;
      this.group.add(line);
    }
  }
}
