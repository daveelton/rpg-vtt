import assert from "node:assert/strict";
import { test } from "node:test";
import { Game } from "../game/Game.ts";
import { PlayersFeed } from "../gm/PlayersFeed.ts";
import type { BoardView } from "../board/BoardView.ts";
import { SquareMap } from "../squares/SquareMap.ts";
import { PlayersLink, type FromPlayers, type ToPlayers } from "./PlayersLink.ts";

/** GM's windows with these maps open, and a count of what is said to the players while something is done. */
async function heard(folders: string[], act: (link: PlayersLink<FromPlayers, ToPlayers>) => void): Promise<ToPlayers[]> {
  const all: ToPlayers[] = [], feeds = folders.map(() => new PlayersFeed({} as BoardView));
  const players = new PlayersLink<FromPlayers, ToPlayers>("players", (message) => { if (all.push(message) > 50) close(); });
  const close = () => { players.close(); for (const feed of feeds) feed.close(); };
  feeds.forEach((feed, i) => feed.open({ folder: folders[i], title: folders[i] }, new Game(new SquareMap(2, [], []), [])));
  await new Promise((done) => setTimeout(done, 60));
  all.length = 0;
  act(players);
  await new Promise((done) => setTimeout(done, 100));
  close();
  return all;
}

test("GM's windows don't answer each other", async () => {
  assert.equal((await heard(["inn", "inn", "inn"], () => {})).length, 0);
});

test("a players' window that has just opened hears from every GM's window, once each", async () => {
  const all = await heard(["inn", "cave"], (link) => link.send({ kind: "hello" }));
  assert.deepEqual(all.map((message) => message.kind === "board" && message.map.folder).toSorted(), ["cave", "inn"]);
});

test("one that has loaded a map hears only about that map, or it would go to and fro between two for ever", async () => {
  const all = await heard(["inn", "cave"], (link) => link.send({ kind: "hello", map: { folder: "inn", title: "inn" } }));
  assert.deepEqual(all.map((message) => message.kind === "board" && message.map.folder), ["inn"]);
});
