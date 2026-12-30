import { Group } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { SceneModel } from "../scene/SceneModel.ts";

/**
 * Dashed rectangles for the GM, in place of whatever is out of their view: each room, and
 * the floor joining two rooms. Red if the players can see it, or else grey.
 */
export class OutlinesView {
  readonly group = new Group();
  private readonly outlines: { line: Line2; rooms: readonly string[] }[] = [];
  private readonly seen = OutlinesView.dashes("#d42020");
  private readonly unseen = OutlinesView.dashes("#7d8a91");

  constructor(place: SceneModel) {
    for (const { floor: { min, max }, rooms } of place.solids) {
      const corners = [[min.x, min.y], [max.x, min.y], [max.x, max.y], [min.x, max.y], [min.x, min.y]];
      const line = new Line2(new LineGeometry().setPositions(corners.flatMap(([x, y]) => [x, y, max.z])), this.unseen);
      line.computeLineDistances(); // dashes are measured along the line
      this.group.add(line);
      this.outlines.push({ line, rooms });
    }
  }

  private static dashes(color: string): LineMaterial {
    const material = new LineMaterial({ color, linewidth: 3, dashed: true, dashSize: 0.9, gapSize: 0.6 });
    const resize = () => material.resolution.set(innerWidth, innerHeight);
    addEventListener("resize", resize);
    resize();
    return material;
  }

  show(lookOf: (rooms: readonly string[]) => "seen" | "unseen" | "none"): void {
    for (const { line, rooms } of this.outlines) {
      const look = lookOf(rooms);
      line.visible = look !== "none";
      line.material = look === "seen" ? this.seen : this.unseen;
      line.renderOrder = look === "seen" ? 1 : 0; // where two meet, red shows
    }
  }
}
