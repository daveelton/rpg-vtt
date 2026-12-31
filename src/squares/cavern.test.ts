import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Game } from "../game/Game.ts";
import { MapFiles } from "../import/MapFiles.ts";

// A place with no flat furniture and few straight edges: boulders, stalagmites, crystals and a rockfall.
const zip = new URL("../../examples/drowned-chasm-cavern.zip", import.meta.url);
const [{ squares, surfaces }] = (await MapFiles.fromFile("drowned-chasm-cavern.zip", new Uint8Array(readFileSync(zip))).models()).values();
const places = (all: readonly { centre: { x: number; y: number } }[]) => all.map(({ centre }) => `${centre.x},${centre.y}`);

test("boulders and crystals are rough ground from the start, and the GM can clear them", () => {
  const rough = squares.squares.filter(({ isRough }) => isRough);
  for (const boulder of ["-5,-11", "3,-13", "3,-1", "-5,-1", "5,7", "-13,11", "-3,9", "-1,-15"]) assert.ok(places(rough).includes(boulder), boulder);
  assert.ok(rough.length < 15, `${rough.length} is too many`);
  const game = new Game(squares);
  assert.equal(game.hardGround.size, 0);
  game.markRoughGround();
  assert.deepEqual(new Set(game.hardGround), new Set(rough));
  assert.equal(game.lastDone, undefined, "there is nothing to undo");
  game.toggleHardGround(rough[0]);
  assert.ok(!game.hardGround.has(rough[0]));
});

test("nobody climbs the rockfall, which is higher than a climb", () => {
  assert.ok(!places(squares.squares).includes("-19,-3"));
  assert.ok(places(squares.leftOut).includes("-19,-3"));
});

test("a tile lies beside what is in its square, with the figure on it", () => {
  const { spot, shape: { minX, maxX, minY, maxY } } = squares.squares.find(({ centre }) => centre.x === -17 && centre.y === -5)!;
  let blocked = 0, all = 0;
  for (let x = minX + 0.05; x < maxX; x += 0.1) for (let y = minY + 0.05; y < maxY; y += 0.1) {
    all++;
    if (surfaces.walk(spot, x, y) === undefined) blocked++;
  }
  assert.ok(blocked < 0.1 * all, `${blocked} of ${all} is in the stalagmites`);
  assert.ok(spot.x > minX && spot.x < maxX && spot.y > minY && spot.y < maxY);
});
