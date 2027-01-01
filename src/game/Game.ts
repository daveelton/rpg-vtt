import { Region, type RegionCopy } from "../regions/Region.ts";
import type { RegionKind, RuleSet } from "../regions/RuleSet.ts";
import { USUAL_RULES, type CountingRules, type Place, type Square, type SquareMap } from "../squares/SquareMap.ts";
import { Cluster } from "./Cluster.ts";
import { Options } from "./Options.ts";
import { Door } from "./Door.ts";
import { Token, type Moved, type Ranges, type TokenDetails } from "./Token.ts";

/** Something that has changed in the game. path: the squares passed through, both ends included. */
export type Change =
  | { kind: "added" | "removed" | "edited"; token: Token }
  | { kind: "moved"; token: Token; path: readonly Square[] }
  | { kind: "rules" | "ground" | "visibility" | "doors" | "regions" };

/** Who may see a room: everyone, or the players named. */
export type Audience = "everyone" | readonly string[];

/** What is on show in a room. */
export interface RoomView {
  /** Whether it is in the GM's own view. */
  gm: boolean;
  players: Audience;
}

/** A game written down, with no links to anything else, so that it can be saved or sent. */
export interface GameCopy {
  tokens: { id: number; details: TokenDetails; at: Place; lastMove?: Moved }[];
  rules: CountingRules;
  usualRanges: Ranges;
  hardGround: Place[];
  /** The doors that are open, by id. The others are shut. Older games don't say. */
  openDoors?: string[];
  /** Older games don't say. */
  regions?: RegionCopy[];
  /** tokens: in older games, whether the players saw the tokens in a room that aren't run by players. */
  rooms: Record<string, RoomView & { tokens?: boolean }>;
  /** Whether each token alone says if it is hidden. Older games don't say. */
  isHiddenByToken?: boolean;
}

/**
 * The state of play: who is where, and the rules in force. Everything that changes
 * it goes through here, and whoever is watching is told. It knows nothing of the page
 * or of how things are drawn, so that it can be saved, and shared with other windows.
 */
export class Game {
  readonly squares: SquareMap;
  readonly doors: readonly Door[];
  private readonly open = new Set<Door>();
  private readonly inPlay: Token[] = [];
  private lastId = 0;
  private readonly hard = new Set<Square>();
  private readonly laid: Region[] = [];
  private lastRegionId = 0;
  private readonly roomViews = new Map<string, RoomView>();
  private currentRules: CountingRules = USUAL_RULES;
  private currentRanges: Ranges = { move: 6, run: 12 };
  private readonly watchers: ((change: Change) => void)[] = [];
  /** How to take back each thing done, latest last. */
  private readonly done: { what: string; undo: () => void; /** Whose move it was. */ mover?: Token }[] = [];

  /** Every door starts shut. */
  constructor(squares: SquareMap, doors: readonly Door[] = []) {
    this.squares = squares;
    this.doors = doors;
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

  /** In the GM's window these follow the settings, which hold for every map. */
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

  /** Marks what is plainly rough on the map, to start a new game with. The GM can clear any of it. */
  markRoughGround(): void {
    for (const square of this.squares.squares) if (square.isRough) this.hard.add(square);
    this.tell({ kind: "ground" });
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

  // ---- Doors ----

  isOpen(door: Door): boolean {
    return this.open.has(door);
  }

  /** Opens a door, or shuts it. What can be seen is another matter: that is up to the GM. */
  toggleDoor(door: Door): void {
    const toggle = () => {
      if (!this.open.delete(door)) this.open.add(door);
      this.tell({ kind: "doors" });
    };
    this.done.push({ what: "door", undo: toggle });
    toggle();
  }

  // ---- Tokens ----

  get tokens(): readonly Token[] {
    return this.inPlay;
  }

  tokensOn(square: Square): Token[] {
    return this.inPlay.filter((token) => token.square === square);
  }

  /** The name given, or with a number after it if a token in play has it already. */
  freeName(name: string): string {
    return Game.firstFree(name, this.inPlay.map(({ details }) => details));
  }

  private static firstFree(name: string, others: readonly { name: string }[]): string {
    const taken = new Set(others.map((other) => other.name));
    let free = name;
    for (let n = 2; taken.has(free); n++) free = `${name} ${n}`;
    return free;
  }

  add(details: TokenDetails, square: Square): Token {
    const token = new Token(1 + Math.max(0, ...this.inPlay.map(({ id }) => id), this.lastId), details, square);
    this.lastId = token.id;
    this.done.push({ what: "add", undo: () => this.take(token) });
    this.put(token, this.inPlay.length);
    return token;
  }

  remove(token: Token): void {
    const place = this.inPlay.indexOf(token);
    if (place < 0) return;
    const owned = this.laid.map((region, at) => ({ region, at })).filter(({ region: { owner } }) => owner === token.id);
    this.done.push({ what: "remove", undo: () => {
      this.put(token, place);
      for (const { region, at } of owned) this.lay(region, at);
    } });
    this.takeWithCarried(token);
    for (const { region } of owned) if (!region.isCarried) this.lay(Object.assign(region.clone(), { owner: undefined })); // the GM's now
  }

  private put(token: Token, place: number): void {
    this.inPlay.splice(place, 0, token);
    this.tell({ kind: "added", token });
  }

  private takeWithCarried(token: Token): void {
    for (const region of this.carriedBy(token)) this.lift(region);
    this.take(token);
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
    return new Options(token, this.rangesOf(token), this.currentRules, this.hard, Door.barred(this.doors.filter((door) => !this.open.has(door))));
  }

  /** Moves a token anywhere on the board. Never refused, however far, or even with no way there. */
  move(token: Token, to: Square): void {
    if (to === token.square) return;
    const routes = this.optionsFor(token).chosen(to), way = routes.pathTo(to);
    const path = way.length > 0 ? way : [token.square, to];
    const before = token.lastMove;
    this.done.push({ what: "move", mover: token, undo: () => {
      token.lastMove = before;
      this.follow(token, path.toReversed());
    } });
    token.lastMove = way.length > 0 ? { squares: routes.distanceTo(to)!, used: routes.costTo(to) } : undefined;
    this.follow(token, path);
  }

  /** Puts several tokens round a place, which is one thing to undo. It isn't a move, so how far they went isn't counted. */
  gather(tokens: readonly Token[], middle: Square): void {
    const others = this.inPlay.filter((token) => !tokens.includes(token)).map(({ square }) => square);
    const places = new Cluster(this, middle, others).places(tokens.length);
    if (tokens.every(({ square }, i) => !places[i] || places[i] === square)) return; // they are there already
    const before = tokens.map(({ square, lastMove }) => ({ square, lastMove }));
    // What they did earlier is no longer the last thing each of them did.
    const moves = this.done.filter(({ mover }) => mover && tokens.includes(mover)).map((move) => ({ move, mover: move.mover }));
    const put = (token: Token, to: Square | undefined, lastMove?: Moved) => {
      token.lastMove = lastMove;
      if (to && to !== token.square) this.follow(token, [token.square, to]);
    };
    for (const { move } of moves) move.mover = undefined;
    this.done.push({ what: "gathering", undo: () => {
      for (const { move, mover } of moves) move.mover = mover;
      tokens.forEach((token, i) => put(token, before[i].square, before[i].lastMove));
    } });
    tokens.forEach((token, i) => put(token, places[i]));
  }

  private follow(token: Token, path: readonly Square[]): void {
    token.square = path.at(-1)!;
    for (const region of this.carriedBy(token)) region.carryTo(token.square);
    this.tell({ kind: "moved", token, path });
  }

  // ---- Regions ----

  /** Those on the board. To change one, put a changed clone in its place. */
  get regions(): readonly Region[] {
    return this.laid;
  }

  /** Makes a region that isn't on the board yet, with the first name that is free. */
  newRegion(kind: RegionKind, rules: RuleSet, name: string, color: string): Region {
    return new Region(kind, rules, Game.firstFree(name, this.laid), color, this.squares.squareSize, ++this.lastRegionId);
  }

  /** The regions that go where a token goes, and leave the board with it. */
  carriedBy({ id }: Token): Region[] {
    return this.laid.filter(({ carrier }) => carrier === id);
  }

  /** Puts a region on the board, in place of the one with its number if there is one. */
  putRegion(region: Region): void {
    const before = this.laid.find(({ id }) => id === region.id);
    if (before && JSON.stringify(before.copy()) === JSON.stringify(region.copy())) return;
    this.done.push(before ? { what: "region change", undo: () => this.lay(before) } : { what: "region", undo: () => this.lift(region) });
    this.lay(region);
  }

  removeRegion(region: Region): void {
    const place = this.laid.findIndex(({ id }) => id === region.id);
    if (place < 0) return;
    const there = this.laid[place];
    this.done.push({ what: "region removal", undo: () => this.lay(there, place) });
    this.lift(there);
  }

  private lay(region: Region, place = this.laid.length): void {
    const known = this.laid.findIndex(({ id }) => id === region.id), carrier = this.inPlay.find(({ id }) => id === region.carrier);
    if (carrier) region.carryTo(carrier.square); // it may have moved since
    this.laid.splice(known < 0 ? place : known, known < 0 ? 0 : 1, region);
    this.tell({ kind: "regions" });
  }

  private lift(region: Region): void {
    this.laid.splice(this.laid.findIndex(({ id }) => id === region.id), 1);
    this.tell({ kind: "regions" });
  }

  // ---- What is on show ----

  /** Until the GM says otherwise, a room is in the GM's view only. */
  roomView(name: string): RoomView {
    return this.roomViews.get(name) ?? { gm: true, players: [] };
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

  /** The tokens that aren't run by players, by room. In a doorway, a room that the players can see comes first. */
  get othersByRoom(): Map<string, Token[]> {
    return Map.groupBy(this.inPlay.filter(({ details }) => !details.isPlayer), ({ square: { rooms } }) => rooms.find((room) => this.isRoomShown(room)) ?? rooms[0]);
  }

  /** Hides several tokens from the players, or shows them. Undoing it puts back whichever were shown and hidden before. */
  hideTokens(tokens: readonly Token[], hidden: boolean): void {
    const changed = tokens.filter(({ details }) => (details.hidden ?? false) !== hidden);
    if (changed.length === 0) return;
    const set = (to: boolean) => { for (const token of changed) this.edit(token, { hidden: to }); };
    this.done.push({ what: hidden ? "hiding" : "showing", undo: () => set(!hidden) });
    set(hidden);
  }

  // The floor between two rooms is seen from either.

  gmSeesAny(rooms: readonly string[]): boolean {
    return rooms.some((room) => this.roomView(room).gm);
  }

  playersSeeAny(rooms: readonly string[], player?: string): boolean {
    return rooms.some((room) => this.isRoomShown(room, player));
  }

  playersSee(token: Token, player?: string): boolean {
    return this.playersSeeAt(token, token.square, player);
  }

  /** Whether the players would see a token if it were on a square. */
  playersSeeAt({ details }: Token, { rooms }: Square, player?: string): boolean {
    return !details.hidden && this.playersSeeAny(rooms, player);
  }

  /** The stretch of a move that the players see: up to where it ends if they see that, or else the first part they see. */
  seenByPlayers(token: Token, path: readonly Square[]): readonly Square[] {
    const seen = path.map((square) => this.playersSeeAt(token, square));
    if (seen.at(-1)) return path.slice(seen.lastIndexOf(false) + 1);
    const start = seen.indexOf(true);
    return start < 0 ? [] : path.slice(start, seen.indexOf(false, start));
  }

  private get squaresSeen(): Square[] {
    return [...this.squares.squares, ...this.squares.leftOut].filter(({ rooms }) => this.playersSeeAny(rooms));
  }

  /**
   * What the players may know of a region: all of it, the part in rooms they can see, or nothing.
   * One that a token carries is seen only when the token is, or it would give the token away.
   */
  seenOfRegion(region: Region, squaresSeen = this.squaresSeen): Region | undefined {
    if (region.carrier !== undefined) {
      const carrier = this.inPlay.find(({ id }) => id === region.carrier);
      return !region.hidden && carrier && this.playersSee(carrier) ? region : undefined;
    }
    return region.hidden ? undefined : region.seenOn(squaresSeen, this.squares);
  }

  /** The regions as the players see them. */
  get regionsSeen(): Region[] {
    const { squaresSeen } = this;
    return this.laid.flatMap((region) => this.seenOfRegion(region, squaresSeen) ?? []);
  }

  // ---- Undo ----

  /** What undo would take back: a move, add, remove, mark or door, or something done to a region. */
  get lastDone(): string | undefined {
    return this.done.at(-1)?.what;
  }

  undo(): void {
    this.done.pop()?.undo();
  }

  /** Whether there is a move of this token's to take back. */
  hasMoved(token: Token): boolean {
    return this.done.some(({ mover }) => mover === token);
  }

  /** Takes back one token's last move, whatever has been done since. */
  undoMove(token: Token): void {
    const last = this.done.findLastIndex(({ mover }) => mover === token);
    if (last >= 0) this.done.splice(last, 1)[0].undo();
  }

  // ---- Copies ----

  copy(): GameCopy {
    return {
      tokens: this.inPlay.map(({ id, details, square, lastMove }) => ({ id, details, at: square.place, lastMove })),
      rules: this.currentRules,
      usualRanges: this.currentRanges,
      hardGround: [...this.hard].map((square) => square.place),
      openDoors: [...this.open].map(({ id }) => id),
      regions: this.laid.map((region) => region.copy()),
      rooms: Object.fromEntries(this.roomViews),
      isHiddenByToken: true,
    };
  }

  /** A copy with nothing in it that the players may not know. */
  copyForPlayers(): GameCopy {
    const { rules, usualRanges } = this.copy();
    const shown = [...this.roomViews.keys()].filter((name) => this.isRoomShown(name));
    return {
      rules, usualRanges,
      tokens: this.inPlay.filter((token) => this.playersSee(token)).map(({ id, detailsForPlayers, square }) => ({ id, details: detailsForPlayers, at: square.place })),
      hardGround: [...this.hard].filter(({ rooms }) => this.playersSeeAny(rooms)).map((square) => square.place),
      openDoors: [...this.open].filter(({ rooms }) => this.playersSeeAny(rooms)).map(({ id }) => id),
      // A name may say too much, and so may an owner that they can't see, or how far it has come.
      regions: this.regionsSeen.map((region) => ({ ...region.copy(), name: "", lastMove: undefined, owner: this.inPlay.find((token) => token.id === region.owner && this.playersSee(token))?.id })),
      rooms: Object.fromEntries(shown.map((name) => [name, { gm: true, players: "everyone" }])),
      isHiddenByToken: true,
    };
  }

  /**
   * Makes this game the same as a copy, telling the watchers of each difference.
   * keep: tokens to leave alone, with what they carry, though the copy doesn't have them.
   * Gives the tokens whose square is no longer there, now on the nearest one.
   */
  match(copy: GameCopy, keep: ReadonlySet<number> = new Set()): Token[] {
    this.currentRules = { ...USUAL_RULES, ...copy.rules };
    this.currentRanges = copy.usualRanges;
    this.hard.clear();
    for (const place of copy.hardGround) this.hard.add(this.squares.nearest(place));
    this.open.clear();
    for (const door of this.doors) if (copy.openDoors?.includes(door.id)) this.open.add(door);
    this.roomViews.clear();
    for (const [name, { gm, players }] of Object.entries(copy.rooms)) this.roomViews.set(name, { gm, players });
    const displaced: Token[] = [];
    for (const token of [...this.inPlay]) {
      const same = copy.tokens.find(({ id }) => id === token.id);
      if (same ? this.squares.nearest(same.at) !== token.square : !keep.has(token.id)) this.take(token);
    }
    copy.tokens.forEach(({ id, details, at, lastMove }, place) => {
      const known = this.inPlay.find((token) => token.id === id);
      if (known) {
        known.lastMove = lastMove;
        if (JSON.stringify(known.details) !== JSON.stringify(details)) this.edit(known, details);
        return;
      }
      const token = new Token(id, details, this.squares.nearest(at));
      token.lastMove = lastMove;
      if (Math.hypot(...token.square.place.map((v, i) => v - at[i])) > 0.3) displaced.push(token);
      this.put(token, Math.min(place, this.inPlay.length));
    });
    // Those that are the same are kept, as finding their squares again takes time.
    const regions = (copy.regions ?? []).map((region) => {
      const known = this.laid.find(({ id }) => id === region.id);
      return known && JSON.stringify(known.copy()) === JSON.stringify(region) ? known : Region.from(region, this.squares);
    });
    const kept = this.laid.filter(({ id, carrier }) => carrier !== undefined && keep.has(carrier) && !regions.some((region) => region.id === id));
    this.laid.splice(0, Infinity, ...regions, ...kept);
    for (const token of this.inPlay) for (const region of this.carriedBy(token)) region.carryTo(token.square);
    // What a room kept from the players in an older game, its tokens do now.
    if (!copy.isHiddenByToken) for (const token of this.inPlay) {
      if (!token.details.isPlayer && !token.square.rooms.some((room) => copy.rooms[room]?.tokens)) this.edit(token, { hidden: true });
    }
    this.lastRegionId = Math.max(this.lastRegionId, ...this.laid.map(({ id }) => id));
    for (const kind of ["rules", "ground", "visibility", "doors", "regions"] as const) this.tell({ kind });
    return displaced;
  }

  /** Shows a move made in another window. The token is put at its start if it isn't in play yet. */
  showMove({ id, details }: Pick<Token, "id" | "details">, path: readonly Square[]): Token {
    let token = this.inPlay.find((t) => t.id === id);
    if (!token) this.put((token = new Token(id, details, path[0])), this.inPlay.length);
    if (path.length > 1) this.follow(token, path);
    return token;
  }

  /** Takes a token off the board without a way back. */
  drop(token: Token): void {
    if (this.inPlay.includes(token)) this.takeWithCarried(token);
  }

  /** Makes what has been done so far the starting point, with nothing before it to take back. */
  forgetPast(): void {
    this.done.length = 0;
  }
}
