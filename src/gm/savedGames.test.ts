import assert from "node:assert/strict";
import { test } from "node:test";
import { USUAL_RULES } from "../squares/SquareMap.ts";
import { SavedGames, type SavedGame } from "./SavedGames.ts";

const saved: SavedGame = {
  version: 1, savedAt: "2026-12-30T18:30:00.000Z", map: { title: "Test", folder: "test" },
  game: {
    tokens: [{ id: 1, details: { name: "Hero", color: "#ffffff", isPlayer: true }, at: [1, 2, 0] }],
    rules: USUAL_RULES, usualRanges: { move: 6, run: 12 }, hardGround: [[3, 3, 0]], rooms: {},
  },
  pose: { fromAbove: false, position: [1, 2, 3], target: [0, 0, 0], middle: [0, 0], metres: 40, aspect: 1.6, cut: null },
};

test("a saved game survives being written and read", () => {
  assert.deepEqual(SavedGames.read(JSON.stringify(saved)), saved);
});

test("what isn't a saved game is refused, with a reason", () => {
  assert.throws(() => SavedGames.read("hello"), /isn’t a saved game/);
  assert.throws(() => SavedGames.read("{}"), /isn’t a saved game/);
  assert.throws(() => SavedGames.read("null"), /isn’t a saved game/);
  assert.throws(() => SavedGames.read(JSON.stringify({ ...saved, version: 2 })), /newer version/);
  const broken = structuredClone(saved);
  broken.game.tokens[0].at = [1, 2] as never;
  assert.throws(() => SavedGames.read(JSON.stringify(broken)), /damaged/);
  const region = {
    id: 1, kind: "sphere", rules: "d20", name: "Blast", color: "#ff0000", sizes: { radius: 4 }, isRing: false,
    anchor: { square: [1, 2, 0], x: 1, y: 2 }, path: [], isClosed: false, squares: [],
  };
  const withRegion = (changes: object) => JSON.stringify({ ...saved, game: { ...saved.game, regions: [{ ...region, ...changes }] } });
  assert.equal(SavedGames.read(withRegion({})).game.regions!.length, 1);
  for (const wrong of [{ kind: "blob" }, { sizes: { radius: "big" } }, { anchor: { square: [1, 2] } }, { squares: [[1]] }]) {
    assert.throws(() => SavedGames.read(withRegion(wrong)), /damaged/, JSON.stringify(wrong));
  }
});
