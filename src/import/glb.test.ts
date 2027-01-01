import assert from "node:assert/strict";
import { test } from "node:test";
import { strToU8, zipSync } from "three/addons/libs/fflate.module.js";
import { BoxGeometry } from "three";
import { Game } from "../game/Game.ts";
import { MapReport } from "../check/MapReport.ts";
import { MapFiles } from "./MapFiles.ts";

/** A GLB as other tools write it: Y up, in metres, objects inside others. Boxes only. */
class Glb {
  private readonly nodes: Record<string, unknown>[] = [{ name: "Scene root", children: [] as number[] }];
  private readonly meshes: unknown[] = [];
  private readonly accessors: unknown[] = [];
  private readonly views: unknown[] = [];
  private readonly bytes: number[] = [];

  /** size and middle: in glTF's axes, so Y is up. origin: where the object's own origin is. */
  box(name: string, size: [number, number, number], middle: [number, number, number], origin: [number, number, number] = [0, 0, 0], material = 0): this {
    const box = new BoxGeometry(...size).translate(...middle.map((v, i) => v - origin[i]) as [number, number, number]);
    const add = (data: Float32Array | Uint16Array, type: string, extra: object = {}) => {
      while (this.bytes.length % 4) this.bytes.push(0);
      this.views.push({ buffer: 0, byteOffset: this.bytes.length, byteLength: data.byteLength });
      this.bytes.push(...new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      this.accessors.push({ bufferView: this.views.length - 1, componentType: data instanceof Uint16Array ? 5123 : 5126, count: data.length / (type === "SCALAR" ? 1 : 3), type, ...extra });
      return this.accessors.length - 1;
    };
    box.computeBoundingBox();
    const position = add(new Float32Array(box.getAttribute("position").array), "VEC3", { min: box.boundingBox!.min.toArray(), max: box.boundingBox!.max.toArray() });
    const normal = add(new Float32Array(box.getAttribute("normal").array), "VEC3");
    this.meshes.push({ primitives: [{ attributes: { POSITION: position, NORMAL: normal }, indices: add(new Uint16Array(box.getIndex()!.array), "SCALAR"), material }] });
    (this.nodes[0].children as number[]).push(this.nodes.length);
    this.nodes.push({ name, mesh: this.meshes.length - 1, translation: origin });
    return this;
  }

  /** Puts the last few boxes in a group. */
  group(name: string, count: number): this {
    const all = this.nodes[0].children as number[], inside = all.splice(-count);
    all.push(this.nodes.length);
    this.nodes.push({ name, children: inside });
    return this;
  }

  get file(): Uint8Array {
    while (this.bytes.length % 4) this.bytes.push(0);
    const json = strToU8(JSON.stringify({
      asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: this.nodes, meshes: this.meshes, accessors: this.accessors, bufferViews: this.views,
      buffers: [{ byteLength: this.bytes.length }], materials: [{ name: "Stone", pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }, { name: "Palm_leaves" }],
      textures: [{ source: 0 }], images: [{ uri: "data:image/png;base64,AAAA" }],
    }));
    const padded = new Uint8Array(Math.ceil(json.length / 4) * 4).fill(32);
    padded.set(json);
    const out = Buffer.alloc(28 + padded.length + this.bytes.length);
    [0x46546c67, 2, out.length, padded.length, 0x4e4f534a].forEach((v, i) => out.writeUInt32LE(v, 4 * i));
    out.set(padded, 20);
    out.writeUInt32LE(this.bytes.length, 20 + padded.length);
    out.writeUInt32LE(0x004e4942, 24 + padded.length);
    out.set(this.bytes, 28 + padded.length);
    return new Uint8Array(out);
  }
}

/** 8 m square, with a doorway 2 m wide at the back or the front. North is -Z. */
const room = (side: "back" | "front") => {
  const z = side === "back" ? -4.1 : 4.1;
  return new Glb().box("floor", [8, 0.2, 8], [0, -0.1, 0]).box("sill", [2, 0.2, 0.2], [0, -0.1, z])
    .box("wall 1", [3, 3, 0.2], [-2.5, 1.5, z]).box("wall.2", [3, 3, 0.2], [2.5, 1.5, z])
    .box("palm", [1, 2, 1], [-2, 1, 0], [0, 0, 0], 1);
};

test("an ordinary GLB becomes a room, with its doors", async () => {
  const hall = room("back").box("door_left_swing", [1, 2.4, 0.1], [-0.5, 1.2, -4.1]).box("door_right_swing", [1, 2.4, 0.1], [0.5, 1.2, -4.1], [1, 0, -4.1]).box("hatch_slide", [1, 1, 0.1], [2, 1, 4]);
  const map = MapFiles.fromFile("great-hall.glb", hall.file);
  assert.equal(map.info.scene, "Great hall");
  const { info } = map.rooms.get("great-hall")!;
  assert.deepEqual(info.bounds, { min: [-4, -4.05, -0.2], max: [4, 4.2, 3] }); // Z up, and Y away from the front
  const [left, right, hatch] = info.doors;
  assert.deepEqual([left.kind, left.origin.map((v) => +v.toFixed(2)), left.limits], ["swing", [-1, 4.1, 0], [-90, 0]]); // hinged at the far side from its other leaf, and swinging into the hall
  assert.deepEqual([right.follows, right.ratio, right.origin.map((v) => +v.toFixed(2))], ["door_left_swing", -1, [1, 4.1, 0]]); // where its own origin is
  assert.deepEqual([hatch.kind, hatch.axis, hatch.limits], ["slide", [1, 0, 0], [0, 1]]);
  const [model] = (await map.models()).values();
  assert.equal(model.squares.squares.length, 16);
  assert.ok(model.parts.some(({ name }) => name === "wall 1") && model.parts.some(({ name }) => name === "wall.2"));
  model.swingDoor("door_left_swing", 1);
});

test("a group called climbable makes each part of it climbable", async () => {
  const loft = new Glb().box("floor", [8, 0.2, 8], [0, -0.1, 0]).box("loft", [8, 0.2, 4], [0, 2.9, -2]);
  for (const x of [0.7, 1.3]) loft.box("pole", [0.06, 3.6, 0.06], [x, 1.8, 0.1]);
  const room = [...(await MapFiles.fromFile("loft.glb", loft.group("ladder_climbable", 2).file).models()).values()][0];
  assert.deepEqual(room.parts.map(({ name }) => name), ["floor", "loft", "ladder_climbable_pole", "ladder_climbable_pole_2"]);
  assert.ok(room.squares.squares.some(({ spot }) => spot.z > 2.9), "the loft can be reached");
});

test("a zip of GLBs is placed, checked and packed for the app", async () => {
  const scene = { scene: "Two halls", rooms: { south: {}, north: { title: "North hall" } }, joins: [{ from: ["south", "door_swing"], to: ["north", [0, -4, 0]] }] };
  const zip = zipSync({
    "two halls/scene.json": strToU8(JSON.stringify(scene)), "two halls/notes.txt": strToU8("hello"), "__MACOSX/two halls/._scene.json": strToU8("junk"),
    "two halls/south.glb": room("back").box("door_swing", [2, 2.4, 0.1], [0, 1.2, -4.1]).file, "two halls/north.glb": room("front").file,
  });
  const map = MapFiles.fromFile("Two halls.zip", zip);
  const report = await MapReport.of(map);
  assert.equal(report.toFix, 0, report.toString());
  assert.ok(report.isJoinedUp);
  assert.deepEqual(map.info.rooms.north.placement, [0, 8.4, 0]);
  const again = MapFiles.fromFile("kept.zip", MapFiles.zip(map.converted()));
  assert.deepEqual([again.info.scene, [...again.rooms.keys()]], ["Two halls", ["south", "north"]]);
  assert.deepEqual(again.rooms.get("south")!.info, map.rooms.get("south")!.info);
});

/** Two halls with a doorway between them, and the door made in one or both. */
const halls = async (isDoubled = false) => {
  const north = room("front");
  if (isDoubled) north.box("other_door_swing", [2, 2.4, 0.1], [0, 1.2, 4.1]);
  const scene = { scene: "Halls", rooms: { south: {}, north: {} }, joins: [{ from: ["south", "door_swing"], to: ["north", [0, -4, 0]] }] };
  const map = new MapFiles(new Map([["scene.json", strToU8(JSON.stringify(scene))], ["south.glb", room("back").box("door_swing", [2, 2.4, 0.1], [0, 1.2, -4.1]).file], ["north.glb", north.file]]), "Halls");
  map.place(await map.models());
  const place = await map.scene();
  const game = new Game(place.squares, place.doors.map(({ door }) => door));
  const near = place.squares.squares.find(({ rooms, centre }) => rooms[0] === "south" && centre.y === 3 && centre.x === 1)!;
  const far = [...near.links.keys()].find(({ rooms }) => rooms[0] === "north")!;
  const token = game.add({ name: "Test", color: "#fff", isPlayer: true, move: 6, run: 12 }, near);
  return { place, game, near, far, token, doors: game.doors };
};

test("a shut door is in the way until it is opened", async () => {
  const { game, near, far, token, doors: [door, ...others] } = await halls();
  assert.deepEqual([door.id, door.title, door.rooms, others.length], ["south/door_swing", "Door", ["south", "north"], 0]);
  assert.equal(game.optionsFor(token).rangeOf(far), "beyond");
  assert.ok(game.optionsFor(token).isBehindDoor(far));
  game.toggleDoor(door);
  assert.equal(game.optionsFor(token).rangeOf(far), "move");
  assert.ok(!game.optionsFor(token).isBehindDoor(far));
  assert.equal(game.lastDone, "door");
  game.undo();
  assert.ok(!game.isOpen(door));
  // Nothing is refused: it can be put there all the same, and the way it went is counted.
  game.move(token, far);
  assert.deepEqual([token.square, token.lastMove], [far, { squares: 1, used: 1 }]);
  game.undo();
  assert.deepEqual([token.square, token.lastMove], [near, undefined]);
});

test("a door made in both rooms is one door", async () => {
  const { place, game, far, token, doors } = await halls(true);
  assert.deepEqual(doors.map(({ id }) => id), ["south/door_swing"]);
  assert.equal(place.doors[0].models.length, 2);
  game.toggleDoor(doors[0]);
  assert.equal(game.optionsFor(token).rangeOf(far), "move");
});

test("open doors are kept with the game, and the players hear only of those they can see", async () => {
  const { place, game, token, far, doors: [door] } = await halls();
  game.toggleDoor(door);
  game.move(token, far);
  const twin = new Game(place.squares, place.doors.map((model) => model.door));
  twin.match(JSON.parse(JSON.stringify(game.copy())));
  assert.ok(twin.isOpen(door));
  assert.deepEqual(twin.tokens[0].lastMove, { squares: 1, used: 1 });
  assert.deepEqual(game.copyForPlayers().openDoors, []);
  assert.ok(!game.isRoomShown("north"), "opening a door shows nothing by itself");
  game.setRoomViews(["south"], { players: "everyone" });
  assert.deepEqual(game.copyForPlayers().openDoors, [door.id]);
  assert.ok(!JSON.stringify(game.copyForPlayers()).includes("lastMove"));
  const { openDoors: _, ...older } = game.copy();
  twin.match(older);
  assert.ok(!twin.isOpen(door), "a game from before there were doors has them all shut");
});

test("a wall that is only a sheet is asked about", async () => {
  const sheet = room("back").box("screen", [2, 2.5, 0], [0, 1.25, 0]);
  const report = await MapReport.of(MapFiles.fromFile("hall.glb", sheet.file));
  assert.match(report.toString(), /This part isn't a closed solid: screen\./);
});

test("what can't be read is turned away in plain words", () => {
  const drop = (name: string, data: Uint8Array) => () => MapFiles.fromFile(name, data);
  assert.throws(drop("castle.obj", strToU8("v 0 0 0")), /castle.obj.*single .glb/);
  assert.throws(drop("castle.glb", strToU8("not a model at all, sorry")), /isn't a GLB file/);
  assert.throws(drop("empty.zip", zipSync({ "read me.txt": strToU8("hi") })), /no rooms in it/);
  assert.throws(drop("bad.zip", zipSync({ "scene.json": strToU8("{oops"), "a.glb": room("back").file })), /scene.json can't be read as JSON/);
});
