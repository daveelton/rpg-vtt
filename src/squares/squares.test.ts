import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomModel } from "../room/RoomModel.ts";
import { Routes, USUAL_RULES, type Square } from "./SquareMap.ts";

// Compare squares by place: a failed check on the squares themselves prints the whole map, which takes a minute.
const places = (squares: Iterable<Square>) => [...squares].map((s) => s.centre.toArray().map((v) => v.toFixed(2)).join(", "));

const load = (path: string) => {
  const bytes = readFileSync(`scenes/${path}.glb`);
  return RoomModel.parse(new GLTFLoader(), JSON.parse(readFileSync(`scenes/${path}.json`, "utf8")),
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
const { squares: foyer } = await load("callindra-falls/rooms/grand-foyer");
const { squares: botched } = await load("botched-foyer/rooms/foyer");
const at = (x: number, y: number, z: number, map = foyer) => {
  const square = map.at(x, y, z);
  assert.ok(square && Math.abs(square.centre.z - z) < 0.3, `no square at ${x}, ${y}, ${z}`);
  return square;
};

for (const side of [1, -1]) {
  test(`foyer stairs, ${side > 0 ? "right" : "left"}: two by four, joined only at the ends`, () => {
    const heights = [0, 0.52, 1.75, 2.97, 4.2, 4.9];
    for (const x of [9 * side, 11 * side]) {
      const flight = heights.map((z, i) => at(x, 3 + 2 * i, z));
      flight.slice(1).forEach((s, i) => assert.ok(flight[i].links.has(s), `no link up to ${s.centre.toArray()}`));
      const routes = new Routes(flight[0]);
      assert.equal(routes.distanceTo(flight[5]), 5);
      assert.deepEqual(places(routes.pathTo(flight[5])), places(flight), "goes straight up");
    }
    for (const [y, z] of [[5, 0.52], [7, 1.75], [9, 2.97], [11, 4.2], [13, 4.9], [15, 4.9]]) {
      // At the foot, a figure may step on diagonally from the floor in front.
      const over = [...at(9 * side, y, z).links.keys()].filter((s) => Math.abs(s.centre.x) < 8 && s.centre.y > 4
        && !Routes.isChallenging(at(9 * side, y, z).links.get(s)!, USUAL_RULES));
      assert.deepEqual(over.map((s) => s.centre.toArray()), [], `leaves over the side at y ${y}`);
    }
  });
}

test("foyer: floor continues under the landing and the high half of the stairs", () => {
  for (const x of [9, 11, -9, -11]) for (const y of [9, 11, 13, 15]) at(x, y, 0);
  for (const y of [5, 7]) assert.ok(foyer.at(9, y, 0)!.centre.z > 0.4);
});

test("foyer: easy moves lead only to the floor, stairs and landings", () => {
  const expected = [0, 0.52, 1.75, 2.97, 4.2, 4.9];
  const easy = new Routes(at(3, 3, 0), USUAL_RULES, true);
  for (const s of foyer.squares) {
    if (easy.distanceTo(s) === undefined) continue;
    assert.ok(expected.some((z) => Math.abs(z - s.centre.z) < 0.05), `odd height at ${s.centre.toArray()}`);
    assert.ok(s.centre.z < 0.02 || Math.abs(s.centre.x) > 8, `odd square at ${s.centre.toArray()}`);
  }
});

test("foyer: the floor behind the barricade is reached only by a challenging way", () => {
  const behind = at(3, -15, 0);
  assert.equal(new Routes(at(3, 3, 0), USUAL_RULES, true).distanceTo(behind), undefined);
  assert.ok(new Routes(at(3, 3, 0)).challengesTo(behind).length > 0);
});

test("every second diagonal counts as two", () => {
  const line = [at(-3, -7, 0), at(-1, -5, 0), at(1, -3, 0), at(3, -1, 0)];
  const routes = new Routes(line[0]);
  assert.deepEqual(line.map((s) => routes.distanceTo(s)), [0, 1, 3, 4]);
  assert.deepEqual(places(routes.pathTo(line[3])), places(line));
  const flat = new Routes(line[0], { ...USUAL_RULES, everySecondDiagonalIsTwo: false });
  assert.deepEqual(line.map((s) => flat.distanceTo(s)), [0, 1, 2, 3]);
});

test("every route adds up to its distance, and none is beaten by going one square further", () => {
  const start = at(-3, -7, 0);
  const routes = new Routes(start);
  for (const square of foyer.squares) {
    const path = routes.pathTo(square);
    if (path.length === 0) continue;
    let diagonals = 0;
    path.slice(1).forEach((s, i) => {
      assert.ok(path[i].links.has(s));
      if (s.centre.x !== path[i].centre.x && s.centre.y !== path[i].centre.y) diagonals++;
    });
    assert.equal(routes.distanceTo(square), path.length - 1 + Math.floor(diagonals / 2));
    const cost = (s: typeof square) => routes.distanceTo(s)! + routes.challengesTo(s).length;
    for (const next of square.links.keys()) assert.ok(cost(next) <= cost(square) + 3);
  }
});

test("foyer: no squares outside the room, and squeezes only among the barricade", () => {
  for (const s of foyer.squares) {
    assert.ok(Math.abs(s.centre.x) < 12 && Math.abs(s.centre.y) < 16, `outside at ${s.centre.toArray()}`);
    for (const way of s.links.values()) {
      if (way.width < USUAL_RULES.squeezeBelow) assert.ok(s.centre.y < -12, `squeeze at ${s.centre.toArray()}`);
    }
  }
});

test("botched foyer: the 1.4 m gap is an ordinary way through, until squeezes are set wider than it", () => {
  const south = at(1, -5, 0, botched), north = at(1, 1, 0, botched);
  assert.equal(new Routes(south, USUAL_RULES, true).distanceTo(north), 3);
  const fussy = new Routes(south, { ...USUAL_RULES, squeezeBelow: 1.6 });
  assert.equal(fussy.challengesTo(north).length, 1);
  assert.equal(fussy.challengesTo(north)[0].kind, "squeeze", "goes through the gap, not over the wall");
  assert.equal(new Routes(south, { ...USUAL_RULES, squeezeBelow: 1.6 }, true).distanceTo(north), undefined);
});

test("botched foyer: the 0.6 m gap is a squeeze, offered because it is much shorter", () => {
  const south = at(9, -7, 0, botched), north = at(9, 1, 0, botched);
  const easy = new Routes(south, USUAL_RULES, true), any = new Routes(south);
  assert.equal(any.distanceTo(north), 4);
  assert.equal(any.challengesTo(north).length, 1);
  assert.equal(any.challengesTo(north)[0].kind, "squeeze", "goes through the gap, not over the wall");
  assert.ok(any.beats(easy, north) && easy.distanceTo(north)! > 8);
});

test("furniture with a top to stand on fills its square; a column leaves room beside it", () => {
  for (const map of [foyer, botched]) {
    for (const [x, y] of [[5, -9], [5, -7], [-5, -9], [-5, -7], [11, -7]]) {
      assert.ok((map.at(x, y, 0)?.centre.z ?? 1) > 0.1, `floor beside the furniture at ${x}, ${y}`);
    }
    at(5, -5, 0, map);
  }
});

test("botched foyer: the high landing is climbed onto from the stairs, and is ordinary floor once there", () => {
  const top = at(9, 11, 4.2, botched), landing = at(9, 13, 5.5, botched);
  assert.ok(Math.abs(top.links.get(landing)!.climb - 0.78) < 0.05);
  assert.ok(!Routes.isChallenging(landing.links.get(at(11, 13, 5.5, botched))!, USUAL_RULES));
  assert.equal(new Routes(at(9, 3, 0, botched)).challengesTo(landing).length, 1);
});

test("benches and planters can be climbed; nothing higher than a figure can", () => {
  assert.ok(Math.abs(at(9, -7, 0).links.get(at(11, -7, 0.48))!.climb - 0.48) < 0.03);
  assert.ok(Math.abs(at(3, -7, 0).links.get(at(5, -7, 0.7))!.climb - 0.8) < 0.11);
  for (const map of [foyer, botched]) {
    for (const s of map.squares) for (const way of s.links.values()) assert.ok(way.climb <= 1.8);
    for (const s of map.leftOut) assert.ok(s.centre.z > 8, `left out: ${s.centre.toArray()}`);
  }
  assert.ok(![...at(7, 9, 0).links.keys()].includes(at(9, 9, 2.97)), "too high to climb the side of the stairs here");
});
