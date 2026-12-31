import { Box3, Matrix4, Vector3, type Mesh, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SquareFinder } from "../squares/SquareFinder.ts";
import type { SquareMap } from "../squares/SquareMap.ts";
import { RoomSurfaces } from "./RoomSurfaces.ts";

/** The details file beside each GLB. RoomConverter writes it for rooms from 3D Builds. */
export interface RoomInfo {
  room: string;
  squareSize: number;
  bounds: { min: number[]; max: number[] };
  doors: { part: string; origin: number[]; axis: number[]; limits: number[] | null; follows?: string; ratio?: number; joint: string; kind: string }[];
}

/** One converted room, placed in a scene: its 3D model, and the squares found on it. */
export class RoomModel {
  readonly info: RoomInfo;
  /** The whole model, Y up, ready to go in a three.js scene. */
  readonly model: Object3D;
  /** Where the room's own origin sits in the scene. Metres, Z up. */
  readonly placement: Vector3;
  readonly surfaces: RoomSurfaces;
  /** A corner of the room's grid, and whether it was found marked on the floor. */
  readonly grid: Vector3;
  readonly isGridMarked: boolean;
  readonly squares: SquareMap;
  /** The model's "room" node, whose children are the parts, in the room's own axes. */
  private readonly axes: Object3D;
  /** The space each door leaf fills when shut, in the scene's axes. */
  private readonly leaves = new Map<string, Box3>();

  private constructor(info: RoomInfo, model: Object3D, placement: Vector3, hide: readonly string[]) {
    this.info = info;
    this.model = model;
    this.placement = placement;
    const axes = model.getObjectByName("room");
    if (!axes) throw new Error(`${info.room}: the model has no "room" node`);
    this.axes = axes;
    // The names in the file. three.js changes some, so as not to have two the same among the pieces of parts.
    for (const part of axes.children) part.name = part.userData.name ?? part.name;
    for (const name of hide) this.part(name).removeFromParent();
    for (const door of info.doors) this.leaves.set(door.joint, this.extentOf(door.part));
    model.position.set(placement.x, placement.z, -placement.y); // models are Y up
    this.surfaces = RoomSurfaces.fromModel(axes, new Set(info.doors.map((door) => door.part)), placement);
    const { corner, isMarked } = this.surfaces.gridCorner(info.squareSize, placement);
    this.grid = corner;
    this.isGridMarked = isMarked;
    const bounds = new Box3(new Vector3(...info.bounds.min), new Vector3(...info.bounds.max)).translate(placement);
    this.squares = new SquareFinder(this.surfaces, info.squareSize, this.grid).find(bounds, [...this.leaves.values()]);
  }

  /** hide: parts to leave out altogether, such as one that another room has too. */
  static async parse(loader: GLTFLoader, info: RoomInfo, glb: ArrayBuffer, placement = new Vector3(), hide: readonly string[] = []): Promise<RoomModel> {
    return new RoomModel(info, (await loader.parseAsync(glb, "")).scene, placement, hide);
  }

  /** A door by its joint's name, with the leaves that move along with it. */
  private leavesOf(joint: string): RoomInfo["doors"] {
    const leaves = this.info.doors.filter((door) => door.joint === joint || door.follows === joint);
    if (leaves.length === 0) throw new Error(`${this.info.room}: no door called ${joint}`);
    return leaves;
  }

  /** The space a door fills when shut, all its leaves together. In the scene's axes. */
  doorway(joint: string): Box3 {
    return this.leavesOf(joint).reduce((space, leaf) => space.union(this.leaves.get(leaf.joint)!), new Box3());
  }

  /** Stands a door open as far as it goes, or to a right angle. */
  openDoor(joint: string): void {
    const leaves = this.leavesOf(joint);
    const [low, high] = leaves.find((leaf) => leaf.joint === joint)?.limits ?? [0, 90];
    const furthest = Math.abs(low) > Math.abs(high) ? low : high;
    for (const leaf of leaves) {
      const amount = furthest * (leaf.follows ? leaf.ratio ?? 1 : 1);
      const axis = new Vector3(...leaf.axis), origin = new Vector3(...leaf.origin);
      const move = leaf.kind === "slide"
        ? new Matrix4().makeTranslation(axis.multiplyScalar(amount))
        : new Matrix4().makeTranslation(origin)
          .multiply(new Matrix4().makeRotationAxis(axis, (Math.max(-90, Math.min(90, amount)) * Math.PI) / 180))
          .multiply(new Matrix4().makeTranslation(origin.clone().negate()));
      this.part(leaf.part).applyMatrix4(move);
    }
  }

  /** Every part: its name, what it is made of, and the space it fills. In the scene's axes. */
  get parts(): { name: string; material: string; extent: Box3 }[] {
    return this.axes.children.map(({ name, userData }) => ({ name, material: userData.material ?? "", extent: this.extentOf(name) }));
  }

  /** Whether a part is a solid with an inside, and not a sheet or a shell with a side missing. */
  isSolid(name: string): boolean {
    const [a, b, c, total] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
    let area = 0, volume = 0;
    this.part(name).traverse((node) => {
      if (!(node as Mesh).isMesh) return;
      const { geometry, matrixWorld } = node as Mesh, position = geometry.getAttribute("position"), index = geometry.getIndex();
      for (let i = 0; i + 2 < (index ? index.count : position.count); i += 3) {
        [a, b, c].forEach((corner, k) => corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrixWorld));
        volume += a.dot(b.clone().cross(c)) / 6;
        const face = b.clone().sub(a).cross(c.clone().sub(a)).multiplyScalar(0.5);
        area += face.length();
        total.add(face);
      }
    });
    // The faces of a closed solid point every way equally. A sheet with two sides does too, but holds nothing.
    return area === 0 || (total.length() < 0.02 * area && Math.abs(volume) > 0.001 * area);
  }

  private part(name: string): Object3D {
    const node = this.axes.children.find((part) => part.name === name);
    if (!node) throw new Error(`${this.info.room}: no part called ${name}`);
    return node;
  }

  private extentOf(name: string): Box3 {
    const node = this.part(name);
    this.axes.updateWorldMatrix(true, true);
    const toScene = new Matrix4().copy(this.axes.matrixWorld).invert().premultiply(new Matrix4().makeTranslation(this.placement));
    return new Box3().setFromObject(node, true).applyMatrix4(toScene);
  }
}
