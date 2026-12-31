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
  private stale: Object3D[] = [];
  private squares: readonly Square[] = [];
  private shown: { region: Region; reached: Square[]; isFaint: boolean }[] = [];
  /** Where the token with a number is on its way, if it is moving. What it carries is drawn there. */
  whereIs?: (carrier: number) => { square: Square; at: Vector3 } | undefined;

  constructor() {
    this.ground.frustumCulled = false;
    this.group.add(this.ground, this.shells);
  }

  /** squares: those in view. A region that is neither held near them nor reaches any isn't drawn. isFaint: which are drawn fainter. */
  show(regions: readonly Region[], squares: readonly Square[], isFaint: (region: Region) => boolean = () => false): void {
    this.squares = squares;
    this.shown = regions.filter(({ volume }) => volume).map((region) => ({ region, reached: region.reachedOf(squares), isFaint: isFaint(region) }))
      .filter(({ region, reached }) => reached.length > 0 || region.isNear(squares)).slice(0, VolumeShading.MOST);
    this.draw();
  }

  /** The shells to point at. Not those that are carried, as they go where their owner goes. */
  get targets(): Object3D[] {
    return this.shells.children.filter(({ userData }) => userData.region && userData.region.carrier === undefined);
  }

  /** Which of the shells pointed at is meant: the smallest, as it may be inside the others. */
  static meant(shells: readonly Object3D[]): Region | undefined {
    return shells.map(({ userData }) => userData.region as Region).sort((a, b) => a.volume!.reach - b.volume!.reach)[0];
  }

  /** Draws the same regions again. Only those that are carried can be somewhere else by now. */
  draw(): void {
    // The last ones are thrown away only when the next have been drawn, or their shaders would be made afresh each time.
    RegionsView.discard(this.stale);
    this.stale = [...this.shells.children];
    this.shells.clear();
    const now = this.shown.map(({ region, reached, isFaint }) => {
      const carrier = region.carrier === undefined ? undefined : this.whereIs?.(region.carrier);
      if (!carrier) return { region, reached, isFaint, volume: region.volume! };
      const passing = region.clone();
      passing.carryTo(carrier.square, carrier.at);
      return { region: passing, reached: passing.reachedOf(this.squares), isFaint, volume: passing.volume! };
    });
    this.shading.set(now.map(({ region: { color, carrier }, volume }) => ({ volume, color, carrier })));
    const corners: number[] = [], whose: number[] = [], whole: number[] = [];
    now.forEach(({ region, volume, reached, isFaint }, i) => {
      const [strength, line] = isFaint ? [this.strength / 2, 0.4] : [this.strength];
      for (const piece of volume.pieces) {
        const [surface, edges] = VolumeShell.draw(piece, region.color, strength, line);
        surface.userData.region = region;
        this.shells.add(surface, edges);
      }
      // What carries a region shows where it is held.
      if (region.carrier === undefined) for (const { foot, at } of region.pins) this.shells.add(...RegionsView.pin(at, foot, region.color));
      for (const square of reached) {
        const isPainted = region.where.squares.has(square);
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

  private static discard(parts: readonly Object3D[]): void {
    for (const part of parts as (Mesh | LineSegments)[]) {
      part.geometry.dispose();
      (part.material as MeshBasicMaterial).dispose();
    }
  }
}
