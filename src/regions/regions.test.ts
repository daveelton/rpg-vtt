import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { Square } from "../squares/SquareMap.ts";
import { Anchor, Region, type RegionKind } from "./Region.ts";
import { RuleSet, type RuleSetName } from "./RuleSet.ts";

/** A square of flat ground, 2 m across. */
const square = (x: number, y: number, z = 0) => {
  const middle = new Vector3(x, y, z);
  return new Square(middle, middle, { minX: x - 1, maxX: x + 1, minY: y - 1, maxY: y + 1, base: z, slopeX: 0, slopeY: 0 });
};
const region = (kind: RegionKind, settings: Partial<Region>, rules: RuleSetName = "other") =>
  Object.assign(new Region(kind, RuleSet.named(rules), "Test", "#ffffff", 2), { anchor: Anchor.middleOf(square(1, 1)) }, settings);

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

test("a region snaps to the nearest middle or corner of a square", () => {
  const at = (x: number, y: number) => Anchor.nearest(square(1, 1), new Vector3(x, y, 0), 2).foot.toArray();
  assert.deepEqual(at(1.3, 0.8), [1, 1, 0]);
  assert.deepEqual(at(1.8, 1.7), [2, 2, 0]);
  assert.deepEqual(at(0.1, 1.9), [0, 2, 0]);
});

test("on a corner, a sphere fits the squares around it", () => {
  const sphere = region("sphere", { size: 1 });
  sphere.moveTo(square(1, 1), new Vector3(1.9, 1.9, 0));
  assert.ok([[1, 1], [3, 1], [3, 3], [1, 3]].every(([x, y]) => sphere.volume!.crosses(square(x, y))));
  assert.ok(![[5, 1], [-1, 1], [1, 5], [3, -1]].some(([x, y]) => sphere.volume!.crosses(square(x, y))));
});

test("a cone keeps pointing the same way when it is moved", () => {
  const cone = region("cone", { aim: new Vector3(5, 5, 0) });
  cone.moveTo(square(9, 1), new Vector3(9.9, 1.9, 0));
  assert.deepEqual(cone.aim!.clone().sub(cone.foot!).toArray(), [4, 4, 0]);
});

/** How wide a shape on the ground is, in squares, some way along from its anchor. */
const widthAt = (squares: number, shape: Region) => {
  const { foot, volume } = shape;
  let inside = 0;
  for (let x = -20; x <= 20; x += 0.01) if (volume!.outside(new Vector3(foot!.x + x, foot!.y + squares * 2, foot!.z)) < 0) inside++;
  return Math.round((inside * 0.01) / 2 * 10) / 10;
};

test("a D20 cone is as wide as it is far from its tip, right to the end", () => {
  const cone = region("cone", { height: 0 }, "d20");
  assert.deepEqual([1, 2, 2.99, 3.01].map((along) => widthAt(along, cone)), [1, 2, 3, 0]);
  cone.size = 6;
  assert.equal(widthAt(5.99, cone), 6);
});

test("a Savage Worlds cone is the printed template: 9 long, with a round end 3 across", () => {
  const cone = region("cone", { height: 0 }, "swade");
  assert.deepEqual([7.5, 8.99, 9.01].map((along) => widthAt(along, cone)), [3, 0.3, 0]);
  assert.ok(widthAt(4, cone) < 2);
});

test("a cube fits the grid, and stands on the ground", () => {
  const cube = region("cube", {}, "d20"); // 3 squares, about the middle of one
  assert.ok([[1, 1], [3, 3], [-1, 3]].every(([x, y]) => cube.volume!.crosses(square(x, y))));
  assert.ok(![[5, 1], [1, -3]].some(([x, y]) => cube.volume!.crosses(square(x, y))));
  assert.ok(cube.volume!.crosses(square(1, 1, 4.9)));
  assert.ok(!cube.volume!.crosses(square(1, 1, 6.1)));
  cube.turn = 45;
  assert.ok(cube.volume!.crosses(square(5, 1))); // a corner now points that way
});

test("only D20 rules speak of feet, and Savage Worlds has no cube", () => {
  assert.equal(RuleSet.named("d20").inWords(3), "3 squares (15 ft)");
  assert.equal(RuleSet.named("swade").inWords(1), "1 square");
  assert.equal(RuleSet.named("swade").templates.cube, undefined);
  assert.equal(RuleSet.named(null).name, "other");
});
