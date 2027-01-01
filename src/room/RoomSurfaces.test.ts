import assert from "node:assert/strict";
import { test } from "node:test";
import { RoomSurfaces } from "./RoomSurfaces.ts";

test("only so many heights are remembered, however many are asked for", () => {
  const surfaces = new RoomSurfaces();
  surfaces.addFloor(0, 0, 400, 1, 0.5);
  let most = 0;
  for (let i = 0; i < 250_000; i++) {
    assert.deepEqual(surfaces.standingHeights(i / 1000, 0.5), [0.5]);
    if (i % 10_000 === 0) most = Math.max(most, surfaces.remembered);
  }
  assert.ok(most > 50_000 && most <= 100_000, `${most} at most`);
  surfaces.forget();
  assert.equal(surfaces.remembered, 0);
  assert.deepEqual(surfaces.standingHeights(1, 0.5), [0.5], "they are found again");
});
