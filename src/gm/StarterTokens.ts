import type { Game } from "../game/Game.ts";
import type { TokenDetails } from "../game/Token.ts";
import { Routes, SquareMap, type CountingRules, type Square } from "../squares/SquareMap.ts";

/** Four tokens to play with until the GM can add their own: two at the front of the map, two further in. */
export class StarterTokens {
  private static readonly PLAYERS: TokenDetails[] = [
    { name: "Player 1", color: "#c8322b", isPlayer: true, move: 6, run: 12 },
    { name: "Player 2", color: "#2f6fd0", isPlayer: true, move: 5, run: 8 },
  ];
  private static readonly OTHERS: TokenDetails[] = [
    { name: "Guard 1", color: "#4b4f57", isPlayer: false, move: 6, run: 9 },
    { name: "Guard 2", color: "#7a5aa6", isPlayer: false, move: 6, run: 9 },
  ];
  /** Squares that can all be walked between, clear in the middle and on the level of most of them. */
  private readonly ground: Square[];

  constructor(map: SquareMap, rules: CountingRules) {
    const [main = []] = SquareMap.groups(map.squares, (way) => !Routes.isChallenging(way, rules));
    const levels = main.map((s) => Math.round(s.spot.z * 10));
    const usual = levels.toSorted((a, b) => levels.filter((l) => l === b).length - levels.filter((l) => l === a).length)[0];
    this.ground = main.filter((s, i) => levels[i] === usual && s.spot.distanceTo(s.centre) < 0.01);
  }

  addTo(game: Game): void {
    const mean = (pick: (s: Square) => number) => this.ground.reduce((sum, s) => sum + pick(s), 0) / this.ground.length;
    const [x, y] = [mean((s) => s.centre.x), mean((s) => s.centre.y)];
    const front = Math.min(...this.ground.map((s) => s.centre.y));
    this.place(game, StarterTokens.PLAYERS, x, front);
    this.place(game, StarterTokens.OTHERS, x, (front + y) / 2);
  }

  private place(game: Game, tokens: readonly TokenDetails[], x: number, y: number): void {
    const nearest = this.ground.toSorted((a, b) =>
      Math.hypot(a.centre.x - x, a.centre.y - y) - Math.hypot(b.centre.x - x, b.centre.y - y));
    for (const details of tokens) {
      // With a square or more between them, so that they are easy to tell apart.
      const clear = nearest.find((s) => game.tokens.every((t) => t.square.centre.distanceTo(s.centre) > 1.9 * game.squares.squareSize));
      if (clear) game.add(details, clear);
    }
  }
}
