import { Box3, Group, Matrix4, Vector3, type Mesh, type Object3D } from "three";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SquareFinder } from "../squares/SquareFinder.ts";
import { KeptSquares, type KeptRoom } from "../squares/KeptSquares.ts";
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
  /** A corner of the room's grid, and whether it was found marked on the floor. */
  readonly grid: Vector3;
  readonly isGridMarked: boolean;
  readonly squares: SquareMap;
  /** Of everything that the squares were found from. */
  readonly mark: string;
  /** Whether the squares were read from where they were kept, and not found. */
  readonly wasKept: boolean;
  private readSurfaces?: RoomSurfaces;
  /** The model's "room" node, whose children are the parts, in the room's own axes. */
  private readonly axes: Object3D;
  /** The space each door leaf fills when shut, in the scene's axes. */
  private readonly leaves = new Map<string, Box3>();
  /** Every part by name, those of detached doors too. */
  private readonly byName = new Map<string, Object3D>();
  /** Where each door leaf is when shut, once it has been moved. */
  private readonly shut = new Map<string, Matrix4>();

  private constructor(info: RoomInfo, model: Object3D, placement: Vector3, hide: readonly string[], mark: string, kept?: KeptRoom) {
    this.mark = mark;
    // A door that is left out isn't a door any more.
    this.info = { ...info, doors: info.doors.filter(({ part }) => !hide.includes(part)) };
    this.model = model;
    this.placement = placement;
    const axes = model.getObjectByName("room");
    if (!axes) throw new Error(`${info.room}: the model has no "room" node`);
    this.axes = axes;
    // The names in the file. three.js changes some, so as not to have two the same among the pieces of parts.
    for (const part of axes.children) {
      part.name = part.userData.name ?? part.name;
      this.byName.set(part.name, part);
    }
    for (const name of hide) {
      this.part(name).removeFromParent();
      this.byName.delete(name);
    }
    for (const door of this.info.doors) this.leaves.set(door.joint, this.extentOf(door.part));
    model.position.set(placement.x, placement.z, -placement.y); // models are Y up
    this.wasKept = kept?.mark === mark;
    if (kept && this.wasKept) {
      this.grid = new Vector3(...kept.grid);
      this.isGridMarked = kept.isGridMarked;
      this.squares = KeptSquares.read(kept.map);
      return;
    }
    const { corner, isMarked } = this.surfaces.gridCorner(info.squareSize, placement);
    this.grid = corner;
    this.isGridMarked = isMarked;
    const bounds = new Box3(new Vector3(...info.bounds.min), new Vector3(...info.bounds.max)).translate(placement);
    this.squares = new SquareFinder(this.surfaces, info.squareSize, this.grid).find(bounds, [...this.leaves.values()]);
    this.surfaces.forget();
  }

  /**
   * hide: parts to leave out altogether, such as one that another room has too.
   * kept: the room's squares from another time. They are found afresh if anything has changed since.
   */
  static async parse(
    loader: GLTFLoader, info: RoomInfo, glb: ArrayBuffer, placement = new Vector3(), hide: readonly string[] = [], kept?: KeptRoom,
  ): Promise<RoomModel> {
    const mark = KeptSquares.mark(glb, JSON.stringify([info, placement.toArray(), hide]));
    return new RoomModel(info, (await loader.parseAsync(glb, "")).scene, placement, hide, mark, kept);
  }

  /** What the squares are found on. Read from the model when it is first asked for, as play has no use for it. */
  get surfaces(): RoomSurfaces {
    return this.readSurfaces ??= RoomSurfaces.fromModel(this.axes, new Set(this.info.doors.map((door) => door.part)), this.placement);
  }

  /** Lets go of the surfaces, to save memory. They are read again if asked for. */
  forgetSurfaces(): void {
    this.readSurfaces = undefined;
  }

  /** The squares, to be kept for another time. */
  keep(): KeptRoom {
    return { mark: this.mark, grid: this.grid.toArray(), isGridMarked: this.isGridMarked, map: KeptSquares.write(this.squares) };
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

  /** Whether a door has more than one leaf. */
  isDouble(joint: string): boolean {
    return this.leavesOf(joint).length > 1;
  }

  /**
   * Takes a door out of the room's model, so that it can be shown without the room. Gives
   * what to draw in its place, which has the door just where it was.
   */
  detachDoor(joint: string): Object3D {
    this.axes.updateWorldMatrix(true, false);
    const apart = new Group();
    apart.matrixAutoUpdate = false;
    apart.matrix.copy(this.axes.matrixWorld);
    for (const { part } of this.leavesOf(joint)) {
      const leaf = this.part(part);
      apart.add(leaf);
      // Its own materials, as the room may be drawn darker than the door, or not at all.
      leaf.traverse((node) => {
        const mesh = node as Mesh;
        if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
      });
    }
    return apart;
  }

  /** Draws a door part of the way open: 0 is shut, and 1 as far as it goes, or a right angle. */
  swingDoor(joint: string, amount: number): void {
    const leaves = this.leavesOf(joint);
    const [low, high] = leaves.find((leaf) => leaf.joint === joint)?.limits ?? [0, 90];
    const furthest = Math.abs(low) > Math.abs(high) ? low : high;
    for (const leaf of leaves) {
      const far = amount * furthest * (leaf.follows ? leaf.ratio ?? 1 : 1);
      const axis = new Vector3(...leaf.axis), origin = new Vector3(...leaf.origin);
      const move = leaf.kind === "slide"
        ? new Matrix4().makeTranslation(axis.multiplyScalar(far))
        : new Matrix4().makeTranslation(origin)
          .multiply(new Matrix4().makeRotationAxis(axis, (Math.max(-90, Math.min(90, far)) * Math.PI) / 180))
          .multiply(new Matrix4().makeTranslation(origin.clone().negate()));
      const part = this.part(leaf.part);
      if (!this.shut.has(leaf.part)) {
        part.updateMatrix();
        this.shut.set(leaf.part, part.matrix.clone());
        part.matrixAutoUpdate = false;
      }
      part.matrix.copy(this.shut.get(leaf.part)!).premultiply(move);
      part.matrixWorldNeedsUpdate = true;
    }
  }

  /** Each leaf of a door as a line along its middle, wherever it has swung to. In the scene's axes. */
  leafLines(joint: string): [Vector3, Vector3][] {
    return this.leavesOf(joint).map(({ joint: own, part }) => {
      const { min, max } = this.leaves.get(own)!.clone().translate(this.placement.clone().negate());
      const [x, y] = [(min.x + max.x) / 2, (min.y + max.y) / 2];
      const ends: [Vector3, Vector3] = max.x - min.x > max.y - min.y
        ? [new Vector3(min.x, y, max.z), new Vector3(max.x, y, max.z)] : [new Vector3(x, min.y, max.z), new Vector3(x, max.y, max.z)];
      const shut = this.shut.get(part);
      const move = shut ? this.part(part).matrix.clone().multiply(shut.clone().invert()) : new Matrix4();
      for (const end of ends) end.applyMatrix4(move).add(this.placement);
      return ends;
    });
  }

  /** Every part: its name, what it is made of, and the space it fills. In the scene's axes. */
  get parts(): { name: string; material: string; extent: Box3 }[] {
    return [...this.byName].map(([name, { userData }]) => ({ name, material: userData.material ?? "", extent: this.extentOf(name) }));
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
    const node = this.byName.get(name);
    if (!node) throw new Error(`${this.info.room}: no part called ${name}`);
    return node;
  }

  private extentOf(name: string): Box3 {
    const node = this.part(name);
    this.axes.updateWorldMatrix(true, true);
    node.updateWorldMatrix(true, true); // it may be a door that has been detached
    const toScene = new Matrix4().copy(this.axes.matrixWorld).invert().premultiply(new Matrix4().makeTranslation(this.placement));
    return new Box3().setFromObject(node, true).applyMatrix4(toScene);
  }
}
