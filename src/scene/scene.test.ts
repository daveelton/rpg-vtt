import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Game } from "../game/Game.ts";
import { Routes, SquareMap, USUAL_RULES } from "../squares/SquareMap.ts";
import { Footprint } from "../squares/Footprint.ts";
import { SceneModel } from "./SceneModel.ts";

const load = (rooms?: string[]) => SceneModel.load(new GLTFLoader(), async (path) => {
  const bytes = await readFile(`scenes/callindra-falls/${path}`);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}, rooms);
/** The foyer and hall by themselves, then all five rooms. */
const [scene, building] = [await load(["grand-foyer", "main-hall"]), await load()];
const at = (x: number, y: number, z: number) => {
  const square = scene.squares.at(x, y, z);
  assert.ok(square && Math.abs(square.centre.z - z) < 0.3, `no square at ${x}, ${y}, ${z}`);
  return square;
};
// The hall sits 38 m on from the foyer.
const inHall = (x: number, y: number, z: number) => at(x, y + 38, z);

test("an easy route runs from the foyer's front, through the doorway, to each hall gallery", () => {
  const routes = new Routes(at(7, -15, 0), USUAL_RULES, true);
  for (const side of [1, -1]) {
    const path = routes.pathTo(inHall(21 * side, -7, 4.9));
    assert.ok(path.length > 0, "no way through");
    const between = path.filter((s) => s.centre.y > 16 && s.centre.y < 20);
    assert.ok(between.length >= 2 && between.every((s) => Math.abs(s.centre.x) < 4), "doesn't use the doorway");
  }
});

test("the strip between the rooms is four squares by two, and all of it joins both rooms", () => {
  const strip = scene.squares.squares.filter((s) => s.centre.y > 16 && s.centre.y < 20);
  assert.equal(strip.length, 8);
  for (const x of [-3, -1, 1, 3]) {
    for (const y of [15, 17, 19]) {
      const way = at(x, y, 0).links.get(at(x, y + 2, 0));
      assert.ok(way && !Routes.isChallenging(way, USUAL_RULES), `not an easy move from ${x}, ${y}`);
    }
  }
});

test("the rooms meet only at the doorway, and nothing is cut off", () => {
  for (const s of scene.squares.squares) for (const next of s.links.keys()) {
    if (s.centre.y < 16 && next.centre.y > 16) assert.ok(Math.abs(s.centre.x) < 4 && s.centre.z < 0.1, `through the wall at ${s.centre.toArray()}`);
    assert.ok(!(s.centre.y < 16 && next.centre.y > 20), "skips the strip");
  }
  assert.equal(SquareMap.groups(scene.squares.squares).length, 1);
});

test("every square knows its room, and the strip belongs to both", () => {
  assert.deepEqual(at(7, -15, 0).rooms, ["grand-foyer"]);
  assert.deepEqual(inHall(1, -17, 0).rooms, ["main-hall"]);
  assert.deepEqual(at(1, 17, 0).rooms, ["grand-foyer", "main-hall"]);
  assert.ok(scene.squares.squares.every((s) => s.rooms.length > 0));
});

test("players see only the part of a move that is in rooms they can see", () => {
  const game = new Game(scene.squares);
  const token = game.add({ name: "Walker", color: "#ffffff", isPlayer: true, move: 30, run: 60 }, at(1, 13, 0));
  const path = game.optionsFor(token).chosen(inHall(1, -13, 0)).pathTo(inHall(1, -13, 0));
  const rooms = () => new Set(game.seenByPlayers(token, path).flatMap((s) => s.rooms));
  assert.equal(game.seenByPlayers(token, path).length, 0);
  game.setRoomViews(["grand-foyer"], { players: "everyone" });
  assert.equal(game.seenByPlayers(token, path)[0], path[0]);
  assert.ok(game.seenByPlayers(token, path).every((s) => s.rooms.includes("grand-foyer")));
  game.setRoomViews(["grand-foyer"], { players: [] });
  game.setRoomViews(["main-hall"], { players: "everyone" });
  assert.equal(game.seenByPlayers(token, path).at(-1), path.at(-1));
  assert.ok(game.seenByPlayers(token, path).length < path.length && rooms().has("main-hall"));
});

test("an outline follows the edge of the floor", () => {
  const outline = (room: string) => {
    const { loops } = new Footprint(building.squares.squares.filter((s) => s.rooms.join() === room), 2);
    assert.equal(loops.length, 1, `${room} is in one piece`);
    return loops[0].map(({ x, y }) => `${x},${y}`);
  };
  assert.deepEqual(new Set(outline("grand-foyer")), new Set(["-12,-16", "12,-16", "12,16", "-12,16"]), "no holes for the furniture");
  assert.ok(outline("lift-lobby").length > 4, "the lifts stick out");
});

test("every room is joined to the rest, lifts and all", () => {
  const start = building.squares.at(1, 1, 0)!;
  const routes = new Routes(start), easy = new Routes(start, USUAL_RULES, true);
  for (const square of building.squares.squares) {
    assert.notEqual(routes.distanceTo(square), undefined, `cut off: ${square.rooms} ${square.centre.toArray()}`);
  }
  for (const room of ["backstage", "main-hall", "left-staff-passages", "right-staff-passages"]) {
    assert.ok(building.squares.squares.some((s) => s.rooms.includes(room) && easy.distanceTo(s) !== undefined), `no easy way to ${room}`);
  }
});

test("an easy way leads from the lobby up the staff stair and out onto a hall gallery", () => {
  const lobby = building.squares.at(11, -19.6, 0)!, gallery = building.squares.at(23, 23, 4.9)!;
  const path = new Routes(lobby, USUAL_RULES, true).pathTo(gallery);
  assert.ok(path.length > 0, "no way there");
  const rooms = path.map((s) => s.rooms[0]).filter((room, i, all) => room !== all[i - 1]);
  assert.deepEqual(rooms, ["lift-lobby", "right-staff-passages", "main-hall"]);
});

test("markers land on squares of their own room, and rooms that aren't loaded are passed over", () => {
  const markers = scene.placeMarkers({
    "main-hall": [{ name: "Judge", at: [3, 9, 1.2] }, { name: "Guard", at: [21, -7, 4.9] }],
    "lift-lobby": [{ name: "Porter", at: [0, 0, 0] }],
    "grand-foyer": [{ at: [1, -15, 0], start: true }],
  });
  assert.deepEqual(markers.map((m) => m.name), ["Judge", "Guard", "Players"]);
  assert.deepEqual(markers.map((m) => m.isStart), [false, false, true]);
  assert.equal(markers[1].square, inHall(21, -7, 4.9));
  assert.ok(markers.slice(0, 2).every((m) => m.square.rooms.includes("main-hall")));
});

test("the two sides of the staff passages are rooms of their own, each on the grid of its own tiles", () => {
  // Tiles run inwards from each outer wall, so the two sides are 0.8 m out of step.
  for (const [room, line] of [["left-staff-passages", 1.4], ["right-staff-passages", 0.6]] as const) {
    const squares = building.squares.squares.filter((s) => s.rooms[0] === room);
    assert.ok(squares.length > 20);
    for (const { centre } of squares) assert.ok(Math.abs((((centre.x - 1) % 2) + 2) % 2 - line) < 0.01, `off the tiles at ${centre.toArray()}`);
  }
});
