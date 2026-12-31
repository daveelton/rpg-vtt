import type { BoardPose } from "../board/BoardView.ts";
import type { GameCopy } from "../game/Game.ts";
import { Region } from "../regions/Region.ts";
import { MapList, type MapChoice } from "../scene/MapList.ts";

/** A game put away: the state of play, and where the GM was looking. */
export interface SavedGame {
  version: 1;
  savedAt: string;
  map: MapChoice;
  game: GameCopy;
  pose: BoardPose;
}

/** Keeps one game for each map in the browser, and turns games into files and back. */
export class SavedGames {
  private static readonly LAST = "rpg-vtt last map";

  private static keyFor(map: MapChoice): string {
    return `rpg-vtt game ${MapList.key(map)}`;
  }

  static keep(saved: SavedGame): void {
    localStorage.setItem(SavedGames.keyFor(saved.map), JSON.stringify(saved));
    localStorage.setItem(SavedGames.LAST, MapList.key(saved.map));
  }

  /** The game kept for a map. One that can't be read is put aside instead of being written over. */
  static find(map: MapChoice): SavedGame | undefined {
    const key = SavedGames.keyFor(map), text = localStorage.getItem(key);
    if (text === null) return undefined;
    try {
      return SavedGames.read(text);
    } catch {
      localStorage.setItem(`${key} (unreadable)`, text);
      return undefined;
    }
  }

  static forget(map: MapChoice): void {
    localStorage.removeItem(SavedGames.keyFor(map));
  }

  /** The map that was open last, or the first there is. */
  static lastMap(maps: readonly MapChoice[]): MapChoice {
    const last = localStorage.getItem(SavedGames.LAST);
    return maps.find((map) => MapList.key(map) === last) ?? maps[0];
  }

  /** Reads a saved game from text, and makes sure that it is one. */
  static read(text: string): SavedGame {
    const isPlace = (p: unknown) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
    let saved: SavedGame;
    try {
      saved = JSON.parse(text);
    } catch {
      throw new Error("that file isn’t a saved game");
    }
    const game = saved?.game;
    if (saved?.version !== 1) throw new Error("that file isn’t a saved game, or comes from a newer version");
    const good = typeof saved.map?.folder === "string"
      && Array.isArray(game?.tokens) && game.tokens.every((t) => Number.isInteger(t?.id) && typeof t.details?.name === "string" && isPlace(t.at))
      && Array.isArray(game.hardGround) && game.hardGround.every(isPlace)
      && (game.regions === undefined || (Array.isArray(game.regions) && game.regions.every(Region.isCopy)))
      && Number.isFinite(game.usualRanges?.move) && Number.isFinite(game.usualRanges?.run)
      && typeof game.rules === "object" && typeof game.rooms === "object"
      && [saved.pose?.position, saved.pose?.target].every(isPlace);
    if (!good) throw new Error("that saved game is damaged");
    return saved;
  }

  /** Hands a game to the browser to download, named after its map and the time. */
  static download(saved: SavedGame): void {
    const when = new Date(saved.savedAt);
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}${pad(when.getMinutes())}`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(saved, null, 1)], { type: "application/json" }));
    link.download = `${saved.map.title} ${stamp}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }
}
