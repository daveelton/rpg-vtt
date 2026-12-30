import { USUAL_RULES, type CountingRules, type Square, type SquareMap } from "../squares/SquareMap.ts";
import { Options } from "./Options.ts";
import { Token, type Ranges, type TokenDetails } from "./Token.ts";

/** Something that has changed in the game. path: the squares passed through, both ends included. */
export type Change =
  | { kind: "added" | "removed" | "edited"; token: Token }
  | { kind: "moved"; token: Token; path: readonly Square[] }
  | { kind: "rules" | "ground" | "visibility" };

/** Who may see a room: everyone, or the players named. */
export type Audience = "everyone" | readonly string[];

/** What is on show in a room. */
export interface RoomView {
  /** Whether it is in the GM's own view. */
  gm: boolean;
  players: Audience;
  /** Whether players who can see the room also see the tokens in it that aren't run by players. */
  tokens: boolean;
}

/**
 * The state of play: who is where, and the rules in force. Everything that changes
 * it goes through here, and whoever is watching is told. It knows nothing of the page
 * or of how things are drawn, so that it can be saved, and shared with other windows.
 */
export class Game {
  readonly squares: SquareMap;
  private readonly inPlay: Token[] = [];
  private readonly hard = new Set<Square>();
  private readonly roomViews = new Map<string, RoomView>();
  private currentRules: CountingRules = USUAL_RULES;
  private currentRanges: Ranges = { move: 6, run: 12 };
  private readonly watchers: ((change: Change) => void)[] = [];
  /** How to take back each thing done, latest last. */
  private readonly done: { what: string; undo: () => void }[] = [];

  constructor(squares: SquareMap) {
    this.squares = squares;
  }

  watch(watcher: (change: Change) => void): void {
    this.watchers.push(watcher);
  }

  private tell(change: Change): void {
    for (const watcher of this.watchers) watcher(change);
  }

  // ---- Rules ----

  get rules(): CountingRules {
    return this.currentRules;
  }

  setRules(rules: Partial<CountingRules>): void {
    this.currentRules = { ...this.currentRules, ...rules };
    this.tell({ kind: "rules" });
  }

  /** The ranges of any token that has none of its own. */
  get usualRanges(): Ranges {
    return this.currentRanges;
  }

  setUsualRanges(ranges: Partial<Ranges>): void {
    this.currentRanges = { ...this.currentRanges, ...ranges };
    this.tell({ kind: "rules" });
  }

  /** Squares the GM has marked as challenging to enter. */
  get hardGround(): ReadonlySet<Square> {
    return this.hard;
  }

  /** Marks a square as challenging, or clears the mark. */
  toggleHardGround(square: Square): void {
    const toggle = () => {
      if (!this.hard.delete(square)) this.hard.add(square);
      this.tell({ kind: "ground" });
    };
    this.done.push({ what: "mark", undo: toggle });
    toggle();
  }

  // ---- Tokens ----

  get tokens(): readonly Token[] {
    return this.inPlay;
  }

  tokensOn(square: Square): Token[] {
    return this.inPlay.filter((token) => token.square === square);
  }

  add(details: TokenDetails, square: Square): Token {
    const token = new Token(details, square);
    this.done.push({ what: "add", undo: () => this.take(token) });
    this.put(token, this.inPlay.length);
    return token;
  }

  remove(token: Token): void {
    const place = this.inPlay.indexOf(token);
    if (place < 0) return;
    this.done.push({ what: "remove", undo: () => this.put(token, place) });
    this.take(token);
  }

  private put(token: Token, place: number): void {
    this.inPlay.splice(place, 0, token);
    this.tell({ kind: "added", token });
  }

  private take(token: Token): void {
    this.inPlay.splice(this.inPlay.indexOf(token), 1);
    this.tell({ kind: "removed", token });
  }

  edit(token: Token, details: Partial<TokenDetails>): void {
    token.details = { ...token.details, ...details };
    this.tell({ kind: "edited", token });
  }

  rangesOf({ details }: Token): Ranges {
    const move = details.move ?? this.currentRanges.move;
    return { move, run: Math.max(move, details.run ?? this.currentRanges.run) };
  }

  optionsFor(token: Token): Options {
    return new Options(token, this.rangesOf(token), this.currentRules, this.hard);
  }

  /** Moves a token anywhere on the board. Never refused, however far, or even with no way there. */
  move(token: Token, to: Square): void {
    if (to === token.square) return;
    const way = this.optionsFor(token).chosen(to).pathTo(to);
    const path = way.length > 0 ? way : [token.square, to];
    this.done.push({ what: "move", undo: () => this.follow(token, path.toReversed()) });
    this.follow(token, path);
  }

  private follow(token: Token, path: readonly Square[]): void {
    token.square = path.at(-1)!;
    this.tell({ kind: "moved", token, path });
  }

  // ---- What is on show ----

  /** Until the GM says otherwise, a room is in the GM's view only. */
  roomView(name: string): RoomView {
    return this.roomViews.get(name) ?? { gm: true, players: [], tokens: false };
  }

  setRoomViews(names: Iterable<string>, view: Partial<RoomView>): void {
    for (const name of names) this.roomViews.set(name, { ...this.roomView(name), ...view });
    this.tell({ kind: "visibility" });
  }

  /** Whether everyone may see a room, or one player if one is named. */
  isRoomShown(name: string, player?: string): boolean {
    const { players } = this.roomView(name);
    return players === "everyone" || (player !== undefined && players.includes(player));
  }

  // The floor between two rooms is seen from either.

  gmSeesAny(rooms: readonly string[]): boolean {
    return rooms.some((room) => this.roomView(room).gm);
  }

  playersSeeAny(rooms: readonly string[], player?: string): boolean {
    return rooms.some((room) => this.isRoomShown(room, player));
  }

  playersSee({ details, square }: Token, player?: string): boolean {
    return !details.hidden && square.rooms.some((room) =>
      this.isRoomShown(room, player) && (details.isPlayer || this.roomView(room).tokens));
  }

  // ---- Undo ----

  /** What undo would take back: a move, add, remove or mark. */
  get lastDone(): string | undefined {
    return this.done.at(-1)?.what;
  }

  undo(): void {
    this.done.pop()?.undo();
  }

  /** Makes what has been done so far the starting point, with nothing before it to take back. */
  forgetPast(): void {
    this.done.length = 0;
  }
}
