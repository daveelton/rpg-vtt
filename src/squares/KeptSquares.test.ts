import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SceneModel } from "../scene/SceneModel.ts";
import { KeptSquares } from "./KeptSquares.ts";

type Files = ReadonlyMap<string, Uint8Array>;
/** change: a chance to alter scene.json. */
const load = (kept: Files = new Map(), rooms?: string[], change = (text: string) => text) => SceneModel.load(new GLTFLoader(), async (path) => {
  let bytes: Uint8Array = await readFile(`scenes/callindra-falls/${path}`);
  if (path === "scene.json") bytes = new TextEncoder().encode(change(new TextDecoder().decode(bytes)));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}, rooms, undefined, async (path) => kept.has(path) ? JSON.parse(new TextDecoder().decode(kept.get(path))) : undefined);

/** Everything about the squares that play depends on, with links in their order. */
const describe = ({ squares, joins }: SceneModel) => {
  const all = [...squares.squares, ...squares.leftOut], number = new Map(all.map((square, i) => [square, i]));
  return {
    inUse: squares.squares.length,
    links: joins.map(({ links }) => links),
    all: all.map(({ place, spot, shape, rooms, isRough, links }) => ({
      place, spot: spot.toArray(), shape, rooms, isRough,
      links: [...links].map(([to, { points, length, width, climb }]) => [number.get(to), points.map((p) => p.toArray()), length, width, climb]),
    })),
  };
};

const found = await load();
const files = found.keepSquares();

test("squares that were kept are the same as when they were found", async () => {
  assert.ok(found.hasNewSquares);
  const again = await load(files);
  assert.ok(!again.hasNewSquares);
  assert.deepEqual(describe(again), describe(found));
  assert.deepEqual(again.doors.map(({ door }) => door.rooms), found.doors.map(({ door }) => door.rooms));
});

test("each room has a file of its own, and says nothing of the others", async () => {
  const room = files.get(KeptSquares.roomPath("main-hall"))!;
  const { mark: _, ...inFull } = JSON.parse(new TextDecoder().decode(room));
  const { mark: __, ...alone } = JSON.parse(new TextDecoder().decode((await load(undefined, ["main-hall"])).keepSquares().get(KeptSquares.roomPath("main-hall"))));
  assert.deepEqual(inFull, alone);
  // Some of the rooms can be opened from what was kept of them all.
  assert.ok(!(await load(files, ["grand-foyer", "main-hall"])).hasNewSquares);
});

test("squares are found again when the room they were found in has changed", async () => {
  const moved = (text: string) => {
    const info = JSON.parse(text);
    info.rooms["main-hall"].placement[2] += 1;
    return JSON.stringify(info);
  };
  const rooms = ["grand-foyer", "main-hall"];
  const again = await load(files, rooms, moved);
  assert.ok(again.hasNewSquares);
  assert.deepEqual([...again.rooms].map(([name, { wasKept }]) => [name, wasKept]), [["grand-foyer", true], ["main-hall", false]]);
  assert.deepEqual(describe(again), describe(await load(undefined, rooms, moved)));
});

test("the version is raised when squares come out differently", () => {
  const rounded = (_: string, value: unknown) => (typeof value === "number" ? Math.round(value * 1000) / 1000 + 0 : value);
  const mark = KeptSquares.mark(JSON.stringify(describe(found), rounded));
  assert.equal(`${KeptSquares.VERSION}: ${mark}`, "1: 99b3fa7fbf8466ab",
    "Squares come out differently from before. Raise KeptSquares.VERSION, or maps opened before will keep their old ones. Then put what this gives here.");
});
