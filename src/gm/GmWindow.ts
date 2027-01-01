import type { Vector3 } from "three";
import { Game, type Change } from "../game/Game.ts";
import type { Options } from "../game/Options.ts";
import type { Door } from "../game/Door.ts";
import type { Token } from "../game/Token.ts";
import { MapList, type MapChoice } from "../scene/MapList.ts";
import type { Region } from "../regions/Region.ts";
import type { Marker } from "../scene/Marker.ts";
import type { Square } from "../squares/SquareMap.ts";
import { BoardView, type BoardPose, type Spot } from "../board/BoardView.ts";
import { MapFiles } from "../import/MapFiles.ts";
import { AddMap } from "./AddMap.ts";
import { Html } from "../page/Html.ts";
import { GamePanel } from "./panels/GamePanel.ts";
import { RoomsPanel } from "./panels/RoomsPanel.ts";
import { TokensPanel } from "./panels/TokensPanel.ts";
import { SideTabs } from "./panels/SideTabs.ts";
import { TopTabs } from "./panels/TopTabs.ts";
import { DoorsView } from "../board/DoorsView.ts";
import { MarkersView } from "../board/MarkersView.ts";
import { OutlinesView } from "../board/OutlinesView.ts";
import { RegionsView } from "../board/RegionsView.ts";
import { SquaresView } from "../board/SquaresView.ts";
import { SavedGames, type SavedGame } from "./SavedGames.ts";
import { Party } from "./Party.ts";
import { StarterTokens } from "./StarterTokens.ts";
import { TokensView } from "../board/TokensView.ts";
import { ChallengesView } from "../board/ChallengesView.ts";
import { WaysView } from "../board/WaysView.ts";
import { PlayersFeed } from "./PlayersFeed.ts";
import { RegionTool } from "./RegionTool.ts";
import { Settings } from "../settings/Settings.ts";
import { SettingsPanel } from "./panels/SettingsPanel.ts";

/** The GM's page. Turns clicks into moves in the game, and shows what they would do. */
export class GmWindow {
  private readonly board = new BoardView();
  private readonly players = new PlayersFeed(this.board);
  private readonly ways = new WaysView();
  private readonly challenges = new ChallengesView();
  private readonly status = document.querySelector<HTMLOutputElement>("#status")!;
  private readonly mapChoice = document.querySelector<HTMLSelectElement>("#map")!;
  /** Only for the user's own maps. */
  private readonly removeButton = document.querySelector<HTMLElement>("#remove")!;
  private readonly undoButton = document.querySelector<HTMLButtonElement>("#undo")!;
  private readonly showChallenges = document.querySelector<HTMLInputElement>("#show-challenges")!;
  private readonly showLost = document.querySelector<HTMLInputElement>("#show-lost")!;
  private readonly marking = document.querySelector<HTMLInputElement>("#marking")!;
  private readonly asPlayers = document.querySelector<HTMLInputElement>("#as-players")!;
  private readonly side = new SideTabs(document.querySelector<HTMLElement>("#panels")!, () => this.refresh());
  private readonly topDown = document.querySelector<HTMLInputElement>("#top-down")!;
  private readonly cut = document.querySelector<HTMLInputElement>("#cut")!;
  private maps: readonly MapChoice[] = [];
  /** The map whose game is being kept. None while one is being opened. */
  private map?: MapChoice;
  private saving?: ReturnType<typeof setTimeout>;
  private readonly tabs = new TopTabs(document.querySelector<HTMLElement>("#tabs")!);
  private readonly gamePanel = new GamePanel(TopTabs.page("Session"), () => this.tabs.choose("Session"), {
    save: () => SavedGames.download(this.saved!),
    open: (text) => this.openFile(text),
    restart: () => this.restart(),
  });
  private game?: Game;
  private squares?: SquaresView;
  private tokens?: TokensView;
  private doors?: DoorsView;
  /** Shows where the rooms out of the GM's view are, and which of them the players can see. */
  private outlines?: OutlinesView;
  private readonly settings = new Settings();
  private regions?: RegionTool;
  private tokensPanel?: TokensPanel;
  private roomsPanel?: RoomsPanel;
  /** The map's suggestions for tokens. */
  private markersView?: MarkersView;
  /** What the token in hand could do. Nothing, when none is picked up. */
  /** The token moved last, to say how far it went. */
  private lastMover?: Token;
  private inHand?: Options;
  /** Where the pointer was last, while painting. */
  private strokeAt = { x: 0, y: 0 };
  /** Which squares are in view just now. */
  private isSquareShown: (square: Square) => boolean = () => true;
  /** The room pointed at in the list, which the board then picks out. */
  private listedRoom?: string;
  /** What the rooms under the pointer are called. */
  private pointedRooms = "";
  /** Whether the next square clicked gets a new token. */
  private placing = false;

  async start(): Promise<void> {
    document.body.prepend(this.board.canvas);
    new SettingsPanel(TopTabs.page("Settings"), this.settings);
    this.listen();
    await this.listMaps();
    const adding = new AddMap({ maps: () => this.maps, added: (folder) => void this.openAdded(folder), openGame: (text) => this.openFile(text) });
    document.querySelector("#add")!.addEventListener("click", () => adding.choose());
    this.removeButton.append(Html.askingTwice("Remove this map", "Remove it and its game?", () => void this.removeMap()));
    this.mapChoice.addEventListener("change", () => void this.open(this.maps[this.mapChoice.selectedIndex]));
    await this.open(SavedGames.lastMap(this.maps));
  }

  private async listMaps(): Promise<void> {
    this.maps = await MapList.fetch();
    this.mapChoice.replaceChildren(...this.maps.map((map) => new Option(map.title)));
  }

  /** Opens a map just added. If it took the place of another, the game goes on with it. */
  private async openAdded(folder: string): Promise<void> {
    await this.listMaps();
    await this.open(this.maps.find((map) => map.folder === folder)!);
  }

  private async removeMap(): Promise<void> {
    const map = this.map!;
    try {
      await MapList.remove(map);
    } catch (error) {
      this.status.textContent = `Couldn’t remove it: ${(error as Error).message}`;
      return;
    }
    this.map = undefined; // so that its game isn't kept again on the way out
    SavedGames.forget(map);
    await this.listMaps();
    await this.open(this.maps[0]);
  }

  /** Opens a map with the game given, or the one kept for it, or a new one. */
  private async open(map: MapChoice, given?: SavedGame): Promise<void> {
    this.save();
    this.map = undefined;
    this.mapChoice.selectedIndex = this.maps.indexOf(map);
    this.mapChoice.disabled = true;
    this.removeButton.hidden = true;
    this.gamePanel.follow(undefined);
    this.pickUp(undefined);
    this.status.textContent = "Loading…";
    try {
      const place = await MapList.open(map, (title, done, all) => {
        this.status.textContent = `Loading ${title} (${done + 1} of ${all}). The page can’t respond until it’s done.`;
      });
      // The players' window reads them too. Nothing is lost if it can't be done: they are found again.
      if (place.hasNewSquares) await MapList.keepSquares(map, MapFiles.zip(place.keepSquares())).catch(() => undefined);
      const markers = await MapList.markers(map, place);
      const game = new Game(place.squares, place.doors.map(({ door }) => door));
      this.game = game;
      this.board.show(place);
      this.squares = new SquaresView(place.squares);
      this.squares.rebuild(this.showLost.checked);
      this.regions = new RegionTool(this.settings, game, () => place.squares.squares.filter(this.isSquareShown), () => this.asPlayers.checked,
        () => { this.placing = this.marking.checked = false; this.pickUp(undefined); }, () => this.describe());
      this.tokens = new TokensView(game, this.board, undefined, (paint, { id }) => this.regions!.view.shading.mark(paint, id));
      this.regions.view.whereIs = (id) => this.tokens!.glidingAt(id);
      this.tokens.onStep = () => this.regions!.view.draw();
      this.doors = new DoorsView(game, place.doors, this.board);
      this.markersView = new MarkersView(markers, this.board);
      this.outlines = new OutlinesView(place);
      place.axes.add(this.squares.group, this.tokens.group, this.ways.group, this.challenges.group, this.outlines.group, this.markersView.group, this.doors.group, this.regions.view.group);
      const saved = given ?? SavedGames.find(map);
      const displaced = saved ? game.match(saved.game) : [];
      if (saved && !Party.isKnown) Party.keep(game.tokens);
      if (saved) this.settings.takeOver(game.rules, game.usualRanges);
      game.setRules(this.settings.rules);
      game.setUsualRanges(this.settings.ranges);
      if (!saved) {
        game.markRoughGround();
        new StarterTokens(place.squares, game.rules).addTo(game, Party.members, markers.find(({ isStart }) => isStart)?.square, markers.every(({ isStart }) => isStart));
      }
      this.squares.hatch(game.hardGround);
      this.gamePanel.follow(map.title);
      if (displaced.length > 0) {
        const names = displaced.map(({ details }) => details.name).join(", ");
        this.gamePanel.tell(`The map has changed since this was saved. Moved to the nearest square: ${names}.`);
      }
      this.tokensPanel = new TokensPanel(game, place.titles, () => this.startPlacing(), markers, (marker) => this.useMarker(marker), () => this.refresh(), (token) => {
        this.side.choose("Regions");
        this.regions!.surround(token);
      });
      this.listedRoom = undefined;
      this.pointedRooms = "";
      const roomsPanel = new RoomsPanel(game, place.titles, (room) => { this.listedRoom = room; this.lightRooms(); });
      this.roomsPanel = roomsPanel;
      this.board.watchRooms((rooms) => {
        roomsPanel.mark(rooms);
        this.pointedRooms = place.titles.size > 1 ? rooms.map((room) => place.titles.get(room)).join(" and ") : "";
        this.nameRooms();
      });
      this.side.fill({ Tokens: this.tokensPanel.element, Regions: this.regions.panel.element, Rooms: this.roomsPanel.element });
      game.watch((change) => this.follow(change));
      this.regions.followGame();
      this.setCutRange(place.squares.squares);
      if (saved) this.lookAs(saved.pose);
      this.refresh();
      this.describe();
      this.players.open(map, game);
      this.map = map;
      this.removeButton.hidden = !MapList.isOwn(map);
      this.saveSoon();
    } catch (error) {
      this.status.textContent = `Something went wrong: ${(error as Error).message}`;
    } finally {
      this.mapChoice.disabled = false;
    }
  }

  /** The game as it stands, ready to be put away. */
  private get saved(): SavedGame | undefined {
    if (!this.map || !this.game) return undefined;
    return { version: 1, savedAt: new Date().toISOString(), map: this.map, game: this.game.copy(), pose: this.board.pose };
  }

  /** Keeps the game shortly, once things have stopped changing for a moment. */
  private saveSoon(): void {
    clearTimeout(this.saving);
    this.saving = setTimeout(() => this.save(), 400);
  }

  private save(): void {
    clearTimeout(this.saving);
    const { saved } = this;
    if (!saved) return;
    try {
      SavedGames.keep(saved);
    } catch {
      this.gamePanel.tell("This browser won’t keep the game. Save it to a file before you close the window.");
    }
  }

  private openFile(text: string): void {
    try {
      const saved = SavedGames.read(text);
      const map = this.maps.find((m) => MapList.key(m) === MapList.key(saved.map));
      if (!map) throw new Error(`there is no map called “${saved.map.title}” here`);
      void this.open(map, saved);
    } catch (error) {
      this.gamePanel.tell(`Couldn’t open it: ${(error as Error).message}.`);
    }
  }

  private restart(): void {
    const map = this.map!;
    this.map = undefined; // so that the old game isn't kept again on the way out
    SavedGames.forget(map);
    void this.open(map);
  }

  /** Looks where the GM was looking when a game was put away, and sets the controls to match. */
  private lookAs(pose: BoardPose): void {
    this.topDown.checked = pose.fromAbove;
    if (pose.cut !== null) this.cut.value = String(pose.cut);
    this.board.lookAs(pose, false);
  }

  private listen(): void {
    this.players.onWatched = () => this.describe();
    this.board.watchPointer(() => this.squares?.targets ?? [], () => this.drawSquares());
    this.board.zoomsTo = this.settings.zoomsTo;
    this.settings.watch(() => {
      this.board.zoomsTo = this.settings.zoomsTo;
      this.regions?.followSettings();
      this.game?.setRules(this.settings.rules);
      this.game?.setUsualRanges(this.settings.ranges);
    });
    this.board.watchPose(() => this.saveSoon());
    addEventListener("pagehide", () => this.save());
    const { canvas } = this.board;
    let down = { x: 0, y: 0 };
    canvas.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY };
      if (this.regions?.isPainting && e.button === 0) this.placeRegion(e, "press");
    });
    addEventListener("pointerup", () => this.regions?.endStroke());
    canvas.addEventListener("click", (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4) this.click(e); // else the end of a drag
    });
    canvas.addEventListener("pointermove", (e) => {
      if (this.regions?.isPainting) this.placeRegion(e, "move");
      else if (e.buttons === 0) this.pointAt(e);
    });
    canvas.addEventListener("pointerleave", () => { this.doors?.point(undefined); this.describe(); });
    addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== "checkbox" && e.target.type !== "range") return; // typing
      if (e.key === "Escape") this.letGo();
      if (e.key === "Enter" && this.regions?.isPlacing) { e.preventDefault(); this.regions.finish(); } // and not whatever button was last clicked
      if (e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey) { e.preventDefault(); this.undo(); }
    });
    this.asPlayers.addEventListener("change", () => { this.pickUp(undefined); this.refresh(); });
    document.querySelector("#centre")!.addEventListener("click", () => this.players.centre());
    document.querySelector("#snap")!.addEventListener("click", () => this.players.snap());
    document.querySelector("#open-players")!.addEventListener("click", () => open("/players.html", "rpg-vtt players"));
    this.undoButton.addEventListener("click", () => this.undo());
    this.marking.addEventListener("change", () => { this.regions?.letGo(); this.placing = false; this.pickUp(undefined); });
    this.showChallenges.addEventListener("change", () => this.refresh());
    this.showLost.addEventListener("change", () => { this.squares?.rebuild(this.showLost.checked); this.refresh(); });
    this.topDown.addEventListener("change", () => this.board.lookFromAbove(this.topDown.checked));
    this.cut.addEventListener("input", () => { this.board.cutAbove(this.cutHeight); this.refresh(); });
  }

  private squareAt(spot: Spot): Square | undefined {
    return this.board.hit(spot, this.squares!.targets)?.object.userData.square;
  }

  /**
   * The square under the pointer, and the point in it. beside: or a place where nobody can stand,
   * such as under a column, with the square next to it.
   */
  private groundAt(e: MouseEvent, beside: boolean): { square: Square; place: Vector3 } | undefined {
    const hit = this.board.hit(e, this.squares!.targets);
    if (hit) return { square: hit.object.userData.square, place: hit.place };
    const thing = beside ? this.board.roomAt(e) : undefined, squares = this.game!.squares.squares.filter(this.isSquareShown);
    if (!thing || squares.length === 0) return undefined;
    const square = squares.reduce((best, s) => (s.centre.distanceTo(thing) < best.centre.distanceTo(thing) ? s : best));
    const place = this.board.onLevel(e, square.centre.z), far = this.game!.squares.squareSize * 1.5;
    return place && Math.abs(place.x - square.centre.x) < far && Math.abs(place.y - square.centre.y) < far ? { square, place } : undefined;
  }

  /** Lets the region in hand follow the pointer, or fixes it there. */
  private placeRegion(e: MouseEvent, what: "move" | "press" | "click"): void {
    if (this.regions!.isStroking && what === "move") {
      // The pointer may have come a long way since it was last heard of, so paint all along the line.
      const { x, y } = this.strokeAt, steps = Math.ceil(Math.hypot(e.clientX - x, e.clientY - y) / 10);
      for (let i = 1; i < steps; i++) {
        const passed = this.squareAt({ clientX: x + ((e.clientX - x) * i) / steps, clientY: y + ((e.clientY - y) * i) / steps });
        if (passed) this.regions!.stroke(passed);
      }
    }
    this.strokeAt = { x: e.clientX, y: e.clientY };
    const regions = this.regions!, hit = this.groundAt(e, !regions.isPainting);
    this.board.canvas.style.cursor = hit ? "pointer" : "";
    if (!hit) return;
    const { square } = hit;
    if (regions.isPainting) {
      if (what === "press") regions.startStroke(square);
      if (what === "move") regions.stroke(square);
    } else if (what === "click") regions.click(square, hit.place);
    else regions.point(square, hit.place);
  }

  private click(e: MouseEvent): void {
    if (this.regions?.isPlacing) return this.placeRegion(e, "click");
    const { token, square, marker, door, region } = this.under(e);
    if (marker) this.useMarker(marker);
    else if (door) this.game!.toggleDoor(door);
    else if (this.marking.checked) {
      if (square) this.game!.toggleHardGround(square);
    } else if (this.placing) {
      if (square) this.placeNew(square);
    } else if (token) {
      this.pickUp(token === this.inHand?.token ? undefined : token);
      this.side.choose("Tokens");
      this.tokensPanel!.reveal(token);
    } else if (square && this.inHand) {
      const { token: mover } = this.inHand;
      this.pickUp(undefined); // let go, so that a stray click can't move it again
      this.game!.move(mover, square);
    } else if (region) {
      this.side.choose("Regions");
      this.regions!.pick(region);
    }
  }

  private startPlacing(): void {
    this.regions?.letGo();
    this.marking.checked = false;
    this.placing = true;
    this.pickUp(undefined);
  }

  /** Like one from a marker, it starts hidden. It is shown once it is said to be a player's. */
  private placeNew(square: Square): void {
    this.placing = false;
    const token = this.game!.add({ name: this.game!.freeName("New token"), color: this.nextColor(), isPlayer: false, hidden: true }, square);
    this.side.choose("Tokens");
    this.tokensPanel!.show(token, true);
  }

  /** Makes a token from a marker, as often as is wanted. It starts hidden, as the players shouldn't learn of it by accident. A starting place brings the players there instead. */
  private useMarker({ name, square, isStart }: Marker): void {
    if (isStart) {
      this.pickUp(undefined);
      this.game!.gather(this.game!.tokens.filter(({ details }) => details.isPlayer), square);
      return;
    }
    this.game!.add({ name: this.game!.freeName(name), color: this.nextColor(), isPlayer: false, hidden: true }, square);
  }

  private nextColor(): string {
    const colors = ["#c8322b", "#2f6fd0", "#e0a21b", "#2f9e5b", "#7a5aa6", "#d9629b", "#4b4f57", "#1f8f99"];
    const used = this.game!.tokens.map((t) => t.details.color);
    return colors.find((c) => !used.includes(c)) ?? colors[used.length % colors.length];
  }

  /** Puts down whatever is going on: a token in hand, placing, or marking. */
  private letGo(): void {
    this.regions?.letGo();
    this.placing = false;
    this.marking.checked = false;
    this.pickUp(undefined);
  }

  private pickUp(token: Token | undefined): void {
    this.inHand = token && this.game!.optionsFor(token);
    this.squares?.shade(this.inHand);
    this.describe();
  }

  private undo(): void {
    if (this.regions?.isPlacing) return this.regions.stepBack();
    this.pickUp(undefined);
    this.game?.undo();
  }

  /** Metres above the floor where the rooms are cut away. Infinity at the end of the slider. */
  private get cutHeight(): number {
    return this.cut.value === this.cut.max ? Infinity : this.cut.valueAsNumber;
  }

  /** Lets the slider run from just over a figure's head to above the highest square, for whatever scene this is. */
  private setCutRange(squares: readonly Square[]): void {
    this.cut.max = String(Math.ceil(Math.max(...squares.map((s) => s.spot.z))) + 3);
    this.cut.value = this.cut.max;
    this.board.cutAbove(Infinity);
  }

  private follow(change: Change): void {
    this.saveSoon();
    if (change.kind === "added" || change.kind === "removed" || change.kind === "edited") Party.keep(this.game!.tokens);
    if (change.kind === "moved") {
      this.lastMover = change.token;
      this.regions!.forgetMover();
    }
    if (change.kind === "removed" && change.token === this.inHand?.token) this.inHand = undefined;
    if (change.kind === "ground") this.squares!.hatch(this.game!.hardGround);
    if (change.kind === "regions" || "token" in change) this.regions!.followGame(); // which a token may carry
    if (change.kind === "visibility" || "token" in change) this.roomsPanel!.refresh(); // which tokens are in each room, and hidden
    if (!["ground", "doors", "regions"].includes(change.kind)) this.tokensPanel!.refresh();
    this.refresh();
  }

  /** After any change in the game, or in what is on show. */
  private refresh(): void {
    const height = this.cutHeight;
    document.querySelector("#cut-height")!.textContent = Number.isFinite(height) ? `${height.toFixed(1)} m` : "nothing";
    const { game } = this, asPlayers = this.asPlayers.checked;
    if (game) {
      const inView = (rooms: readonly string[]) => (asPlayers ? game.playersSeeAny(rooms) : game.gmSeesAny(rooms));
      const isShown = (token: Token) => token.square.spot.z < height && (asPlayers ? game.playersSee(token) : inView(token.square.rooms));
      this.isSquareShown = (square) => square.spot.z < height && inView(square.rooms);
      this.squares!.filter(this.isSquareShown);
      this.regions!.draw();
      this.challenges.show(this.showChallenges.checked ? game.squares.squares.filter(this.isSquareShown) : [], game.rules, game.squares.squareSize);
      this.tokens!.filter(isShown);
      this.doors!.filter((door, z) => z < height && inView(door.rooms));
      // Names show on the board while they are in view in the list. Each gives way to a token standing on it.
      this.markersView!.filter((marker) => {
        const { square } = marker;
        return !asPlayers && this.side.chosen === "Tokens" && this.tokensPanel!.isListed(marker) && square.spot.z < height && inView(square.rooms)
          && game.tokensOn(square).length === 0;
      });
      this.tokens!.fade((token) => !game.playersSee(token));
      this.lightRooms();
      if (this.inHand && !isShown(this.inHand.token)) this.inHand = undefined; // out of sight, so not in hand
    }
    this.pickUp(this.inHand?.token);
  }

  /**
   * Draws the rooms the players can see bright, and the rest dark. Out of the GM's view, their outlines are red or grey.
   * A room pointed at in the list is drawn the other way, so that it can be found, or as a ghost if it is out of view.
   */
  private lightRooms(): void {
    const { game } = this, asPlayers = this.asPlayers.checked;
    if (!game) return;
    const inView = (rooms: readonly string[]) => (asPlayers ? game.playersSeeAny(rooms) : game.gmSeesAny(rooms));
    const isBright = (rooms: readonly string[]) => rooms.some((room) => game.playersSeeAny([room]) !== (room === this.listedRoom));
    this.outlines!.show((rooms) => (asPlayers || inView(rooms) ? "none" : game.playersSeeAny(rooms) ? "seen" : "unseen"));
    this.board.lightRooms((rooms) => {
      if (inView(rooms)) return isBright(rooms) ? "plain" : "dark";
      return this.listedRoom !== undefined && rooms.includes(this.listedRoom) ? "ghost" : "gone";
    });
  }

  private under(e: MouseEvent): { token?: Token; square?: Square; marker?: Marker; door?: Door; region?: Region } {
    if (!this.squares || !this.tokens) return {};
    const onlySquares = this.marking.checked || this.placing;
    if (onlySquares) return { square: this.board.under(e, this.squares.targets)?.userData.square };
    // Markers can only be clicked with nothing in hand, or they would get in the way of choosing a square.
    const marker = this.inHand ? undefined : this.board.under(e, this.markersView!.targets)?.userData.marker;
    if (marker) return { marker };
    // Nor can doors, and a token in a doorway comes before the door.
    const door = this.inHand || this.board.under(e, this.tokens.bodies) ? undefined : this.board.inSight(e, this.doors!.targets)?.userData.door;
    if (door) return { door };
    const thing = this.board.under(e, [...this.tokens.bodies, ...this.squares.targets]);
    const token = thing && TokensView.tokenOf(thing);
    if (token) return { token };
    // A name can be clicked too, but not while choosing where to go: it may be hiding the square.
    const label = this.inHand ? undefined : this.board.under(e, this.tokens.labels);
    if (label) return { token: TokensView.tokenOf(label) };
    // Regions come last, as so much can be inside them.
    const region = this.inHand ? undefined : RegionsView.meant(this.board.allUnder(e, this.regions!.view.targets));
    return { square: thing?.userData.square, region };
  }

  private pointAt(e: MouseEvent): void {
    if (this.regions?.isPlacing) return this.placeRegion(e, "move");
    const { token, square, marker, door, region } = this.under(e);
    this.doors?.point(door);
    this.board.canvas.style.cursor = token || marker || door || region || (square && (this.inHand || this.placing || this.marking.checked)) ? "pointer" : "";
    this.describe(token ? undefined : square);
    if (region) this.status.textContent = this.regions!.adviceOn(region);
    if (door) this.status.textContent = `${door.title}: ${this.game!.isOpen(door) ? "open. Click to shut it." : "shut. Click to open it."}`;
    if (region || door) this.nameRooms();
  }

  /** Says above the advice which room the pointer is on, as its row in the list may be out of sight. Not while a move or a region is being chosen. */
  private nameRooms(): void {
    this.status.querySelector(".room")?.remove();
    if (this.pointedRooms && !this.inHand && !this.regions?.isPlacing) this.status.prepend(Html.make("div", { className: "room" }, this.pointedRooms));
  }

  /** Draws the squares while the pointer is on the map or one is to be chosen, and otherwise leaves the map clear. */
  private drawSquares(): void {
    if (this.squares) {
      this.squares.isDrawn = this.board.isPointedAt || !!this.inHand || this.placing || this.marking.checked || this.showLost.checked
        || !!this.regions?.isPlacing;
    }
    this.board.draw();
  }

  /** Shows the ways to a square and what they cost, or else what to do next. */
  private describe(over?: Square): void {
    const last = this.regions?.lastStep ?? this.game?.lastDone;
    this.undoButton.disabled = !last;
    this.undoButton.textContent = last ? `Undo ${last}` : "Undo";
    const options = this.inHand;
    const to = options && over !== options.token.square ? over : undefined;
    const lines = this.ways.show(options, to);
    this.players.hold(options?.token, to);
    this.board.leaveDrag(this.regions?.isPainting ?? false);
    this.drawSquares();
    if (!options) {
      this.status.textContent = !this.game ? ""
        : this.regions?.isPlacing ? this.regions.advice
        : this.placing ? "Click a square for the new token, or press Escape."
        : this.marking.checked ? "Click squares that are hard going, such as mud or rubble, to mark them or clear them. Press Escape when done."
        : (this.asPlayers.checked || this.players.isWatched) && !this.game.squares.squares.some((s) => this.game!.playersSeeAny(s.rooms))
          ? "The players can’t see anything yet. Tick a room’s “Player view”."
        : this.asPlayers.checked ? "This is what the players see. Untick “See as players” to go back to your own view."
        : "Click a token or a region to pick it up, or a door to open it. Drag to turn, right-drag to move, scroll to zoom.";
      const mover = this.lastMover, region = this.regions?.lastMoved;
      const moved = region ?? (mover?.lastMoved && this.game?.tokens.includes(mover) ? `${mover.details.name} last moved ${mover.lastMoved}.` : undefined);
      if (moved && !this.regions?.isPlacing) this.status.prepend(WaysView.line(undefined, moved)); // while placing, what to do next matters more
      if (this.showChallenges.checked && this.game) {
        this.status.append(WaysView.line(ChallengesView.COLOR, "a climb or a squeeze between two squares"));
      }
      this.nameRooms();
      return;
    }
    const { name } = options.token.details, { move, run } = options.ranges;
    if (!to) {
      this.status.replaceChildren(
        WaysView.line(undefined, `${name}: click a square to go there, or press Escape to let go.`),
        WaysView.line("#35d07f", `move ${move}`), WaysView.line("#4d9dff", `run ${run}`),
        ...(options.token.lastMoved ? [WaysView.line(undefined, `Last moved: ${options.token.lastMoved}`)] : []));
      return;
    }
    const range = options.rangeOf(to);
    const reach = options.isBehindDoor(to) ? "A shut door is in the way. Click to put it there anyway."
      : lines.length === 0 ? "No way there. Click to put it there anyway."
      : range === "move" ? "Within its move." : range === "run" ? "Within its run." : "Further than it can run. Click to go anyway.";
    this.status.replaceChildren(...lines, WaysView.line(undefined, reach));
  }
}
