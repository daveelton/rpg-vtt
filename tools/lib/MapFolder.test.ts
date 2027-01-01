import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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

  const name = map.folderName;
  assert.equal(name, "the-falls-again");
  mkdirSync(mine);
  await MyMaps.keep(name, map.converted(), mine);
  assert.deepEqual(MyMaps.list(mine).map(({ title, folder }) => [title, folder]), [["The Falls, again", "my-maps/the-falls-again"]]);
  const again = MapFolder.read([join(mine, name)]);
  assert.deepEqual(again.info.rooms.backstage.placement, [0, 17, 0]); // as they were put by hand
  assert.equal(again.markers?.["main-hall"][0].name, "Guard");
  assert.deepEqual([...again.rooms.keys()], ["main-hall", "backstage"]);
});

test("a map that isn't there is said to be missing", () => {
  assert.throws(() => MapFolder.read(["no/such/room.json"]), /no\/such\/room.json/);
  assert.deepEqual(MyMaps.list("no/such/folder"), []);
});

test("a map that is replaced or removed is kept to one side, and nothing else can be written", async (t) => {
  const mine = mkdtempSync(join(tmpdir(), "rpg-vtt-"));
  t.after(() => rmSync(mine, { recursive: true }));
  const scene = (title: string) => new Map([["scene.json", new TextEncoder().encode(JSON.stringify({ scene: title }))]]);
  await MyMaps.keep("cave", scene("First"), mine);
  await MyMaps.keep("cave", scene("Second"), mine);
  assert.deepEqual(MyMaps.list(mine).map(({ title }) => title), ["Second"]);
  assert.match(readFileSync(join(mine, ".removed/cave/scene.json"), "utf8"), /First/);
  await MyMaps.remove("cave", mine);
  assert.deepEqual(MyMaps.list(mine), []);
  for (const path of ["../evil.json", "rooms/../../evil.glb", "rooms/run.sh"]) {
    await assert.rejects(MyMaps.keep("cave", new Map([...scene("x"), [path, new Uint8Array()]]), mine), /isn't part of a map/);
  }
  await assert.rejects(MyMaps.keep("../cave", scene("x"), mine), /isn't a name/);
});

test("a map in use is replaced once it is let go, and stays as it was if it never is", { skip: process.platform === "win32" || process.getuid?.() === 0 }, async (t) => {
  const mine = mkdtempSync(join(tmpdir(), "rpg-vtt-")), removed = join(mine, ".removed");
  t.after(() => { chmodSync(removed, 0o755); rmSync(mine, { recursive: true }); });
  const scene = (title: string) => new Map([["scene.json", new TextEncoder().encode(JSON.stringify({ scene: title }))]]);
  const titles = () => MyMaps.list(mine).map(({ title }) => title);
  await MyMaps.keep("cave", scene("First"), mine);
  mkdirSync(removed);
  chmodSync(removed, 0o555); // so that nothing can be moved there, as when Windows has a folder in use
  await assert.rejects(MyMaps.keep("cave", scene("Second"), mine), /something is using the folder/);
  assert.deepEqual(titles(), ["First"]);
  assert.ok(!existsSync(join(mine, ".new-cave")));
  setTimeout(() => chmodSync(removed, 0o755), 300);
  await MyMaps.keep("cave", scene("Second"), mine);
  assert.deepEqual(titles(), ["Second"]);
});

test("the server doesn't watch the user's own maps, which would stop Windows moving them", () => {
  for (const path of ["", "/cave", "/cave/rooms", "/.removed/cave"]) assert.ok(MyMaps.holds(MyMaps.FOLDER + path), path);
  for (const path of ["", "/src", "/scenes/botched-foyer", "/my-maps-of-old"]) assert.ok(!MyMaps.holds(join(MyMaps.FOLDER, "..") + path), path);
});

test("every map that comes with the app can be opened, and gives way to one of the user's own of the same name", async (t) => {
  const mine = mkdtempSync(join(tmpdir(), "rpg-vtt-"));
  t.after(() => rmSync(mine, { recursive: true }));
  const bundled = MyMaps.offered(mine);
  assert.equal(bundled[0].title, "The treetop village"); // the first is what opens on the first visit
  for (const { title, folder } of bundled) {
    const { scene, rooms } = JSON.parse(readFileSync(join(import.meta.dirname, "../../scenes", folder, "scene.json"), "utf8"));
    assert.equal(scene, title);
    for (const [name, { placement }] of Object.entries<{ placement: unknown }>(rooms)) {
      assert.ok(placement, `${title}: ${name} has no place`);
      for (const kind of ["glb", "json"]) assert.ok(existsSync(join(import.meta.dirname, "../../scenes", folder, `rooms/${name}.${kind}`)), `${title}: ${name}.${kind}`);
    }
  }
  await MyMaps.keep("hotel-corvane", new Map([["scene.json", new TextEncoder().encode(JSON.stringify({ scene: "Hotel Corvane" }))]]), mine);
  const offered = MyMaps.offered(mine);
  assert.deepEqual(offered.filter(({ title }) => title === "Hotel Corvane").map(({ folder }) => folder), ["my-maps/hotel-corvane"]);
  assert.equal(offered.length, bundled.length);
});

test("squares are kept beside a map's rooms, and nothing else can be written there", (t) => {
  const mine = mkdtempSync(join(tmpdir(), "rpg-vtt-"));
  t.after(() => rmSync(mine, { recursive: true }));
  const text = (words: string) => new TextEncoder().encode(words);
  for (const words of ["first", "second"]) MyMaps.keepSquares(mine, new Map([["squares/rooms/great hall.json", text(words)], ["squares/joins/0.json", text(words)]]));
  assert.equal(readFileSync(join(mine, "squares/rooms/great hall.json"), "utf8"), "second");
  assert.deepEqual(readdirSync(join(mine, "squares/joins")), ["0.json"], "nothing half written is left behind");
  for (const path of ["scene.json", "rooms/hall.glb", "squares/../scene.json", "squares/rooms/../../evil.json", "squares/evil.json"]) {
    assert.throws(() => MyMaps.keepSquares(mine, new Map([[path, text("x")]])), /isn't a file of squares/, path);
  }
});
