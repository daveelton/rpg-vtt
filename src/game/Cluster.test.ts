import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { StarterTokens } from "../gm/StarterTokens.ts";
import { SceneModel } from "../scene/SceneModel.ts";
import { Routes, type Square } from "../squares/SquareMap.ts";
import { Cluster } from "./Cluster.ts";
import { Door } from "./Door.ts";
import { Game } from "./Game.ts";

const scene = await SceneModel.load(new GLTFLoader(), async (path) => {
  const bytes = await readFile(`scenes/callindra-falls/${path}`);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
});
const newGame = () => new Game(scene.squares, scene.doors.map(({ door }) => door));
const at = (x: number, y: number, z: number) => scene.squares.nearest([x, y, z]);
const players = (count: number) => Array.from({ length: count }, (_, i) => ({ name: `Hero ${i + 1}`, color: "#ffffff", isPlayer: true }));
const apart = (a: Square, b: Square) => a.centre.distanceTo(b.centre) / scene.squares.squareSize;
const middle = at(1, -9, 0);

test("however many players there are, they start together round one place, with room to tell them apart", () => {
  for (const count of [1, 2, 5, 8]) {
    const game = newGame();
    new StarterTokens(scene.squares, game.rules).addTo(game, players(count), middle, false);
    const squares = game.tokens.map(({ square }) => square);
    assert.equal(new Set(squares).size, count);
    assert.equal(squares[0], middle);
    for (const square of squares) {
      assert.ok(apart(square, middle) < 3.3, `${count} players: one is ${apart(square, middle)} squares off`);
      assert.ok(squares.every((other) => other === square || apart(square, other) > 1.3), `${count} players: two are side by side`);
    }
  }
});

test("they don't start behind a shut door, even in a cramped place", () => {
  const game = newGame(), [door] = game.doors.filter(({ crossings }) => crossings.length > 0);
  const [beside] = door.crossings[0];
  const routes = new Routes(beside, game.rules, true, game.hardGround, Door.barred(game.doors));
  for (const square of new Cluster(game, beside).places(12)) assert.notEqual(routes.distanceTo(square), undefined, `${square.place} is behind a door`);
});

test("gathering brings the players to a place round whoever is there, and is one thing to undo", () => {
  const game = newGame();
  const heroes = players(3).map((details, i) => game.add(details, at(1 + 2 * i, 5, 0)));
  const guard = game.add({ name: "Guard", color: "#000000", isPlayer: false }, middle);
  game.move(heroes[0], at(1, 7, 0));
  const before = game.tokens.map(({ square, lastMove }) => ({ square, lastMove }));
  game.gather(heroes, middle);
  assert.equal(guard.square, middle);
  assert.equal(new Set(game.tokens.map(({ square }) => square)).size, 4);
  for (const hero of heroes) {
    assert.ok(apart(hero.square, middle) < 3, `${apart(hero.square, middle)}`);
    assert.equal(hero.lastMoved, undefined, "it isn't a move");
    assert.ok(!game.hasMoved(hero));
  }
  assert.equal(game.lastDone, "gathering");
  const there = heroes.map(({ square }) => square);
  game.gather(heroes, middle);
  assert.deepEqual(heroes.map(({ square }) => square), there, "nothing to do the second time, and nothing more to undo");
  game.undo();
  assert.deepEqual(game.tokens.map(({ square, lastMove }) => ({ square, lastMove })), before);
  assert.ok(game.hasMoved(heroes[0]));
});
