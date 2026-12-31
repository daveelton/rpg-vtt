import type { Finding } from "../../src/check/Finding.ts";
import { RoomChecker } from "../../src/check/RoomChecker.ts";
import { SceneChecker } from "../../src/check/SceneChecker.ts";
import type { SceneModel } from "../../src/scene/SceneModel.ts";
import { SquareMap } from "../../src/squares/SquareMap.ts";
import type { MapFolder } from "./MapFolder.ts";

/** Everything the checks have to say about a map, as text for a person or a Claude session to read. */
export class MapReport {
  private readonly sections: { title: string; intro: string; findings: Finding[] }[] = [];
  /** The map as the app would load it, if its rooms could all be placed. */
  scene?: SceneModel;

  static async of(map: MapFolder): Promise<MapReport> {
    const report = new MapReport();
    const rooms = await map.rooms();
    const joined: Finding[] = map.missing.map((name) => ({ level: "fix", text: `The scene has a room called ${name}, but there is no file for it.` }));
    for (const [name, room] of rooms) {
      const { squares } = room.squares;
      const { min, max } = room.info.bounds;
      report.sections.push({
        title: map.info.rooms[name].title,
        intro: `${(max[0] - min[0]).toFixed(1)} by ${(max[1] - min[1]).toFixed(1)} m, ${squares.length} squares, doors: ${room.info.doors.filter((d) => !d.follows).map((d) => d.joint).join(", ") || "none"}.`,
        findings: RoomChecker.check(room),
      });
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
          joined.push({ level: "fix", text: `Nothing says where ${name} is. Add a join to scene.json between it and another room, with a door or a place on both sides, as docs/room-files.md shows.` });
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
    return this.sections.flatMap(({ findings }) => findings).filter(({ level }) => level === "fix").length;
  }

  /** Whether everywhere on the map can be reached from everywhere else. */
  get isJoinedUp(): boolean {
    return this.scene !== undefined && SquareMap.groups(this.scene.squares.squares).filter((piece) => piece.length >= 8).length === 1;
  }

  toString(): string {
    const lines = [this.toFix === 0 ? "# Nothing to put right" : `# ${this.toFix} thing${this.toFix > 1 ? "s" : ""} to put right`, "",
      "Only what is under \"Put right\" gets in the way of play. The app copes with everything under \"Fine as it is\", so don't change the map for those.", ""];
    for (const { title, intro, findings } of this.sections) {
      lines.push(`## ${title}`, "");
      if (intro) lines.push(intro, "");
      for (const [level, heading] of [["fix", "Put right"], ["fine", "Fine as it is"]] as const) {
        const some = findings.filter((finding) => finding.level === level);
        if (some.length > 0) lines.push(`**${heading}**`, "", ...some.map(({ text }) => `- ${text}`), "");
      }
      if (findings.length === 0) lines.push("Nothing to report.", "");
    }
    return lines.join("\n");
  }
}
