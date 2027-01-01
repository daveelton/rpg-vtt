import type { Finding } from "./Finding.ts";
import { RoomChecker } from "./RoomChecker.ts";
import { SceneChecker } from "./SceneChecker.ts";
import type { SceneModel } from "../scene/SceneModel.ts";
import { SquareMap } from "../squares/SquareMap.ts";
import type { MapFiles } from "../import/MapFiles.ts";

/** Everything the checks have to say about a map, as text for a person or a Claude session to read. */
export class MapReport {
  readonly sections: { title: string; intro: string; findings: Finding[] }[] = [];
  static readonly HEADINGS = { fix: "Put right", ask: "Is this what you meant?", fine: "Fine as it is" } as const;
  /** The map as the app would load it, if its rooms could all be placed. */
  scene?: SceneModel;

  static async of(map: MapFiles, onRoom?: (title: string) => Promise<void>): Promise<MapReport> {
    const report = new MapReport();
    const rooms = await map.models(onRoom);
    const joined: Finding[] = map.missing.map((name) => ({ level: "fix", text: `The scene has a room called ${name}, but there is no file for it.` }));
    for (const [name, room] of rooms) {
      const { squares } = room.squares;
      const { min, max } = room.info.bounds;
      report.sections.push({
        title: map.info.rooms[name].title,
        intro: `${(max[0] - min[0]).toFixed(1)} by ${(max[1] - min[1]).toFixed(1)} m, ${squares.length} squares, ${RoomChecker.onFoot(room).length} of them joined up without a climb or a squeeze. Doors: ${room.info.doors.filter((d) => !d.follows).map((d) => d.joint).join(", ") || "none"}.`,
        findings: RoomChecker.check(room, map.markers?.[name], rooms.size === 1),
      });
    }
    for (const name of Object.keys(map.markers ?? {})) {
      if (!map.info.rooms[name]) joined.push({ level: "fix", text: `There are map tokens for a room called ${name}, which isn't in the scene.` });
    }
    if (rooms.size > 1 || map.info.joins.length > 0) {
      const known = new Set(rooms.keys());
      for (const { from, to } of map.info.joins) for (const [room, at] of [from, to]) {
        if (!known.has(room)) joined.push({ level: "fix", text: `A join names a room called ${room}, which isn't in the scene.` });
        else if (typeof at === "string" && !rooms.get(room)!.info.doors.some((d) => d.joint === at)) {
          joined.push({ level: "fix", text: `A join names a door "${at}" in ${room}, which has ${rooms.get(room)!.info.doors.map((d) => d.joint).join(", ") || "no doors"}.` });
        }
      }
      if (joined.length === 0) {
        const lost = map.place(rooms);
        for (const name of lost) {
          joined.push({ level: "fix", text: `Nothing says where ${name} is. Add a join to scene.json between it and another room, with a door or a place on both sides, as the page on map files shows.` });
        }
        report.scene = await map.scene();
        joined.push(...SceneChecker.check(report.scene, map.info));
      }
      const where = Object.entries(map.info.rooms).filter(([, { placement }]) => placement).map(([name, { placement }]) => `${name} at (${placement!.join(", ")})`);
      report.sections.push({ title: "How the rooms meet", intro: where.length > 0 ? `Placed, in metres: ${where.join("; ")}.` : "", findings: joined });
    } else if (rooms.size === 1) {
      map.place(rooms);
      report.scene = await map.scene();
      if (joined.length > 0) report.sections.push({ title: "Files", intro: "", findings: joined });
    }
    return report;
  }

  get toFix(): number {
    return this.count("fix");
  }

  /** Whether everywhere on the map can be reached from everywhere else. */
  get isJoinedUp(): boolean {
    return this.scene !== undefined && SquareMap.groups(this.scene.squares.squares).filter((piece) => piece.length >= 8).length === 1;
  }

  count(level: Finding["level"]): number {
    return this.sections.flatMap(({ findings }) => findings).filter((finding) => finding.level === level).length;
  }

  toString(): string {
    const [fix, ask] = [this.count("fix"), this.count("ask")];
    const lines = [`# ${fix || "Nothing"} to put right${ask > 0 ? `, ${ask} to think about` : ""}`, "",
      "\"Put right\" gets in the way of play. \"Is this what you meant?\" may be a mistake: only you can tell, so look at each one. \"Fine as it is\" is what the app copes with, so don't change the map for it.", ""];
    for (const { title, intro, findings } of this.sections) {
      lines.push(`## ${title}`, "");
      if (intro) lines.push(intro, "");
      for (const level of ["fix", "ask", "fine"] as const) {
        const some = findings.filter((finding) => finding.level === level);
        if (some.length > 0) lines.push(`**${MapReport.HEADINGS[level]}**`, "", ...some.map(({ text }) => `- ${text}`), "");
      }
      if (findings.length === 0) lines.push("Nothing to report.", "");
    }
    return lines.join("\n");
  }
}
