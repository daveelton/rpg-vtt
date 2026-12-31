import { Vector3, type Box3 } from "three";
import type { RoomModel } from "../room/RoomModel.ts";
import { SceneModel, type JoinEnd, type SceneInfo } from "../scene/SceneModel.ts";

/**
 * Works out where rooms sit from the doors and openings that meet. The first room stays
 * where it is, and each of the others is moved, never turned, so that its side of a join
 * lies against the other. Where two rooms meet more than once, the misfit is shared out.
 */
export class RoomPlacer {
  private readonly info: SceneInfo;
  /** Each with its own origin at 0. */
  private readonly rooms: ReadonlyMap<string, RoomModel>;
  readonly placed = new Map<string, Vector3>();

  constructor(info: SceneInfo, rooms: ReadonlyMap<string, RoomModel>) {
    this.info = info;
    this.rooms = rooms;
    for (const [name, { placement }] of Object.entries(info.rooms)) if (placement) this.placed.set(name, new Vector3(...placement));
    const [first] = rooms.keys();
    if (this.placed.size === 0 && first !== undefined) this.placed.set(first, new Vector3());
    while (this.placeNext());
  }

  /** The rooms that no join says how to place. */
  get unplaced(): string[] {
    return [...this.rooms.keys()].filter((name) => !this.placed.has(name));
  }

  private placeNext(): boolean {
    for (const name of this.unplaced) {
      const wanted = this.info.joins.flatMap((join) => {
        if (join.to[0] === name) return this.offsets(join.from, join.to, join.gapSquares);
        if (join.from[0] === name) return this.offsets(join.to, join.from, join.gapSquares);
        return [];
      });
      if (wanted.length === 0) continue;
      const mean = wanted.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(wanted.length);
      this.placed.set(name, this.nudged(name, mean));
      return true;
    }
    return false;
  }

  /** Moves a room a hand's breadth, if that lines its grid up with that of a room it meets. */
  private nudged(name: string, where: Vector3): Vector3 {
    const { grid, info: { squareSize } } = this.rooms.get(name)!;
    const next = this.info.joins.flatMap(({ from, to }) => (from[0] === name ? [to[0]] : to[0] === name ? [from[0]] : [])).find((other) => this.placed.has(other))!;
    const lines = this.placed.get(next)!.clone().add(this.rooms.get(next)!.grid);
    const nudge = (k: 0 | 1) => {
      const off = lines.getComponent(k) - where.getComponent(k) - grid.getComponent(k);
      const least = off - Math.round(off / squareSize) * squareSize;
      return Math.abs(least) <= 0.25 ? least : 0;
    };
    return new Vector3(...[where.x + nudge(0), where.y + nudge(1), where.z].map((v) => +v.toFixed(2) + 0));
  }

  /** The outside of the room that an opening is in, if it is in an outer wall across this axis. */
  private static outside({ info: { bounds } }: RoomModel, opening: Box3, k: "x" | "y"): { at: number; side: "min" | "max" } | undefined {
    const middle = (opening.min[k] + opening.max[k]) / 2, axis = k === "x" ? 0 : 1;
    return (["min", "max"] as const).map((side) => ({ at: bounds[side][axis], side })).find(({ at }) => Math.abs(at - middle) < 0.6);
  }

  /** Where one side of a join would put the room on the other side, if that can be told. */
  private offsets(there: JoinEnd, here: JoinEnd, gapSquares = 0): Vector3[] {
    const base = this.placed.get(there[0]), other = this.rooms.get(there[0]), room = this.rooms.get(here[0]);
    if (!base || !other || !room) return [];
    const [a, b] = [SceneModel.opening(other, there[1]), SceneModel.opening(room, here[1])];
    if (!a || !b) return []; // a side with no door or place named says nothing about where it is
    const middle = (box: typeof a) => box.getCenter(new Vector3()).setZ(Math.round(box.min.z * 10) / 10); // doors hang a hair above the floor
    const from = middle(a);
    const offset = base.clone().add(from).sub(middle(b));
    // Doorways are often given at the inside of the wall. It is the outsides that should touch.
    for (const k of ["x", "y"] as const) {
      const [faceA, faceB] = [RoomPlacer.outside(other, a, k), RoomPlacer.outside(room, b, k)];
      if (faceA && faceB && faceA.side !== faceB.side) offset[k] = base[k] + faceA.at - faceB.at;
    }
    if (gapSquares > 0) {
      // Out through the door: away from the middle of the room it is in.
      const { min, max } = other.info.bounds;
      const out = from.clone().sub(new Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, from.z));
      const size = a.getSize(new Vector3());
      const along = size.x > size.y ? new Vector3(0, Math.sign(out.y), 0) : size.y > size.x ? new Vector3(Math.sign(out.x), 0, 0)
        : Math.abs(out.x) > Math.abs(out.y) ? new Vector3(Math.sign(out.x), 0, 0) : new Vector3(0, Math.sign(out.y), 0);
      offset.addScaledVector(along, gapSquares * room.info.squareSize);
    }
    return [offset];
  }
}
