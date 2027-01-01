import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomConverter } from "../import/RoomConverter.ts";
import { RoomPlacer } from "../import/RoomPlacer.ts";
import { RoomModel } from "../room/RoomModel.ts";
import { KeptSquares } from "../squares/KeptSquares.ts";
import { Routes, USUAL_RULES } from "../squares/SquareMap.ts";
import { SceneModel, type SceneInfo } from "../scene/SceneModel.ts";
import { RoomChecker } from "./RoomChecker.ts";
import { SceneChecker } from "./SceneChecker.ts";

type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
interface Part { name: string; boxes: Box[]; material?: string; swings?: boolean }

/** A design as 3D Builds would export it, made of boxes given in metres. */
class Design {
  readonly parts: Part[] = [];

  add(name: string, boxes: Box[], material = "Granite"): this {
    this.parts.push({ name, boxes, material });
    return this;
  }

  /** A floor of tiles, each a little short of 2 m, over a slab. */
  floor(x0: number, y0: number, x1: number, y1: number, z = 0): this {
    const tiles: Box[] = [];
    for (let x = x0; x < x1; x += 2) for (let y = y0; y < y1; y += 2) tiles.push([x + 0.03, y + 0.03, z - 0.04, x + 1.97, y + 1.97, z]);
    return this.add(`slab_${this.parts.length}`, [[x0, y0, z - 0.3, x1, y1, z - 0.04]]).add(`tiles_${this.parts.length}`, tiles);
  }

  door(name: string, box: Box): this {
    this.parts.push({ name, boxes: [box], material: "Oak", swings: true });
    return this;
  }

  export(): string {
    const base64 = (data: Float32Array | Uint32Array) => Buffer.from(data.buffer).toString("base64");
    const shapes = Object.fromEntries(this.parts.map(({ name, boxes }) => {
      const positions: number[] = [], normals: number[] = [], indices: number[] = [];
      for (const box of boxes) for (let axis = 0; axis < 3; axis++) for (const end of [0, 1]) {
        const [a, b] = [(axis + 1) % 3, (axis + 2) % 3], first = positions.length / 3;
        for (const [i, j] of end ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]) {
          const p = [0, 0, 0], n = [0, 0, 0];
          p[axis] = box[axis + 3 * end]; p[a] = box[a + 3 * i]; p[b] = box[b + 3 * j]; n[axis] = end ? 1 : -1;
          positions.push(...p.map((v) => v * 1000));
          normals.push(...n);
        }
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
      return [name, { positions: base64(new Float32Array(positions)), normals: base64(new Float32Array(normals)), indices: base64(new Uint32Array(indices)), faces: [{ first: 0, count: indices.length / 3 }] }];
    }));
    const doors = this.parts.filter(({ swings }) => swings);
    return JSON.stringify({
      format: "built 1", up: "z", shapes,
      bodies: this.parts.map(({ name, material }) => ({ id: `main.asm#${name}`, path: ["main", name], file: `${name}.part`, shape: name, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], color: "#808080", material })),
      joints: doors.map(({ name, boxes: [box] }) => ({ name, slides: false, limits: [0, 90], axis: [[box[0] * 1000, box[1] * 1000, box[2] * 1000], [0, 0, 1]] })),
      plan: { linkage: {
        joints: doors.map(({ name }, i) => ({ hinges: { start: i, end: i + 1 }, ends: [{ body: -1 }, { body: this.parts.findIndex((part) => part.name === name) }] })),
        hinges: doors.map(() => ({})),
      } },
    });
  }

  room(name = "room"): Promise<RoomModel> {
    const { info, glb } = RoomConverter.convert(this.export(), name);
    return RoomModel.parse(new GLTFLoader(), info, glb.slice().buffer);
  }

  async mustFix(): Promise<string[]> {
    return RoomChecker.check(await this.room()).filter(({ level }) => level === "fix").map(({ text }) => text);
  }
}

/** Walls round a room, with a doorway 2 m wide in the back one. */
const plain = () => new Design().floor(-6, -6, 6, 6)
  .add("walls", [[-6.3, -6.3, 0, -6, 6.3, 3], [6, -6.3, 0, 6.3, 6.3, 3], [-6, -6.3, 0, 6, -6, 3], [-6, 6, 0, 0, 6.3, 3], [2, 6, 0, 6, 6.3, 3]])
  .add("sill", [[0, 6, -0.3, 2, 6.3, 0]])
  .door("way_out", [0, 6.1, 0.01, 2, 6.2, 2.4]);

test("a plain room has nothing to put right", async () => {
  assert.deepEqual(await plain().mustFix(), []);
  const room = await plain().room();
  assert.ok(room.isGridMarked);
  assert.equal(room.squares.squares.length, 36);
});

test("lines painted on the floor can be walked over", async () => {
  const lines: Box[] = [-4, -2, 0, 2, 4].flatMap((v): Box[] => [[v - 0.02, -6, 0, v + 0.02, 6, 0.008], [-6, v - 0.02, 0, 6, v + 0.02, 0.008]]);
  const room = await new Design().add("ground", [[-6, -6, -0.5, 6, 6, 0]]).add("lines", lines).room();
  assert.deepEqual(RoomChecker.check(room).filter(({ level }) => level === "fix"), []);
  assert.equal(room.squares.squares.length, 36);
});

test("a chasm's bed is ground, not a mass under the floor", async () => {
  const chasm = new Design().floor(-10, -6, -2, 6).floor(2, -6, 10, 6).add("bridge", [[-2, 0, -0.3, 2, 2, 0]]).add("bed", [[-6, -6, -6, 6, 6, -4]]);
  assert.deepEqual(await chasm.mustFix(), []);
});

test("the old staff passages have their three faults, and no more", async () => {
  const text = gunzipSync(readFileSync(new URL("testdata/old-staff-passages.json.gz", import.meta.url))).toString("utf8");
  const { info, glb } = RoomConverter.convert(text, "staff-passages");
  const found = RoomChecker.check(await RoomModel.parse(new GLTFLoader(), info, glb.slice().buffer)).filter(({ level }) => level === "fix").map((f) => f.text);
  assert.equal(found.length, 3);
  for (const fault of [/off the room's grid by 0.8 m/, /don't connect/, /"block" is a solid mass/]) assert.ok(found.some((f) => fault.test(f)), String(fault));
});

test("open edges and low walls are not faults", async () => {
  const room = await new Design().floor(-6, -6, 6, 6).add("low_wall", [[-6, 6, 0, 6, 6.3, 1]]).room();
  assert.deepEqual(RoomChecker.check(room).filter(({ level }) => level === "fix"), []);
  assert.doesNotMatch(RoomChecker.check(room).map(({ text }) => text).join(), /wall|edge/);
});

test("each real fault is found, and nothing else is made of it", async (t) => {
  const cases: [string, Design, RegExp][] = [
    ["a second grid", new Design().floor(-6, -6, 6, 6).add("strip", [[6, -6, -0.3, 6.8, 6, 0]]).floor(6.8, -6, 14.8, 6), /off the room's grid by 0.8 m in x/],
    ["parts that don't meet", new Design().floor(-10, 0, -2, 6).floor(2, 0, 10, 6), /don't connect/],
    ["a mass under the floor", plain().add("rock_below", [[-6, -6, -4, 6, 6, -0.5]]), /"rock_below" is a solid mass 3.5 m deep/],
    ["a blocked door", plain().add("crate", [[-0.5, 4.5, 0, 2.5, 6, 2.5]]), /"way_out".*is blocked/],
    ["a door in mid air", plain().door("high_door", [-6.2, 0, 4, -6.1, 2, 6]), /"high_door".*no floor/],
    ["floor at the wrong height", new Design().floor(-6, -6, 6, 6, 4.9), /No floor is at height 0/],
    ["wrong units", new Design().add("floor", [[-0.006, -0.006, 0, 0.006, 0.006, 0.001]]), /full size/],
  ];
  for (const [what, design, expected] of cases) await t.test(what, async () => {
    const found = await design.mustFix();
    assert.equal(found.length, 1, JSON.stringify(found));
    assert.match(found[0], expected);
  });
});

test("what only the maker can judge is asked about", async () => {
  const asked = async (design: Design, tokens: { name: string; at: [number, number, number] }[] = []) =>
    RoomChecker.check(await design.room(), tokens).filter(({ level }) => level === "ask").map(({ text }) => text);
  assert.deepEqual(await asked(plain(), [{ name: "Guard", at: [-3, 1, 0] }]), []);
  // A cave whose floor is a high step below the rest, with rock round it. Its walls' tops aren't asked about.
  const sunken = new Design().floor(-6, -6, 6, 6).floor(6, -2, 12, 4, -0.6)
    .add("rock", [[6, 4, -1, 14, 6, 4], [6, -4, -1, 14, -2, 4], [12, -2, -1, 14, 4, 4]]);
  const [cave, ...more] = await asked(sunken);
  assert.match(cave, /^9 squares \(x 7 to 11.*by a climb of 0.6 m, from the square at \(5, /);
  assert.deepEqual(more, []);
  // A square full of furniture, with floor showing between the pieces.
  const shelves: Box[] = [[-2, -2, 0, -1.6, 0, 2.5], [-1.25, -2, 0, -0.75, 0, 2.5], [-0.4, -2, 0, 0, 0, 2.5]];
  const booth = plain().add("shelves", shelves);
  assert.match((await asked(booth)).join(), /1 square has floor but nowhere to stand.*\(-1, -1, 0\)/);
  for (const at of [[50, 0, 0], [-1, 1, -3]] as [number, number, number][]) {
    assert.match((await asked(plain(), [{ name: "Guard", at }])).join(), /map token "Guard".*isn't on ground/);
  }
});

test("nobody goes on top of walls, however they could be climbed", async () => {
  // Rock 3 m high with a foothold beside it, a crate, and a gallery with a broken stair.
  const room = await new Design().floor(-6, -6, 6, 6)
    .add("rock", [[-6, 2, 0, 0, 6, 3], [0, 4, 0, 2, 6, 1.5]])
    .add("crate", [[-4, -4, 0, -2, -2, 1.2]])
    .add("gallery", [[2, -6, 2.7, 6, -4, 3]]).add("steps", [[4, -4, 0, 6, -2, 1.5]]).room();
  const heights = (squares: readonly { spot: Vector3 }[]) => [...new Set(squares.map(({ spot }) => +spot.z.toFixed(1)))].sort();
  assert.deepEqual(heights(room.squares.squares), [0, 1.2, 1.5, 3]);
  assert.ok(room.squares.squares.filter(({ spot }) => spot.z > 2).every(({ spot }) => spot.y < 0), "only the gallery");
  assert.equal(room.squares.leftOut.filter(({ spot }) => spot.y > 0).length, 6);
});

/** The ways up by something easy to climb, as the squares at each end and the metres between. */
const climbs = ({ squares: { squares } }: RoomModel) => squares.flatMap((from) => [...from.links].filter(([to, { easyClimb }]) => easyClimb && to.spot.z > from.spot.z)
  .map(([to, { easyClimb }]) => ({ from, to, metres: easyClimb! })));
/** An upright ladder against the edge of whatever is beyond y. */
const ladder = (x: number, y: number, height: number, z = 0): Box[] => [
  [x - 0.35, y - 0.15, z, x - 0.3, y - 0.05, z + height], [x + 0.3, y - 0.15, z, x + 0.35, y - 0.05, z + height],
  ...Array.from({ length: Math.floor(height / 0.3) }, (_, i): Box => [x - 0.3, y - 0.12, z + 0.28 + i * 0.3, x + 0.3, y - 0.08, z + 0.32 + i * 0.3])];

test("a ladder leads up to a loft if it is called climbable, and is asked about if it isn't", async () => {
  const loft = (name: string) => new Design().floor(-6, -6, 6, 6).add("loft", [[-6, 2, 2.7, 6, 6, 3]]).add(name, ladder(1, 2, 3.5)).room();
  const plainOne = await loft("ladder"), marked = await loft("ladder_climbable"), not = await loft("unclimbable_ladder");
  for (const room of [plainOne, not]) assert.ok(room.squares.squares.every(({ spot }) => spot.z < 1));
  assert.ok(RoomChecker.check(plainOne).some(({ level, text }) => level === "ask" && /called ladder,.*put "climbable"/.test(text)));
  const ways = climbs(marked);
  assert.ok(ways.some(({ from, to }) => from.centre.x === 1 && from.centre.y === 1 && to.centre.x === 1 && to.centre.y === 3));
  assert.ok(ways.every(({ from, to, metres }) => from.centre.x === 1 && to.centre.x === 1 && metres === 3));
  assert.equal(marked.squares.squares.filter(({ spot }) => spot.z > 2).length, 12, "the whole loft is in play");
  const found = RoomChecker.check(marked);
  assert.ok(found.every(({ level }) => level === "fine"), found.map(({ text }) => text).join("\n"));
  assert.ok(found.some(({ text }) => /Easy to climb: "ladder_climbable", up to 1 square/.test(text)));

  // It is no challenge, and how much movement it uses can be set. 3 m is a square and a half.
  const { from, to } = ways.find(({ from }) => from.centre.y === 1)!;
  for (const [easyClimbCost, used] of [[1, 2], [2, 3], [4, 6]]) {
    const routes = new Routes(from, { ...USUAL_RULES, easyClimbCost }, true);
    assert.deepEqual([routes.distanceTo(to), routes.costTo(to), routes.climbedTo(to), routes.challengesTo(to)], [2, used, 3, []]);
  }
  // It comes back the same from being written down.
  const again = KeptSquares.read(JSON.parse(JSON.stringify(KeptSquares.write(marked.squares))));
  assert.deepEqual(climbs({ squares: again } as RoomModel).map(({ metres }) => metres), ways.map(({ metres }) => metres));
});

test("anything can be easy to climb: vines along a cliff, rigging, a bookcase, and rungs on a wall", async () => {
  // A cliff would be taken for a wall, if nobody could climb it. Vines are pushed through, but not these.
  const cliff = await new Design().floor(-10, -6, 10, 2).add("cliff", [[-10, 2, 0, 10, 6, 6]]).add("vines_climbable", [[-5.5, 1.9, 0.3, 3.5, 1.95, 5.8]], "Foliage").room();
  const up = climbs(cliff);
  assert.deepEqual([...new Set(up.map(({ from }) => from.centre.x))].sort((a, b) => a - b), [-5, -3, -1, 1, 3], "wherever they grow, and nowhere else");
  assert.ok(up.every(({ from, to, metres }) => from.centre.x === to.centre.x && metres === 6));
  // Rigging that leans in to a crow's nest, 6 m up and 4 m across.
  const net: Box[] = Array.from({ length: 25 }, (_, i): Box => [-1, -4 + i * 0.16, i * 0.25, 1, -3.9 + i * 0.16, i * 0.25 + 0.05]);
  const ship = await new Design().floor(-6, -6, 6, 6).add("nest", [[-2, 0, 5.8, 2, 2, 6]]).add("rigging_climbable", net).room();
  assert.ok(climbs(ship).length > 0 && climbs(ship).every(({ from, to, metres }) => from.spot.z < 1 && to.spot.z > 5 && metres > 6 && metres < 9));
  // A bookcase too high to climb otherwise, from whichever side.
  const study = (name: string) => new Design().floor(-6, -6, 6, 6).add(name, [[-2, 0, 0, 2, 2, 2.4]]).room();
  assert.deepEqual(climbs(await study("bookcase")), []);
  assert.ok(new Set(climbs(await study("bookcase_climbable")).map(({ from }) => from)).size >= 6);
  // Rungs alone. Somebody behind the wall can't use them.
  const rungs = Array.from({ length: 10 }, (_, i): Box => [0.7, -0.1, 0.3 + i * 0.3, 1.3, 0, 0.35 + i * 0.3]);
  const wall = await new Design().floor(-6, -6, 6, 6).add("wall_cutaway", [[-6, 0, 0, 0.5, 0.3, 4], [0.5, 0, 0, 1.5, 0.3, 2.9], [1.5, 0, 0, 6, 0.3, 4]]).add("walk", [[0, 0, 2.9, 2, 2, 3]]).add("rungs_climbable", rungs).room();
  assert.ok(climbs(wall).length > 0 && climbs(wall).every(({ from }) => from.spot.y < 0));
});

test("walls named as cut away are never stood on, and then nothing is guessed", async () => {
  const cliffs = (name: string) => new Design().floor(-6, -6, 6, 6)
    .add("cliff", [[-6, 2, 0, 0, 6, 3], [0, 4, 0, 2, 6, 1.5]]).add(name, [[2, -6, 0, 6, -2, 1]]).room();
  const tops = async (name: string) => new Set((await cliffs(name)).squares.squares.map(({ spot }) => +spot.z.toFixed(1)));
  assert.deepEqual(await tops("low_rock"), new Set([0, 1, 1.5])); // the cliff is taken for a wall
  assert.deepEqual(await tops("rock_cutaway"), new Set([0, 1.5, 3]));
});

test("a file that isn't an export is refused in plain words", () => {
  assert.throws(() => RoomConverter.convert("hello", "x"), /isn't JSON/);
  assert.throws(() => RoomConverter.convert('{"format":"step"}', "x"), /isn't a "built 1" export/);
});

/** Two rooms, joined as given, and what is wrong with the way they meet. */
const meet = async (joins: SceneInfo["joins"], designs: Record<string, Design>, placements: Record<string, [number, number, number]> = {}) => {
  const info: SceneInfo = { scene: "Test", joins, rooms: Object.fromEntries(Object.keys(designs).map((name) => [name, { title: name, placement: placements[name] ?? null }])) };
  const files = new Map(Object.entries(designs).map(([name, design]) => [name, RoomConverter.convert(design.export(), name)]));
  const alone = new Map<string, RoomModel>();
  for (const [name, { info: details, glb }] of files) alone.set(name, await RoomModel.parse(new GLTFLoader(), details, glb.slice().buffer, new Vector3()));
  const placer = new RoomPlacer(info, alone);
  for (const [name, where] of placer.placed) info.rooms[name].placement = where.toArray();
  const text = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).buffer as ArrayBuffer;
  const scene = await SceneModel.load(new GLTFLoader(), async (path) => {
    if (path === "scene.json") return text(info);
    const file = files.get(path.split(/[/.]/)[1])!;
    return path.endsWith(".glb") ? file.glb.slice().buffer : text(file.info);
  });
  const findings = SceneChecker.check(scene, info);
  return { scene, info, findings, unplaced: placer.unplaced, faults: findings.filter(({ level }) => level === "fix").map(({ text: t }) => t) };
};
/** A room whose way in is at the front, meeting the way out of the plain one. */
const next = () => new Design().floor(-4, 0, 4, 8).add("front", [[-4, -0.3, 0, 0, 0, 3], [2, -0.3, 0, 4, 0, 3]]).add("sill", [[0, -0.3, -0.3, 2, 0, 0]]);

test("a room is placed by the door it shares, from one side or both", async () => {
  const both = await meet([{ from: ["one", "way_out"], to: ["two", "way_in"] }], { one: plain(), two: next().door("way_in", [0, -0.2, 0.01, 2, -0.1, 2.4]) });
  assert.deepEqual(both.faults, []);
  assert.deepEqual(both.info.rooms.two.placement, [0, 6.6, 0]); // the outsides of two walls, each 0.3 m thick, touch
  // The other room has only an opening there.
  const opening = await meet([{ from: ["one", "way_out"], to: ["two", [1, -0.15, 0]] }], { one: plain(), two: next() });
  assert.deepEqual(opening.faults, []);
  assert.deepEqual(opening.info.rooms.two.placement, both.info.rooms.two.placement);
});

test("a gap is filled when the join says so", async () => {
  const { faults, info } = await meet([{ from: ["one", "way_out"], to: ["two", [1, -0.15, 0]], gapSquares: 2 }], { one: plain(), two: next() });
  assert.deepEqual(faults, []);
  assert.ok(Math.abs(info.rooms.two.placement![1] - 10.6) < 0.01);
});

test("rooms that can't be reached say why", async () => {
  const join: SceneInfo["joins"] = [{ from: ["one", "way_out"], to: ["two", [1, -0.15, 0]] }];
  const faults = async (where: [number, number, number]) => (await meet(join, { one: plain(), two: next() }, { one: [0, 0, 0], two: where })).faults.join(" ");
  assert.match(await faults([0, 10.3, 0]), /gap of 4.0 m.*"gapSquares": 2/);
  assert.match(await faults([0, 6.3, 3]), /3.0 m higher/);
  assert.match(await faults([7, 6.3, 0]), /7.0 m out of line/);
  assert.match(await faults([0, 0, 0]), /fill the same space/);
});

test("a room can go under another, with tall things in it", async () => {
  // The stair is in the lower room, and ends on a landing behind the door above.
  const steps: Box[] = Array.from({ length: 15 }, (_, i): Box => [0, 1 + i / 3, 0, 2, 6, (i + 1) * 0.2]);
  const cellar = new Design().floor(-6, -6, 6, 6).add("stair_steps", steps).add("landing", [[0, 6, 0, 2, 8, 3]]).add("barrels", [[-6, -6, 0, -2, -4, 1.6]]);
  const { faults, info } = await meet([{ from: ["one", "way_out"], to: ["two", [1, 6, 3]] }], { one: plain(), two: cellar });
  assert.deepEqual(info.rooms.two.placement, [0, 0, -3]);
  assert.deepEqual(faults, []);
});

test("a ladder in one room can lead up into the room above", async () => {
  const cellar = new Design().floor(-6, -6, 6, 6).add("ladder_climbable", ladder(1, 2, 3.4));
  const above = new Design().floor(-6, 2, 6, 6);
  const { scene, info, findings } = await meet([{ from: ["one", [1, 2, 0]], to: ["two", [1, 2, -3]] }], { one: cellar, two: above });
  assert.deepEqual(info.rooms.two.placement, [0, 0, 3]);
  assert.deepEqual(findings.map(({ level, text }) => [level, text]), [["fine", 'Easy to climb, from one room to another: "ladder_climbable" in one.']]);
  const ways = scene.squares.squares.flatMap((from) => [...from.links].filter(([to, { easyClimb }]) => easyClimb && to.spot.z > from.spot.z + 2).map(([to]) => [from.rooms, to.rooms]));
  assert.ok(ways.length > 0);
  for (const way of ways) assert.deepEqual(way, [["one"], ["two"]]);
});

test("a room no join can place is named", async () => {
  assert.deepEqual((await meet([], { one: plain(), two: next() })).unplaced, ["two"]);
});
