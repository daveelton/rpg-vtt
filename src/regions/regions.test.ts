import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { Square } from "../squares/SquareMap.ts";
import { Region } from "./Region.ts";

/** A square of flat ground, 2 m across. */
const square = (x: number, y: number, z = 0) => {
  const middle = new Vector3(x, y, z);
  return new Square(middle, middle, { minX: x - 1, maxX: x + 1, minY: y - 1, maxY: y + 1, base: z, slopeX: 0, slopeY: 0 });
};
const region = (kind: "sphere" | "cone", settings: Partial<Region>) =>
  Object.assign(new Region(kind, "Test", "#ffffff", 2), { anchor: square(1, 1) }, settings);

test("a sphere crosses the squares it reaches, on every storey", () => {
  const { volume } = region("sphere", { size: 3 }); // 6 m
  assert.ok(volume!.crosses(square(1, 1)));
  assert.ok(volume!.crosses(square(7, 1))); // from 5 m to 7 m off
  assert.ok(!volume!.crosses(square(9, 1)));
  assert.ok(volume!.crosses(square(1, 1, 4.9))); // the gallery overhead
  assert.ok(!volume!.crosses(square(7, 1, 4.9))); // narrower up there
});

test("a sphere held up in the air reaches less of the ground", () => {
  assert.ok(region("sphere", { size: 1, height: 1.5 }).volume!.crosses(square(1, 1)));
  assert.ok(!region("sphere", { size: 1, height: 2.5 }).volume!.crosses(square(1, 1)));
});

test("a cone starts at its anchor and widens towards its aim", () => {
  const { volume } = region("cone", { size: 4, width: 4, height: 0, aim: new Vector3(1, 9, 0) });
  assert.ok(volume!.crosses(square(1, 3)));
  assert.ok(volume!.crosses(square(3, 7)));
  assert.ok(!volume!.crosses(square(5, 3))); // too far to the side so near the tip
  assert.ok(!volume!.crosses(square(1, -1))); // behind
  assert.ok(!volume!.crosses(square(1, 11))); // beyond the end
});

test("a cone aimed at a gallery goes up to it", () => {
  const level = region("cone", { size: 6, width: 2, aim: new Vector3(1, 9, 0) }).volume!;
  const upwards = region("cone", { size: 6, width: 2, aim: new Vector3(1, 9, 4.9) }).volume!;
  assert.ok(!level.crosses(square(1, 9, 4.9)));
  assert.ok(upwards.crosses(square(1, 9, 4.9)));
});
