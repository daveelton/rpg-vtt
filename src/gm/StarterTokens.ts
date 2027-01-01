import { Cluster } from "../game/Cluster.ts";
import type { Game } from "../game/Game.ts";
import type { TokenDetails } from "../game/Token.ts";
import { Routes, SquareMap, type CountingRules, type Square } from "../squares/SquareMap.ts";

/** The tokens a new game starts with: the players together in one place, and perhaps two guards further in. */
export class StarterTokens {
  private static readonly OTHERS: TokenDetails[] = [
    { name: "Guard 1", color: "#4b4f57", isPlayer: false, hidden: true, run: 9 },
    { name: "Guard 2", color: "#7a5aa6", isPlayer: false, hidden: true, run: 9 },
  ];
  /** Squares that can all be walked between, clear in the middle and on the level of most of them. */
  private readonly ground: Square[];

  constructor(map: SquareMap, rules: CountingRules) {
    const [main = []] = SquareMap.groups(map.squares, (way) => !Routes.isChallenging(way, rules));
    const levels = main.map((s) => Math.round(s.spot.z * 10));
    const usual = levels.toSorted((a, b) => levels.filter((l) => l === b).length - levels.filter((l) => l === a).length)[0];
    this.ground = main.filter((s, i) => levels[i] === usual && s.spot.distanceTo(s.centre) < 0.01);
  }

  /**
   * start: where the map has the players start. Without one, they start at the front.
   * withOthers: whether to add the guards too. A map with markers has a cast of its own.
   */
  addTo(game: Game, players: readonly TokenDetails[], start: Square | undefined, withOthers: boolean): void {
    const mean = (pick: (s: Square) => number) => this.ground.reduce((sum, s) => sum + pick(s), 0) / this.ground.length;
    const [x, y] = [mean((s) => s.centre.x), mean((s) => s.centre.y)];
    const front = Math.min(...this.ground.map((s) => s.centre.y));
    const middle = start ?? this.nearest(x, front)[0] ?? game.squares.squares[0];
    const places = middle ? new Cluster(game, middle).places(players.length) : [];
    players.forEach((details, i) => { if (places[i]) game.add(details, places[i]); });
    if (withOthers) this.place(game, StarterTokens.OTHERS, x, (front + y) / 2);
    game.forgetPast();
  }

  private nearest(x: number, y: number): Square[] {
    const far = ({ centre }: Square) => Math.hypot(centre.x - x, centre.y - y);
    return this.ground.toSorted((a, b) => far(a) - far(b));
  }

  private place(game: Game, tokens: readonly TokenDetails[], x: number, y: number): void {
    const nearest = this.nearest(x, y);
    for (const details of tokens) {
      // With a square or more between them, so that they are easy to tell apart.
      const clear = nearest.find((s) => game.tokens.every((t) => t.square.centre.distanceTo(s.centre) > 1.9 * game.squares.squareSize));
      if (clear) game.add(details, clear);
    }
  }
}
