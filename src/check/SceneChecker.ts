import { Vector3 } from "three";
import type { RoomModel } from "../room/RoomModel.ts";
import { RoomSurfaces } from "../room/RoomSurfaces.ts";
import type { JoinEnd, SceneInfo, SceneModel } from "../scene/SceneModel.ts";
import { SquareMap, USUAL_RULES } from "../squares/SquareMap.ts";
import type { Finding } from "./Finding.ts";
import { RoomChecker } from "./RoomChecker.ts";

/** Looks at how the rooms of a scene sit together, once each has been placed. Places are in the scene's axes. */
export class SceneChecker {
  private readonly scene: SceneModel;
  private readonly info: SceneInfo;
  private readonly findings: Finding[] = [];

  private constructor(scene: SceneModel, info: SceneInfo) {
    this.scene = scene;
    this.info = info;
  }

  static check(scene: SceneModel, info: SceneInfo): Finding[] {
    const checker = new SceneChecker(scene, info);
    checker.checkJoins();
    checker.checkOverlaps();
    checker.checkReach();
    checker.checkClimbables();
    return checker.findings;
  }

  private add(level: Finding["level"], text: string): void {
    this.findings.push({ level, text });
  }

  private static name([room, at]: JoinEnd): string {
    return at === undefined ? room : typeof at === "string" ? `${room} "${at}"` : `${room} at (${at.join(", ")})`;
  }

  private checkJoins(): void {
    const twice: string[] = [];
    this.scene.joins.forEach(({ from, to, exit, entry, links }, i) => {
      const what = `${SceneChecker.name(from)} to ${SceneChecker.name(to)}`;
      const [a, b] = [exit.getCenter(new Vector3()), entry.getCenter(new Vector3())];
      const [across, along] = exit.max.x - exit.min.x >= exit.max.y - exit.min.y ? (["x", "y"] as const) : (["y", "x"] as const);
      const aside = Math.abs(b[across] - a[across]), rise = entry.min.z - exit.min.z;
      const size = this.scene.squares.squareSize, { gapSquares = 0 } = this.info.joins[i];
      const gap = Math.abs(b[along] - a[along]) - gapSquares * size;
      if (links === 0) {
        const reasons = [
          Math.abs(rise) > 0.25 && `one side is ${Math.abs(rise).toFixed(1)} m higher than the other`,
          aside > 0.5 && `they are ${aside.toFixed(1)} m out of line`,
          gap > 1 && `there is a gap of ${gap.toFixed(1)} m between them, which "gapSquares": ${Math.max(1, Math.round((gap + gapSquares * size) / size))} would fill with floor`,
        ].filter(Boolean);
        this.add("fix", `Nobody can get from ${what}. ${reasons.length > 0 ? `${reasons.join(", and ").replace(/^./, (c) => c.toUpperCase())}.` : "They are in the right place, so look for a wall, a door frame or a hole in the floor in the way."}`);
        return;
      }
      if (aside > 0.6) this.add("ask", `${what}: ${aside.toFixed(1)} m out of line, though there is still a way through. Where two rooms meet more than once, one wrong place puts all of them out.`);
      else if (aside > 0.05) this.add("fine", `${what}: ${aside.toFixed(1)} m out of line, but there is still a way through.`);
      if (gapSquares === 0 && typeof from[1] === "string" && typeof to[1] === "string") twice.push(`${from[0]} to ${to[0]}`);
    });
if (twice.length > 0) this.add("fine", `Doors are made in both rooms at ${twice.length} of the ${this.scene.joins.length} joins (${[...new Set(twice)].join(", ")}). The app takes each pair as one door, but it only needs to be made in the room it opens into.`);
  }

  /** Things to climb that lead to nowhere in their own room, and not to one that it joins either. */
  private checkClimbables(): void {
    for (const [name, room] of this.scene.rooms) {
      const unused = new Set([...RoomChecker.climbed(room)].filter(([, tops]) => tops.size === 0).map(([part]) => part));
      if (unused.size === 0) continue;
      const joined = new Set(this.scene.joins.filter(({ from, to }) => from[0] === name || to[0] === name).map(({ from, to }) => this.scene.rooms.get(from[0] === name ? to[0] : from[0])!));
      const led = new Set([...joined].flatMap((other) => SceneChecker.climbsBetween(room, other)));
      for (const part of led) unused.delete(part);
      if (led.size > 0) this.add("fine", `Easy to climb, from one room to another: ${[...led].map((part) => `"${part}" in ${name}`).join(", ")}.`);
      if (unused.size > 0) this.add("ask", `${[...unused].join(", ")} in ${name}: ${RoomChecker.NOT_CLIMBED} If it leads to another room, scene.json has to join the two rooms at its foot.`);
    }
  }

  private static climbsBetween(one: RoomModel, two: RoomModel): string[] {
    const surfaces = new RoomSurfaces([one.surfaces, two.surfaces]), here = new Set(one.squares.squares);
    return surfaces.climbables.ways([...here, ...two.squares.squares], surfaces, one.info.squareSize)
      .filter(({ from, to }) => here.has(from) !== here.has(to)).flatMap(({ names }) => [...names]);
  }

  /** Two rooms with floor in the same place at the same height. The tops of things that can be climbed don't count: they may come near a floor above. */
  private checkOverlaps(): void {
    const byRoom = new Map([...this.scene.rooms].map(([name, room]) => [name, RoomChecker.onFoot(room)]));
    const names = [...byRoom.keys()];
    for (const [i, one] of names.entries()) for (const two of names.slice(i + 1)) {
      const shared = byRoom.get(one)!.filter(({ spot }) => byRoom.get(two)!.some((other) =>
        Math.hypot(other.spot.x - spot.x, other.spot.y - spot.y) < 0.9 && Math.abs(other.spot.z - spot.z) < 1.5));
      if (shared.length < 3) continue;
      const at = shared[0].place.map((v) => +v.toFixed(1)).join(", ");
      this.add("fix", `${one} and ${two} fill the same space: ${shared.length} squares of floor overlap, such as at (${at}) in the scene.`);
    }
  }

  private checkReach(): void {
    const [main, ...others] = SquareMap.groups(this.scene.squares.squares);
    const reached = new Set((main ?? []).flatMap(({ rooms }) => rooms));
    const lost = new Set(others.filter((piece) => piece.length >= 8).flat().flatMap(({ rooms }) => rooms).filter((room) => !reached.has(room)));
    for (const room of lost) this.add("fix", `Nobody can get to ${room} from the rest of the map.`);
    if (lost.size > 0) return;
    const [easy] = SquareMap.groups(main ?? [], (way) => way.climb === 0 && way.width >= USUAL_RULES.squeezeBelow);
    const strolled = new Set((easy ?? []).flatMap(({ rooms }) => rooms));
    const hard = [...reached].filter((room) => !strolled.has(room));
    if (hard.length > 0) this.add("ask", `Getting to ${hard.join(", ")} takes a climb or a squeeze.`);
  }
}
