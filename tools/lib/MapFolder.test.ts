import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MapFolder } from "./MapFolder.ts";
import { MapReport } from "../../src/check/MapReport.ts";
import { MyMaps } from "./MyMaps.ts";

const BUILT = join(import.meta.dirname, "../../scenes/callindra-falls/built");

test("exported rooms are placed by a door they share, saved, and found again", async (t) => {
  const work = mkdtempSync(join(tmpdir(), "rpg-vtt-"));
  t.after(() => rmSync(work, { recursive: true }));
  const [handed, mine] = [join(work, "falls"), join(work, "mine")];
  mkdirSync(handed);
  for (const name of ["main-hall", "backstage"]) cpSync(join(BUILT, `${name}.json.gz`), join(handed, `${name}.json.gz`));

  // Nothing says how they meet, so that is what the report asks for.
  assert.match((await MapReport.of(MapFolder.read([handed]))).toString(), /Nothing says where .*Add a join/);

  const { joins } = JSON.parse(readFileSync(join(BUILT, "../scene.json"), "utf8"));
  const shared = joins.filter((join: { from: string[]; to: string[] }) => [join.from[0], join.to[0]].sort().join() === "backstage,main-hall");
  writeFileSync(join(handed, "scene.json"), JSON.stringify({ scene: "The Falls, again", rooms: { "main-hall": { title: "Hall" }, "backstage": { title: "Backstage" } }, joins: shared }));
  writeFileSync(join(handed, "markers.json"), JSON.stringify({ "main-hall": [{ name: "Guard", at: [0, 0, 0] }] }));
  const map = MapFolder.read([handed]);
  const report = await MapReport.of(map);
  assert.equal(report.toFix, 0, report.toString());
  assert.ok(report.isJoinedUp);

  const name = MyMaps.nameFor(map.info.scene);
  assert.equal(name, "the-falls-again");
  MapFolder.write(join(mine, name), map.converted());
  assert.deepEqual(MyMaps.list(mine), [{ title: "The Falls, again", folder: "my-maps/the-falls-again" }]);
  const again = MapFolder.read([join(mine, name)]);
  assert.deepEqual(again.info.rooms.backstage.placement, [0, 17, 0]); // as they were put by hand
  assert.equal(again.markers?.["main-hall"][0].name, "Guard");
  assert.deepEqual([...again.rooms.keys()], ["main-hall", "backstage"]);
});

test("a map that isn't there is said to be missing", () => {
  assert.throws(() => MapFolder.read(["no/such/room.json"]), /no\/such\/room.json/);
  assert.deepEqual(MyMaps.list("no/such/folder"), []);
});
