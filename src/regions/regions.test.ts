import assert from "node:assert/strict";
import { test } from "node:test";
import { Vector3 } from "three";
import { Square } from "../squares/SquareMap.ts";
import { Anchor } from "./Anchor.ts";
import { Region } from "./Region.ts";
import { RuleSet, type RegionKind, type RuleSetName, type Sizes } from "./RuleSet.ts";

/** A square of ground, 2 m across. */
const square = (x: number, y: number, z = 0) => {
  const middle = new Vector3(x, y, z);
  return new Square(middle, middle, { minX: x - 1, maxX: x + 1, minY: y - 1, maxY: y + 1, base: z, slopeX: 0, slopeY: 0 }, 2);
};
/** A region held at the middle of the square at 1, 1. */
const region = (kind: RegionKind, sizes: Sizes = {}, rules: RuleSetName = "other", aim?: Vector3) => {
  const made = new Region(kind, RuleSet.named(rules), "Test", "#ffffff", 2);
  Object.assign(made.sizes, sizes);
  made.where = { ...made.where, anchor: Anchor.middleOf(square(1, 1)), aim };
  return made;
};
const crosses = (shape: Region, ...at: Parameters<typeof square>) => shape.volume!.crosses(square(...at));
/** How wide a shape is on the ground, in squares, some way along from its anchor. */
const widthAt = (squares: number, shape: Region) => {
  const { foot } = shape.where.anchor!, { volume } = shape;
  let inside = 0;
  for (let x = -20; x <= 20; x += 0.01) if (volume!.outside(new Vector3(foot.x + x, foot.y + squares * 2, foot.z)) < 0) inside++;
  return Math.round((inside * 0.01) / 2 * 10) / 10;
};

test("a sphere crosses the squares it reaches, on every storey", () => {
  const sphere = region("sphere", { radius: 3 }); // 6 m
  assert.ok(crosses(sphere, 1, 1));
  assert.ok(crosses(sphere, 7, 1)); // from 5 m to 7 m off
  assert.ok(!crosses(sphere, 9, 1));
  assert.ok(crosses(sphere, 1, 1, 4.9)); // the gallery overhead
  assert.ok(!crosses(sphere, 7, 1, 4.9)); // narrower up there
});

test("a shape in the air crosses a square if it reaches down to the head of a figure there", () => {
  assert.ok(crosses(region("sphere", { radius: 1, lift: 1.5 }), 1, 1)); // 1 m off the ground
  assert.ok(!crosses(region("sphere", { radius: 1, lift: 2 }), 1, 1)); // 2 m
  const upToStage = region("line", { length: 6, width: 1 }, "other", new Vector3(1, 9, 1.2));
  assert.ok([3, 5, 7].every((y) => crosses(upToStage, 1, y)));
});

test("a cone starts at its anchor and widens towards its aim", () => {
  const cone = region("cone", { length: 4, width: 4, lift: 0 }, "other", new Vector3(1, 9, 0));
  assert.ok(crosses(cone, 1, 3));
  assert.ok(crosses(cone, 3, 7));
  assert.ok(!crosses(cone, 5, 3)); // too far to the side so near the tip
  assert.ok(!crosses(cone, 1, -1)); // behind
  assert.ok(!crosses(cone, 1, 11)); // beyond the end
});

test("a cone or a line aimed at a gallery goes up to it", () => {
  for (const kind of ["cone", "line"] as const) {
    const sizes = { length: 6, width: 2 };
    assert.ok(!crosses(region(kind, sizes, "other", new Vector3(1, 9, 0)), 1, 9, 4.9));
    assert.ok(crosses(region(kind, sizes, "other", new Vector3(1, 9, 4.9)), 1, 9, 4.9));
  }
});

test("a region snaps to the nearest middle or corner of a square", () => {
  const at = (x: number, y: number) => Anchor.nearest(square(1, 1), new Vector3(x, y, 0), 2).foot.toArray();
  assert.deepEqual(at(1.3, 0.8), [1, 1, 0]);
  assert.deepEqual(at(1.8, 1.7), [2, 2, 0]);
  assert.deepEqual(at(0.1, 1.9), [0, 2, 0]);
});

test("on a corner, a sphere fits the squares around it", () => {
  const sphere = region("sphere", { radius: 1 });
  sphere.moveTo(square(1, 1), new Vector3(1.9, 1.9, 0));
  assert.ok([[1, 1], [3, 1], [3, 3], [1, 3]].every(([x, y]) => crosses(sphere, x, y)));
  assert.ok(![[5, 1], [-1, 1], [1, 5], [3, -1]].some(([x, y]) => crosses(sphere, x, y)));
});

test("a cube only goes where it fits the squares, unless it is turned", () => {
  const near = new Vector3(1.9, 1.9, 0), foot = (cube: Region) => cube.where.anchor!.foot.toArray();
  const cube = region("cube", { side: 3 });
  cube.moveTo(square(1, 1), near);
  assert.deepEqual(foot(cube), [1, 1, 0]); // a middle
  cube.sizes.side = 4;
  cube.refit();
  assert.ok(foot(cube).every((v) => v % 2 === 0)); // a corner
  Object.assign(cube.sizes, { side: 3, turn: 45 });
  cube.moveTo(square(1, 1), near);
  assert.deepEqual(foot(cube), [2, 2, 0]);
});

test("a cone keeps pointing the same way when it is moved", () => {
  const cone = region("cone", {}, "other", new Vector3(5, 5, 0));
  cone.moveTo(square(9, 1), new Vector3(9.9, 1.9, 0));
  assert.deepEqual(cone.where.aim!.clone().sub(cone.where.anchor!.foot).toArray(), [4, 4, 0]);
});

test("a D20 cone is as wide as it is far from its tip, right to the end", () => {
  const cone = region("cone", {}, "d20");
  assert.deepEqual([1, 2, 2.99, 3.01].map((along) => widthAt(along, cone)), [1, 2, 3, 0]);
  cone.sizes.length = 6;
  assert.equal(widthAt(5.99, cone), 6);
});

test("the Savage Worlds cone and stream are the printed templates", () => {
  const cone = region("cone", {}, "swade");
  assert.deepEqual([7.5, 8.99, 9.01].map((along) => widthAt(along, cone)), [3, 0.3, 0]); // a round end 3 across
  assert.ok(widthAt(4, cone) < 2);
  assert.deepEqual([0.01, 6, 11.99, 12.01].map((along) => widthAt(along, region("line", {}, "swade"))), [1, 1, 1, 0]);
});

test("a cube stands on the ground, and goes up as far as it is wide", () => {
  const cube = region("cube", { side: 3 });
  assert.ok([[1, 1], [3, 3], [-1, 3]].every(([x, y]) => crosses(cube, x, y)));
  assert.ok(![[5, 1], [1, -3]].some(([x, y]) => crosses(cube, x, y)));
  assert.ok(crosses(cube, 1, 1, 4.9));
  assert.ok(!crosses(cube, 1, 1, 6.1));
});

test("a cylinder goes up and down as far as it is told", () => {
  const cylinder = region("cylinder", { radius: 1, up: 3 });
  assert.ok(crosses(cylinder, 1, 1, 4.9));
  assert.ok(!crosses(cylinder, 1, 1, 6.1));
  assert.ok(!crosses(cylinder, 1, 1, -3));
  cylinder.sizes.down = 2;
  assert.ok(crosses(cylinder, 1, 1, -3));
  assert.equal(widthAt(0, cylinder), 2);
});

/** A wall along points on the ground. */
const wall = (points: [number, number][], sizes: Sizes, isClosed = false) => {
  const made = region("wall", sizes);
  made.where = { ...made.where, anchor: undefined, path: points.map(([x, y]) => new Vector3(x, y, 0)), isClosed };
  return made;
};
const isInside = (shape: Region, x: number, y: number, z = 1) => shape.volume!.outside(new Vector3(x, y, z)) < 0;

test("a wall follows its path, with whole corners and square ends", () => {
  const bent = wall([[0, 0], [10, 0], [10, 10]], { width: 1, up: 2 });
  assert.ok(isInside(bent, 5, 0.9) && !isInside(bent, 5, 1.1));
  assert.ok(isInside(bent, 10.9, -0.9)); // the outside of the corner
  assert.ok(!isInside(bent, 8.9, 1.1)); // the inside of it
  assert.ok(!isInside(bent, -0.1, 0) && !isInside(bent, 5, 0, 4.1));
  assert.deepEqual(bent.face, { long: 10, high: 2, area: 20 });
});

test("a wall that is closed or a ring has room inside", () => {
  const box = wall([[0, 0], [10, 0], [10, 10], [0, 10]], { width: 0.5, up: 2 }, true);
  assert.ok(isInside(box, 0, 5) && isInside(box, 5, 10) && !isInside(box, 5, 5));
  assert.equal(box.face!.long, 20, "right round");
  const ring = region("wall", { radius: 3, width: 0.5, up: 2 });
  ring.isRing = true;
  assert.equal(Math.round(ring.face!.area * 10) / 10, 37.7); // 2 pi times 3, by 2
  assert.ok(isInside(ring, 7, 1) && !isInside(ring, 1, 1) && !isInside(ring, 8, 1));
});

test("painted squares are crossed, and none beside them", () => {
  const painted = region("painted", { up: 1 });
  painted.where = { ...painted.where, squares: new Set([square(1, 1), square(3, 1), square(3, 3), square(11, 1, 4.9)]) };
  assert.ok([[1, 1], [3, 1], [3, 3]].every(([x, y]) => crosses(painted, x, y)));
  assert.ok(![[1, 3], [5, 1], [11, 1]].some(([x, y]) => crosses(painted, x, y)));
  assert.ok(crosses(painted, 11, 1, 4.9)); // measured from its own floor
  assert.ok(painted.volume!.outside(new Vector3(2, 1, 1)) < -0.9); // no edge where two of them meet
});

test("squares painted round a gap leave it empty", () => {
  const painted = region("painted", { up: 1 });
  const around = [-1, 1, 3].flatMap((x) => [-1, 1, 3].map((y) => square(x, y))).filter(({ centre: { x, y } }) => x !== 1 || y !== 1);
  painted.where = { ...painted.where, squares: new Set(around) };
  assert.ok(!crosses(painted, 1, 1) && crosses(painted, 3, 3));
});

test("only D20 rules speak of feet, and every rule set has every shape", () => {
  assert.equal(RuleSet.named("d20").inWords(3), "3 squares (15 ft)");
  assert.equal(RuleSet.named("d20").inWords(0.2), "0.2 squares (1 ft)");
  assert.equal(RuleSet.named("swade").inWords(1), "1 square");
  assert.equal(RuleSet.named("d20").areaInWords(48), "48 squares (1200 sq ft)");
  assert.equal(RuleSet.named("swade").areaInWords(5), "5 squares");
  assert.equal(RuleSet.named(null).name, "other");
  for (const { order, templates } of RuleSet.ALL) assert.deepEqual([...order].sort(), Object.keys(templates).sort());
});

test("a line that is nearly straight along the squares is made so, and any other is left alone", () => {
  const line = region("line", { length: 6, width: 1 });
  line.pointAt(new Vector3(1.3, 13, 0));
  assert.ok(crosses(line, 1, 11) && !crosses(line, 3, 11));
  line.pointAt(new Vector3(3, 13, 0));
  assert.ok(crosses(line, 3, 11));
});

test("a move is measured straight across in squares, with diagonals counted as a token's are", () => {
  const usual = { everySecondDiagonalIsTwo: true, squeezeBelow: 0.75, challengingCost: 2, easyClimbCost: 2 };
  const far = (x: number, y: number, rules = usual, z = 0) => {
    const from = region("sphere"), to = from.clone();
    to.moveTo(square(x, y, z), new Vector3(x, y, z));
    return to.distanceFrom(from, rules);
  };
  assert.deepEqual([far(1, 1), far(13, 1), far(1, -9)], [0, 6, 5]);
  assert.deepEqual([far(3, 3), far(5, 5), far(7, 7), far(9, 5)], [1, 3, 4, 5]); // 1, 2 and 3 diagonals, then 2 and 2 straight
  assert.equal(far(7, 7, { ...usual, everySecondDiagonalIsTwo: false }), 3);
  assert.equal(far(13, 1, usual, 4.9), 6, "a gallery is no further");
  const from = region("sphere"), corner = from.clone();
  corner.moveTo(square(5, 1), new Vector3(5.9, 1.9, 0));
  assert.equal(corner.distanceFrom(from, usual), 2.5);
  const bent = wall([[0, 0], [10, 0]], { width: 1, up: 2 }), moved = bent.clone();
  moved.moveTo(square(1, 7), new Vector3(0.1, 6.1, 0));
  assert.equal(moved.distanceFrom(bent, usual), 3, "a wall is measured from where it starts");
});

test("a region can be held beside a square, where there is none, on the same grid", () => {
  const at = (x: number, y: number, snap?: "middle" | "corner") => Anchor.nearest(square(1, 1, 3), new Vector3(x, y, 3), 2, snap).foot.toArray();
  assert.deepEqual(at(3.2, 0.9), [3, 1, 3]); // the middle of the next place along, level with the square
  assert.deepEqual(at(3.9, 1.8), [4, 2, 3]);
  assert.deepEqual(at(2.2, 1.8, "middle"), [3, 1, 3]);
});

test("a cone pointed at its own tip keeps the way it was pointing", () => {
  const cone = region("cone", {}, "other", new Vector3(5, 1, 0)), { aim } = cone.where;
  cone.pointAt(new Vector3(1.2, 1.1, 0));
  assert.equal(cone.where.aim, aim);
});
