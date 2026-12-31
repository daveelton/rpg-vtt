import { Box3, Vector3, type Object3D } from "three";
import { Door } from "../game/Door.ts";
import type { RoomModel } from "../room/RoomModel.ts";
import type { Square } from "../squares/SquareMap.ts";

/**
 * A door on the board: its leaves, how they open, and the doorway they fill. A door made in
 * both of the rooms it joins is one door, with leaves from each.
 */
export class DoorModel {
  readonly door: Door;
  /** What to draw. It stands apart from the rooms, as the door is seen from both sides. */
  readonly models: readonly Object3D[];
  /** The space the door fills when shut, in the scene's axes. */
  readonly doorway: Box3;
  private readonly made: readonly { room: RoomModel; joint: string }[];

  /** made: the door in each room that has it, by its joint's name. rooms: those it is seen from. squares: all that are on the board. */
  constructor(made: readonly { name: string; room: RoomModel; joint: string }[], rooms: readonly string[], squares: readonly Square[], squareSize: number) {
    this.made = made;
    const [{ name, room, joint }] = made;
    const doorways = made.map((one) => one.room.doorway(one.joint));
    this.doorway = doorways.reduce((all, box) => all.union(box), new Box3());
    this.models = made.map((one) => one.room.detachDoor(one.joint));
    const crossings: [Square, Square][] = [];
    for (const square of squares) {
      if (this.doorway.distanceToPoint(square.spot) > 1.6 * squareSize) continue;
      for (const [next, { points }] of square.links) {
        if (square.id < next.id && points.some((p, i) => i > 0 && doorways.some((box) => DoorModel.crosses(box, points[i - 1], p)))) crossings.push([square, next]);
      }
    }
    this.door = new Door(`${name}/${joint}`, DoorModel.title(joint, room.isDouble(joint)), rooms, crossings);
  }

  /** How far open it is drawn, from 0 for shut to 1. */
  swing(part: number): void {
    for (const { room, joint } of this.made) room.swingDoor(joint, part);
  }

  /** The leaves as lines, for a view from above. */
  get lines(): [Vector3, Vector3][] {
    return this.made.flatMap(({ room, joint }) => room.leafLines(joint));
  }

  /** "cellar_door_swing" is the "Cellar door". Left and right are kept where they tell two doors apart, not two leaves of one. */
  private static title(joint: string, isDouble: boolean): string {
    const words = joint.replace(/[ _.-]+(swing|slide)([ _.]?\d+)?$/i, "").replace(isDouble ? /[ _.-]+(left|right)$/i : /$^/, "").replace(/[_.-]+/g, " ").trim();
    return (words || "door").replace(/^./, (c) => c.toUpperCase());
  }

  /** Whether a step passes through a doorway, a hand's breadth either side included. */
  private static crosses({ min, max }: Box3, from: Vector3, to: Vector3): boolean {
    const low = Math.min(from.z, to.z), high = Math.max(from.z, to.z);
    if (high < min.z - 0.5 || low > max.z) return false;
    let start = 0, end = 1;
    for (const k of ["x", "y"] as const) {
      const [near, far] = [min[k] - 0.1 - from[k], max[k] + 0.1 - from[k]], run = to[k] - from[k];
      if (Math.abs(run) < 1e-9) {
        if (near > 0 || far < 0) return false;
        continue;
      }
      start = Math.max(start, Math.min(near / run, far / run));
      end = Math.min(end, Math.max(near / run, far / run));
    }
    return start <= end;
  }
}
