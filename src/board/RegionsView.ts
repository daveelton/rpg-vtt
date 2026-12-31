import {
  BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineLoop, LineSegments, Mesh, MeshBasicMaterial, SphereGeometry, Vector3,
  type Object3D,
} from "three";
import type { Region } from "../regions/Region.ts";
import type { Square } from "../squares/SquareMap.ts";
import { VolumeShading } from "./VolumeShading.ts";
import { VolumeShell } from "./VolumeShell.ts";

/** Draws regions as see-through shells, the squares they cross, and pins at the places they are held by. */
export class RegionsView {
  readonly group = new Group();
  readonly shading = new VolumeShading();
  /** How solid the shells look, from 0 to 1. */
  strength = 0.25;
  private readonly ground = new Mesh(new BufferGeometry(), this.shading.ground());
  private readonly shells = new Group();

  constructor() {
    this.ground.frustumCulled = false;
    this.group.add(this.ground, this.shells);
  }

  /** squares: those in view. */
  show(regions: readonly Region[], squares: readonly Square[]): void {
    RegionsView.empty(this.shells);
    const placed = regions.flatMap((region) => {
      const { volume, color } = region;
      return volume ? [{ region, volume, color }] : [];
    });
    this.shading.set(placed);
    for (const { pins, color } of regions) for (const { foot, at } of pins) this.shells.add(...RegionsView.pin(at, foot, color));
    const corners: number[] = [], whose: number[] = [], whole: number[] = [];
    placed.slice(0, VolumeShading.MOST).forEach(({ region: { where }, volume, color }, i) => {
      for (const piece of volume.pieces) this.shells.add(...VolumeShell.draw(piece, color, this.strength));
      for (const square of squares) {
        const isPainted = where.squares.has(square);
        if (!isPainted && !volume.crosses(square)) continue;
        const { minX, maxX, minY, maxY, base, slopeX, slopeY } = square.shape;
        for (const [x, y] of [[minX, minY], [maxX, minY], [maxX, maxY], [minX, minY], [maxX, maxY], [minX, maxY]]) {
          corners.push(x, y, base + slopeX * x + slopeY * y + 0.045);
          whose.push(i);
          whole.push(isPainted ? 1 : 0);
        }
      }
    });
    this.ground.geometry.dispose();
    this.ground.geometry = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(corners, 3))
      .setAttribute("region", new Float32BufferAttribute(whose, 1)).setAttribute("whole", new Float32BufferAttribute(whole, 1));
  }

  /** Seen through everything, as it says where the region is held. */
  private static pin(from: Vector3, foot: Vector3, color: string): Object3D[] {
    const ink = new LineBasicMaterial({ color: "#1d2b33", depthTest: false, transparent: true });
    const ring = Array.from({ length: 32 }, (_, i) => (i / 32) * 2 * Math.PI)
      .map((turn) => new Vector3(foot.x + 0.4 * Math.cos(turn), foot.y + 0.4 * Math.sin(turn), foot.z + 0.06));
    const dot = new Mesh(new SphereGeometry(0.14, 16, 12), new MeshBasicMaterial({ color, depthTest: false, transparent: true }));
    dot.position.copy(from);
    const parts = [
      new Line(new BufferGeometry().setFromPoints([foot, from]), ink), new LineLoop(new BufferGeometry().setFromPoints(ring), ink.clone()), dot,
    ];
    for (const part of parts) part.renderOrder = 3;
    return parts;
  }

  private static empty(group: Group): void {
    for (const part of group.children as (Mesh | LineSegments)[]) {
      part.geometry.dispose();
      (part.material as MeshBasicMaterial).dispose();
    }
    group.clear();
  }
}
