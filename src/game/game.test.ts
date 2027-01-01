import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Anchor } from "../regions/Anchor.ts";
import type { Region } from "../regions/Region.ts";
import { RuleSet, type RegionKind } from "../regions/RuleSet.ts";
import { SceneModel } from "../scene/SceneModel.ts";
import type { Square } from "../squares/SquareMap.ts";
import { Game, type Change } from "./Game.ts";

const { squares } = await SceneModel.load(new GLTFLoader(), async (path) => {
  const bytes = await readFile(`scenes/botched-foyer/${path}`);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
});
const at = (x: number, y: number, z = 0): Square => {
  const square = squares.at(x, y, z);
  assert.ok(square, `no square at ${x}, ${y}`);
  return square;
};
const place = (square: Square) => square.centre.toArray().map((v) => v.toFixed(1)).join(", ");
const details = { name: "Test", color: "#ffffff", isPlayer: true, move: 6, run: 12 };

test("ranges count every second diagonal as two, and challenging moves double", () => {
  const game = new Game(squares);
  const options = game.optionsFor(game.add({ ...details, move: 3, run: 4 }, at(-1, 3)));
  assert.equal(options.rangeOf(at(1, 5)), "move"); // one diagonal: 1
  assert.equal(options.rangeOf(at(3, 7)), "move"); // two: 3
  assert.equal(options.rangeOf(at(-1, 11)), "run"); // four straight
  assert.equal(options.rangeOf(at(-1, 13)), "beyond");
  const byWall = game.optionsFor(game.add({ ...details, move: 1, run: 2 }, at(3, -3)));
  assert.equal(byWall.rangeOf(at(3, -1)), "run"); // over the wall: one square, counted twice
});

test("a token takes the easy way when it can run it, and the challenging one when it can't", () => {
  const game = new Game(squares);
  const runner = game.add({ ...details, run: 20 }, at(9, -7)), walker = game.add({ ...details, run: 8 }, at(9, -7));
  assert.equal(game.optionsFor(runner).chosen(at(9, 1)).challengesTo(at(9, 1)).length, 0);
  assert.equal(game.optionsFor(walker).chosen(at(9, 1)).challengesTo(at(9, 1)).length, 1);
});

test("any move is allowed, and undo takes moves back in order", () => {
  const game = new Game(squares);
  const seen: Change[] = [];
  const token = game.add({ ...details, move: 1, run: 1 }, at(-1, 3));
  game.watch((change) => seen.push(change));
  const wallTop = squares.leftOut[0];
  game.move(token, at(9, -13)); // far beyond its run
  game.move(token, wallTop); // no way there at all
  assert.equal(place(token.square), place(wallTop));
  game.undo();
  assert.equal(place(token.square), place(at(9, -13)));
  game.undo();
  assert.equal(place(token.square), place(at(-1, 3)));
  assert.equal(game.lastDone, "add");
  assert.equal(seen.length, 4);
  const last = seen[3];
  assert.ok(last.kind === "moved" && place(last.path[0]) === place(at(9, -13)));
});

test("a token's own last move can be taken back, whatever has been done since", () => {
  const game = new Game(squares);
  const [a, b] = [game.add(details, at(-1, 3)), game.add(details, at(1, 3))];
  assert.ok(!game.hasMoved(a));
  game.move(a, at(-1, 5));
  game.move(a, at(-1, 11));
  game.move(b, at(1, 5));
  game.undoMove(a);
  assert.deepEqual([place(a.square), a.lastMoved, place(b.square)], [place(at(-1, 5)), "1 square", place(at(1, 5))]);
  assert.equal(game.lastDone, "move");
  game.undo(); // the other token's move, and not one already taken back
  assert.equal(place(b.square), place(at(1, 3)));
  game.undoMove(b);
  assert.equal(place(b.square), place(at(1, 3)), "there is nothing left to take back");
  game.undoMove(a);
  assert.deepEqual([place(a.square), a.lastMoved, game.hasMoved(a), game.lastDone], [place(at(-1, 3)), undefined, false, "add"]);
});

test("two tokens can share a square", () => {
  const game = new Game(squares);
  const [a, b] = [game.add(details, at(-1, 3)), game.add(details, at(1, 3))];
  game.move(b, a.square);
  assert.equal(game.tokensOn(a.square).length, 2);
});

test("a token without ranges of its own follows the usual ones", () => {
  const game = new Game(squares);
  const usual = game.add({ name: "Usual", color: "#ffffff", isPlayer: false }, at(-1, 3));
  const own = game.add({ name: "Own", color: "#ffffff", isPlayer: false, run: 9 }, at(1, 3));
  game.setUsualRanges({ move: 5, run: 10 });
  assert.deepEqual(game.rangesOf(usual), { move: 5, run: 10 });
  assert.deepEqual(game.rangesOf(own), { move: 5, run: 9 });
});

test("a square marked as challenging costs more to enter, not to leave", () => {
  const game = new Game(squares);
  const token = game.add(details, at(-1, 3));
  const marked = at(-1, 5);
  game.toggleHardGround(marked);
  const into = game.optionsFor(token);
  assert.equal(into.any.costTo(marked), 2);
  assert.equal(into.easy.distanceTo(marked), undefined);
  assert.equal(into.any.challengesTo(marked)[0].kind, "ground");
  game.move(token, marked);
  assert.equal(game.optionsFor(token).any.costTo(at(-1, 7)), 1);
  game.undo();
  game.undo();
  assert.equal(game.hardGround.size, 0);
});

test("a removed token comes back where it was", () => {
  const game = new Game(squares);
  const [first] = [game.add({ ...details, name: "First" }, at(-1, 3)), game.add({ ...details, name: "Second" }, at(1, 3))];
  game.remove(first);
  assert.deepEqual(game.tokens.map((t) => t.details.name), ["Second"]);
  game.undo();
  assert.deepEqual(game.tokens.map((t) => t.details.name), ["First", "Second"]);
});

test("players see a token only if its room is shown and nothing hides it", () => {
  const game = new Game(squares);
  const [hero, guard] = [game.add(details, at(-1, 3)), game.add({ ...details, isPlayer: false }, at(1, 3))];
  const seen = () => [hero, guard].map((token) => game.playersSee(token));
  assert.deepEqual(seen(), [false, false], "rooms start hidden");
  game.setRoomViews(["foyer"], { players: "everyone" });
  assert.deepEqual(seen(), [true, true]);
  game.edit(guard, { hidden: true });
  assert.deepEqual(seen(), [true, false]);
  game.setRoomViews(["foyer"], { players: ["Ann"] });
  assert.ok(!game.playersSee(hero) && game.playersSee(hero, "Ann") && !game.playersSee(hero, "Ben"));
});

test("every token in a room can be hidden at once, apart from the players'", () => {
  const game = new Game(squares);
  const [hero, guard, lurker] = [game.add(details, at(-1, 3)), game.add({ ...details, isPlayer: false }, at(1, 3)), game.add({ ...details, isPlayer: false, hidden: true }, at(3, 3))];
  const hidden = () => [hero, guard, lurker].map((token) => token.details.hidden ?? false);
  assert.deepEqual([...game.othersByRoom], [["foyer", [guard, lurker]]]);
  game.hideTokens(game.othersByRoom.get("foyer")!, true);
  assert.deepEqual(hidden(), [false, true, true]);
  assert.equal(game.lastDone, "hiding");
  game.undo();
  assert.deepEqual(hidden(), [false, false, true], "some shown and some hidden, as before");
  game.hideTokens(game.othersByRoom.get("foyer")!, false);
  assert.deepEqual(hidden(), [false, false, false]);
});

test("an older game gives nobody away who was kept out of sight by the room", () => {
  const game = new Game(squares);
  for (const [name, isPlayer, x] of [["Hero", true, -1], ["Guard", false, 1]] as const) game.add({ ...details, name, isPlayer }, at(x, 3));
  game.setRoomViews(["foyer"], { players: "everyone" });
  const { isHiddenByToken: _, ...older } = game.copy();
  const seenIn = (tokens?: boolean) => {
    const twin = new Game(squares);
    twin.match({ ...older, rooms: { foyer: { gm: true, players: "everyone", ...(tokens === undefined ? {} : { tokens }) } } });
    return twin.copyForPlayers().tokens.map((token) => token.details.name);
  };
  assert.deepEqual([seenIn(false), seenIn(true), seenIn()], [["Hero"], ["Hero", "Guard"], ["Hero"]]);
  const twin = new Game(squares);
  twin.match(JSON.parse(JSON.stringify(game.copy())));
  assert.equal(twin.copyForPlayers().tokens.length, 2, "nor is anybody hidden in a game of today");
});

test("the GM's view of a room is separate from the players'", () => {
  const game = new Game(squares);
  game.setRoomViews(["foyer"], { players: "everyone", gm: false });
  assert.ok(!game.gmSeesAny(["foyer"]) && game.playersSeeAny(["foyer"]));
  assert.ok(game.gmSeesAny(["foyer", "hall"]), "the floor between is seen from either room");
});

test("a copy, sent as text, makes the same game elsewhere", () => {
  const game = new Game(squares);
  const token = game.add({ ...details, name: "Mover" }, at(-1, 3));
  game.add({ ...details, name: "Other", hidden: true }, at(1, 3));
  game.move(token, at(-1, 7));
  game.toggleHardGround(at(3, 3));
  game.setRules({ challengingCost: 3 });
  game.setRoomViews(["foyer"], { players: "everyone" });
  const twin = new Game(squares);
  assert.deepEqual(twin.match(JSON.parse(JSON.stringify(game.copy()))), []);
  assert.deepEqual(JSON.parse(JSON.stringify(twin.copy())), JSON.parse(JSON.stringify(game.copy())));
  assert.equal(place(twin.tokens[0].square), place(at(-1, 7)));
  assert.equal(twin.lastDone, undefined);
  assert.equal(twin.add(details, at(1, 5)).id, 3, "new tokens don't reuse a number");
});

test("the players' copy leaves out what they may not know", () => {
  const game = new Game(squares);
  game.add({ ...details, name: "Hero" }, at(-1, 3));
  game.add({ ...details, name: "Lurker", isPlayer: false, hidden: true }, at(1, 3));
  game.add({ ...details, name: "Guard", isPlayer: false }, at(3, 3));
  game.toggleHardGround(at(3, 5));
  const unshown = JSON.stringify(game.copyForPlayers());
  for (const secret of ["Hero", "Lurker", "Guard", "foyer"]) assert.ok(!unshown.includes(secret), secret);
  assert.equal(game.copyForPlayers().hardGround.length, 0);
  game.setRoomViews(["foyer"], { players: "everyone" });
  const shown = game.copyForPlayers();
  assert.deepEqual(shown.tokens.map((t) => t.details.name), ["Hero", "Guard"]);
  assert.ok(!("run" in shown.tokens[1].details), "a guard's ranges are the GM's business");
});

test("a token saved where there is no longer a square goes to the nearest, and is reported", () => {
  const game = new Game(squares);
  game.add(details, at(-1, 3));
  const copy = game.copy();
  copy.tokens[0].at = [-0.2, 3.1, 0];
  const twin = new Game(squares);
  assert.equal(twin.match(copy).length, 1);
  assert.equal(place(twin.tokens[0].square), place(at(-1, 3)));
});

test("a name already in play gets the next free number", () => {
  const game = new Game(squares);
  const add = () => game.add({ name: game.freeName("Guard"), color: "#ffffff", isPlayer: false }, at(-1, 3));
  const [first] = [add(), add(), add()];
  assert.deepEqual(game.tokens.map((t) => t.details.name), ["Guard", "Guard 2", "Guard 3"]);
  game.remove(first);
  assert.equal(add().details.name, "Guard");
});

/** Puts a region on the board, held at the middle of a square. */
const lay = (game: Game, kind: RegionKind, square: Square, sizes: Region["sizes"] = {}): Region => {
  const region = game.newRegion(kind, RuleSet.named("d20"), "Blast", "#ff0000");
  Object.assign(region.sizes, sizes);
  region.where = { ...region.where, anchor: Anchor.middleOf(square) };
  game.putRegion(region);
  return region;
};

test("a region is placed, changed, removed and taken back like anything else", () => {
  const game = new Game(squares);
  const changes: string[] = [];
  game.watch(({ kind }) => changes.push(kind));
  const first = lay(game, "sphere", at(-1, 3)), second = lay(game, "cube", at(1, 3));
  assert.deepEqual(game.regions.map(({ name }) => name), ["Blast", "Blast 2"]);
  const bigger = first.clone();
  bigger.sizes.radius = 6;
  game.putRegion(bigger);
  game.putRegion(bigger.clone()); // no different, so nothing to take back
  assert.deepEqual(game.regions.map(({ id, sizes }) => [id, sizes.radius]), [[first.id, 6], [second.id, undefined]]);
  game.removeRegion(first);
  assert.equal(game.lastDone, "region removal");
  game.undo();
  assert.deepEqual(game.regions.map(({ id }) => id), [first.id, second.id], "back in its place in the list");
  game.undo();
  assert.equal(game.regions[0].sizes.radius, 4);
  game.undo();
  game.undo();
  assert.equal(game.regions.length, 0);
  assert.equal(game.lastDone, undefined);
  assert.deepEqual(new Set(changes), new Set(["regions"]));
});

test("every kind of region comes through a copy, sent as text, the same", () => {
  const game = new Game(squares);
  for (const kind of RuleSet.named("d20").order) {
    const region = lay(game, kind, at(-1, 5));
    region.where = {
      ...region.where, aim: at(-1, 9).centre.clone(), path: [at(-1, 3), at(-1, 9)].map(({ centre }) => centre.clone()),
      squares: new Set([at(-1, 5), at(1, 5)]),
    };
  }
  const copy = JSON.parse(JSON.stringify(game.copy())), twin = new Game(squares);
  twin.match(copy);
  assert.deepEqual(JSON.parse(JSON.stringify(twin.copy())), copy);
  twin.regions.forEach((region, i) => {
    const reached = ({ volume }: Region) => squares.squares.filter((square) => volume!.crosses(square)).map(({ id }) => id);
    assert.ok(reached(region).length > 0, region.kind);
    assert.deepEqual(reached(region), reached(game.regions[i]), region.kind);
  });
  const kept = twin.regions[0];
  twin.match(copy);
  assert.equal(twin.regions[0], kept, "one that is the same isn't made again");
  assert.ok(lay(twin, "sphere", at(1, 3)).id > kept.id + 6, "new regions don't reuse a number");
  const { regions: _, ...older } = copy;
  twin.match(older);
  assert.equal(twin.regions.length, 0, "older games have none");
});

test("players see a region held in a room they can see, unless it is hidden", () => {
  const game = new Game(squares);
  const sphere = lay(game, "sphere", at(-1, 3));
  assert.deepEqual(game.copyForPlayers().regions, []);
  game.setRoomViews(["foyer"], { players: "everyone" });
  const [seen] = game.copyForPlayers().regions!;
  assert.equal(seen.kind, "sphere");
  assert.equal(seen.name, "", "its name is the GM's business");
  const hidden = sphere.clone();
  hidden.hidden = true;
  game.putRegion(hidden);
  assert.deepEqual(game.copyForPlayers().regions, []);
  game.undo();
  assert.equal(game.copyForPlayers().regions!.length, 1);
});

test("of a region held out of sight, players see only the squares it reaches in rooms they can see", () => {
  const game = new Game(squares);
  // Two rooms made of one: what lies beyond x = 0 is the hall.
  const were = squares.squares.map((square) => [square, square.rooms] as const);
  try {
    for (const square of squares.squares) if (square.centre.x > 0) square.rooms = ["hall"];
    game.setRoomViews(["foyer"], { players: "everyone" });
    const sphere = lay(game, "sphere", at(3, 3)); // 8 m, so well into the foyer
    const wall = game.newRegion("wall", RuleSet.named("d20"), "Wall", "#00ff00");
    wall.where = { ...wall.where, path: [at(-3, 3), at(3, 3)].map(({ centre }) => centre.clone()) };
    game.putRegion(wall);
    const painted = game.newRegion("painted", RuleSet.named("d20"), "Web", "#0000ff");
    painted.where = { ...painted.where, squares: new Set([at(-1, 5), at(1, 5)]) };
    game.putRegion(painted);
    const far = lay(game, "sphere", at(9, 3), { radius: 1 });
    const { regions } = game.copyForPlayers();
    assert.deepEqual(regions!.map(({ id }) => id), [sphere.id, wall.id, painted.id], `not ${far.id}, which is all in the hall`);
    for (const { kind, squares: seen, anchor, path, aim } of regions!) {
      assert.deepEqual([kind, anchor, aim, path], ["painted", undefined, undefined, []], "nothing says where it comes from");
      assert.ok(seen.length > 0 && seen.every(([x]) => x < 0));
    }
    assert.equal(regions![2].sizes.up, 4, "a painting keeps its height");
  } finally {
    for (const [square, rooms] of were) square.rooms = rooms;
  }
});

/** Where each region is held. */
const held = (game: Game) => game.regions.map(({ where }) => place(where.anchor!.square));

test("a region that a token carries goes where it goes, and comes back with it", () => {
  const game = new Game(squares);
  const token = game.add(details, at(-1, 3));
  const area = lay(game, "sphere", at(5, 5)).clone();
  Object.assign(area, { owner: token.id, isCarried: true });
  game.putRegion(area);
  assert.deepEqual(held(game), [place(at(-1, 3))], "it goes to the token");
  game.move(token, at(-1, 9));
  assert.deepEqual(held(game), [place(at(-1, 9))]);
  const redder = game.regions[0].clone();
  redder.color = "#aa0000";
  game.putRegion(redder);
  game.undoMove(token); // from before the change of colour
  assert.deepEqual(held(game), [place(at(-1, 3))]);
  game.undo();
  assert.deepEqual([game.regions[0].color, ...held(game)], ["#ff0000", place(at(-1, 3))], "the one put back is where the token is now");
  game.undo();
  assert.deepEqual(held(game), [place(at(5, 5))], "and back to where it was before it was carried");
});

test("what a token carries leaves the board with it, and is saved with it", () => {
  const game = new Game(squares);
  const token = game.add(details, at(-1, 3));
  const area = lay(game, "sphere", at(-1, 3)), other = lay(game, "cube", at(5, 5));
  Object.assign(area, { owner: token.id, isCarried: true });
  game.remove(token);
  assert.deepEqual(game.regions.map(({ id }) => id), [other.id]);
  game.undo();
  assert.deepEqual(game.regions.map(({ id }) => id), [area.id, other.id]);
  const twin = new Game(squares);
  twin.match(JSON.parse(JSON.stringify(game.copy())));
  twin.move(twin.tokens[0], at(-1, 9));
  assert.equal(held(twin)[0], place(at(-1, 9)));
});

test("a carried region never gives away a token that the players can't see", () => {
  const game = new Game(squares);
  const [hero, lurker] = [game.add(details, at(-1, 3)), game.add({ ...details, isPlayer: false, hidden: true }, at(1, 3))];
  game.setRoomViews(["foyer"], { players: "everyone" });
  for (const token of [hero, lurker]) {
    const area = lay(game, "sphere", token.square);
    Object.assign(area, { owner: token.id, isCarried: true });
  }
  const seen = () => game.copyForPlayers().regions!.map(({ owner }) => owner);
  assert.deepEqual(seen(), [hero.id], "though the other reaches squares that they can see");
  game.edit(lurker, { hidden: false });
  assert.deepEqual(seen(), [hero.id, lurker.id]);
  game.edit(lurker, { hidden: true });
  assert.deepEqual(seen(), [hero.id]);
});

test("in the players' window, a region stays with its token until that has gone from sight", () => {
  const game = new Game(squares), players = new Game(squares);
  const token = game.add(details, at(-1, 3));
  Object.assign(lay(game, "sphere", token.square), { owner: token.id, isCarried: true });
  game.setRoomViews(["foyer"], { players: "everyone" });
  players.match(game.copyForPlayers());
  game.edit(token, { hidden: true });
  players.match(game.copyForPlayers(), new Set([token.id]));
  assert.equal(players.regions.length, 1);
  players.drop(players.tokens[0]);
  assert.equal(players.regions.length, 0);
});

test("a region that isn't carried stays when its owner moves, and becomes the GM's when they go", () => {
  const game = new Game(squares);
  const token = game.add(details, at(-1, 3)), area = lay(game, "sphere", at(-1, 3));
  const web = lay(game, "sphere", at(5, 5)).clone();
  web.owner = token.id;
  game.putRegion(web);
  Object.assign(area, { owner: token.id, isCarried: true });
  const owners = () => game.regions.map(({ id, owner }) => [id, owner]);
  game.move(token, at(-1, 9));
  assert.deepEqual(held(game), [place(at(-1, 9)), place(at(5, 5))]);
  game.remove(token);
  assert.deepEqual([owners(), held(game)], [[[web.id, undefined]], [place(at(5, 5))]]);
  game.undo();
  assert.deepEqual(owners(), [[area.id, token.id], [web.id, token.id]], "both are theirs again");
});

test("players see a region whose owner is hidden, without being told that it has one", () => {
  const game = new Game(squares);
  const lurker = game.add({ ...details, isPlayer: false, hidden: true }, at(1, 3));
  lay(game, "sphere", at(-1, 3)).owner = lurker.id;
  game.setRoomViews(["foyer"], { players: "everyone" });
  const seen = () => game.copyForPlayers().regions!.map(({ kind, owner }) => [kind, owner]);
  assert.deepEqual(seen(), [["sphere", undefined]]);
  game.edit(lurker, { hidden: false });
  assert.deepEqual(seen(), [["sphere", lurker.id]]);
});

test("how far a region moved is kept and undone with it, and isn't told to the players", () => {
  const game = new Game(squares);
  game.setRoomViews(["foyer"], { players: "everyone" });
  const moved = lay(game, "sphere", at(-1, 3)).clone();
  moved.moveTo(at(-1, 9), at(-1, 9).centre);
  moved.lastMove = moved.distanceFrom(game.regions[0], game.rules);
  game.putRegion(moved);
  const twin = new Game(squares);
  twin.match(JSON.parse(JSON.stringify(game.copy())));
  assert.equal(twin.regions[0].lastMove, 3);
  assert.equal(game.copyForPlayers().regions![0].lastMove, undefined);
  game.undo();
  assert.equal(game.regions[0].lastMove, undefined);
});

test("a region held where there is no square is seen only by those who see the nearest one", () => {
  const game = new Game(squares), taken = [...squares.squares, ...squares.leftOut].map(({ centre }) => centre);
  // A place with nobody able to stand in it, and a square beside it.
  const beside = squares.squares.find(({ centre: { x, y, z } }) => z === 0 && !taken.some((c) => Math.hypot(c.x - x - 2, c.y - y) < 1.5))!;
  const region = game.newRegion("sphere", RuleSet.named("d20"), "Blast", "#ff0000");
  region.moveTo(beside, beside.centre.clone().setX(beside.centre.x + 2));
  game.putRegion(region);
  assert.equal(region.where.anchor!.foot.x, beside.centre.x + 2);
  game.setRoomViews(["foyer"], { players: "everyone" });
  assert.equal(game.copyForPlayers().regions![0].kind, "sphere");
  const twin = new Game(squares);
  twin.match(JSON.parse(JSON.stringify(game.copy())));
  assert.deepEqual(twin.regions[0].where.anchor!.foot.toArray(), region.where.anchor!.foot.toArray());
  const { rooms } = beside;
  try {
    beside.rooms = ["hall"];
    assert.equal(game.copyForPlayers().regions![0].kind, "painted", "only what it reaches");
  } finally {
    beside.rooms = rooms;
  }
});
