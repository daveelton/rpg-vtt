import { Routes, USUAL_RULES, type CountingRules, type Square, type SquareMap } from "../squares/SquareMap.ts";
import { Token, type TokenDetails } from "./Token.ts";

/** Which of a token's two ranges a square is in. */
export type Range = "move" | "run" | "beyond";

/** Something that has changed in the game. path: the squares passed through, both ends included. */
export type Change =
  | { kind: "added"; token: Token }
  | { kind: "moved"; token: Token; path: readonly Square[] }
  | { kind: "rules" };

/**
 * Everything a token could do from where it stands. Ranges are a guide: they are
 * shown, and nothing is refused.
 */
export class Options {
  readonly token: Token;
  readonly easy: Routes;
  /** Ways that may include challenging moves. */
  readonly any: Routes;

  constructor(token: Token, rules: CountingRules) {
    this.token = token;
    this.easy = new Routes(token.square, rules, true);
    this.any = new Routes(token.square, rules);
  }

  rangeOf(square: Square): Range {
    const cost = this.any.costTo(square);
    return cost <= this.token.details.move ? "move" : cost <= this.token.details.run ? "run" : "beyond";
  }

  /** Whether a challenging way there is worth offering beside the easy one. */
  hasShortcut(square: Square): boolean {
    return this.any.beats(this.easy, square);
  }

  /** The way the token takes: the easy one if it can be done at a run, or else the cheaper. */
  chosen(square: Square): Routes {
    return this.easy.costTo(square) <= this.token.details.run || !this.hasShortcut(square) ? this.easy : this.any;
  }
}

/**
 * The state of play: who is where, and the rules in force. Everything that changes
 * it goes through here, and whoever is watching is told. It knows nothing of the page
 * or of how things are drawn, so that it can be saved, and shared with other windows.
 */
export class Game {
  readonly squares: SquareMap;
  readonly tokens: Token[] = [];
  private currentRules: CountingRules = USUAL_RULES;
  private readonly watchers: ((change: Change) => void)[] = [];
  private readonly moves: { token: Token; path: readonly Square[] }[] = [];

  constructor(squares: SquareMap) {
    this.squares = squares;
  }

  watch(watcher: (change: Change) => void): void {
    this.watchers.push(watcher);
  }

  private tell(change: Change): void {
    for (const watcher of this.watchers) watcher(change);
  }

  get rules(): CountingRules {
    return this.currentRules;
  }

  setRules(rules: Partial<CountingRules>): void {
    this.currentRules = { ...this.currentRules, ...rules };
    this.tell({ kind: "rules" });
  }

  add(details: TokenDetails, square: Square): Token {
    const token = new Token(details, square);
    this.tokens.push(token);
    this.tell({ kind: "added", token });
    return token;
  }

  optionsFor(token: Token): Options {
    return new Options(token, this.currentRules);
  }

  tokensOn(square: Square): Token[] {
    return this.tokens.filter((token) => token.square === square);
  }

  /** Moves a token anywhere on the board. Never refused, however far, or even with no way there. */
  move(token: Token, to: Square): void {
    if (to === token.square) return;
    const way = this.optionsFor(token).chosen(to).pathTo(to);
    const path = way.length > 0 ? way : [token.square, to];
    this.moves.push({ token, path });
    this.put(token, path);
  }

  get canUndo(): boolean {
    return this.moves.length > 0;
  }

  /** Takes back the last move, whoever made it. */
  undo(): void {
    const last = this.moves.pop();
    if (last) this.put(last.token, last.path.toReversed());
  }

  private put(token: Token, path: readonly Square[]): void {
    token.square = path.at(-1)!;
    this.tell({ kind: "moved", token, path });
  }
}
