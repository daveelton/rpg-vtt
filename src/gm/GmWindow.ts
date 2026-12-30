import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Game, type Change } from "../game/Game.ts";
import type { Options } from "../game/Options.ts";
import type { Token } from "../game/Token.ts";
import { SceneModel } from "../scene/SceneModel.ts";
import type { Challenge, Routes, Square } from "../squares/SquareMap.ts";
import { BoardView } from "./BoardView.ts";
import { Html } from "./panels/Html.ts";
import { RoomsPanel } from "./panels/RoomsPanel.ts";
import { RulesPanel } from "./panels/RulesPanel.ts";
import { TokensPanel } from "./panels/TokensPanel.ts";
import { PathView } from "./PathView.ts";
import { SquaresView } from "./SquaresView.ts";
import { StarterTokens } from "./StarterTokens.ts";
import { TokensView } from "./TokensView.ts";

/** One line of maps.json. */
interface MapChoice { title: string; folder: string; rooms?: string[] }

/** The GM's page. Turns clicks into moves in the game, and shows what they would do. */
export class GmWindow {
  private static readonly EASY = "#ffd34d";
  private static readonly HARD = "#ff6a1f";

  private readonly board = new BoardView();
  private readonly easyPath = new PathView(GmWindow.EASY, 4, 1);
  private readonly hardPath = new PathView(GmWindow.HARD, 11, 0); // wide enough to show either side of the easy way
  private readonly status = document.querySelector<HTMLOutputElement>("#status")!;
  private readonly mapChoice = document.querySelector<HTMLSelectElement>("#map")!;
  private readonly undoButton = document.querySelector<HTMLButtonElement>("#undo")!;
  private readonly marking = document.querySelector<HTMLInputElement>("#marking")!;
  private readonly asPlayers = document.querySelector<HTMLInputElement>("#as-players")!;
  private readonly panels = document.querySelector<HTMLElement>("#panels")!;
  private readonly topDown = document.querySelector<HTMLInputElement>("#top-down")!;
  private readonly cut = document.querySelector<HTMLInputElement>("#cut")!;
  private game?: Game;
  private squares?: SquaresView;
  private tokens?: TokensView;
  private tokensPanel?: TokensPanel;
  private roomsPanel?: RoomsPanel;
  /** What the token in hand could do. Nothing, when none is picked up. */
  private inHand?: Options;
  /** Whether the next square clicked gets a new token. */
  private placing = false;

  async start(): Promise<void> {
    document.body.prepend(this.board.canvas);
    this.listen();
    const maps: MapChoice[] = await (await fetch("/maps.json")).json();
    this.mapChoice.append(...maps.map((map) => new Option(map.title)));
    this.mapChoice.addEventListener("change", () => void this.open(maps[this.mapChoice.selectedIndex]));
    await this.open(maps[0]);
  }

  private async open({ folder, rooms }: MapChoice): Promise<void> {
    this.status.textContent = "Loading and finding squares…";
    this.mapChoice.disabled = true;
    this.pickUp(undefined);
    try {
      const place = await SceneModel.load(new GLTFLoader(), async (path) => {
        const answer = await fetch(`/${folder}/${path}`);
        if (!answer.ok) throw new Error(`couldn't read ${folder}/${path}`);
        return answer.arrayBuffer();
      }, rooms);
      const game = new Game(place.squares);
      this.game = game;
      this.squares = new SquaresView(place.squares);
      this.squares.rebuild(false);
      this.tokens = new TokensView(game, this.board);
      this.board.show(place);
      place.axes.add(this.squares.group, this.tokens.group, this.hardPath.group, this.easyPath.group);
      new StarterTokens(place.squares, game.rules).addTo(game);
      this.tokensPanel = new TokensPanel(game, () => this.startPlacing());
      const rules = new RulesPanel(game, (on) => { this.squares!.rebuild(on); this.refresh(); });
      this.roomsPanel = new RoomsPanel(game, place.titles);
      this.panels.replaceChildren(this.tokensPanel.element, this.roomsPanel.element, rules.element);
      game.watch((change) => this.follow(change));
      this.setCutRange(place.squares.squares);
      this.refresh();
      this.describe();
    } catch (error) {
      this.status.textContent = `Something went wrong: ${(error as Error).message}`;
    } finally {
      this.mapChoice.disabled = false;
    }
  }

  private listen(): void {
    const { canvas } = this.board;
    let down = { x: 0, y: 0 };
    canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener("click", (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 4) this.click(e); // else the end of a drag
    });
    canvas.addEventListener("pointermove", (e) => { if (e.buttons === 0) this.pointAt(e); });
    canvas.addEventListener("pointerleave", () => this.describe());
    addEventListener("keydown", (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== "checkbox" && e.target.type !== "range") return; // typing
      if (e.key === "Escape") this.letGo();
      if (e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey) { e.preventDefault(); this.undo(); }
    });
    this.asPlayers.addEventListener("change", () => { this.pickUp(undefined); this.refresh(); });
    this.undoButton.addEventListener("click", () => this.undo());
    this.marking.addEventListener("change", () => { this.placing = false; this.pickUp(undefined); });
    this.topDown.addEventListener("change", () => this.board.lookFromAbove(this.topDown.checked));
    this.cut.addEventListener("input", () => { this.board.cutAbove(this.cutHeight); this.refresh(); });
  }

  private click(e: MouseEvent): void {
    const { token, square } = this.under(e);
    if (this.marking.checked) {
      if (square) this.game!.toggleHardGround(square);
    } else if (this.placing) {
      if (square) this.placeNew(square);
    } else if (token) this.pickUp(token === this.inHand?.token ? undefined : token);
    else if (square && this.inHand) {
      const { token: mover } = this.inHand;
      this.pickUp(undefined); // let go, so that a stray click can't move it again
      this.game!.move(mover, square);
    }
  }

  private startPlacing(): void {
    this.marking.checked = false;
    this.placing = true;
    this.pickUp(undefined);
  }

  private placeNew(square: Square): void {
    this.placing = false;
    const colors = ["#c8322b", "#2f6fd0", "#e0a21b", "#2f9e5b", "#7a5aa6", "#d9629b", "#4b4f57", "#1f8f99"];
    const used = this.game!.tokens.map((t) => t.details.color);
    const color = colors.find((c) => !used.includes(c)) ?? colors[used.length % colors.length];
    const token = this.game!.add({ name: "New token", color, isPlayer: false }, square);
    this.tokensPanel!.show(token, true);
  }

  /** Puts down whatever is going on: a token in hand, placing, or marking. */
  private letGo(): void {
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
    if (change.kind === "removed" && change.token === this.inHand?.token) this.inHand = undefined;
    if (change.kind === "ground") this.squares!.hatch(this.game!.hardGround);
    if (change.kind === "visibility") this.roomsPanel!.refresh();
    if (change.kind !== "ground") this.tokensPanel!.refresh();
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
      this.squares!.filter((square) => square.spot.z < height && inView(square.rooms));
      this.tokens!.filter(isShown);
      this.tokens!.fade((token) => !game.playersSee(token));
      this.board.lightRooms((rooms) => (!inView(rooms) ? "gone" : game.playersSeeAny(rooms) ? "plain" : "dark"));
      if (this.inHand && !isShown(this.inHand.token)) this.inHand = undefined; // out of sight, so not in hand
    }
    const last = this.game?.lastDone;
    this.undoButton.disabled = !last;
    this.undoButton.textContent = last ? `Undo ${last}` : "Undo";
    this.pickUp(this.inHand?.token);
  }

  private under(e: MouseEvent): { token?: Token; square?: Square } {
    if (!this.squares || !this.tokens) return {};
    const onlySquares = this.marking.checked || this.placing;
    if (onlySquares) return { square: this.board.under(e, this.squares.targets)?.userData.square };
    const thing = this.board.under(e, [...this.tokens.bodies, ...this.squares.targets]);
    const token = thing && TokensView.tokenOf(thing);
    if (token) return { token };
    // A name can be clicked too, but not while choosing where to go: it may be hiding the square.
    const label = this.inHand ? undefined : this.board.under(e, this.tokens.labels);
    return label ? { token: TokensView.tokenOf(label) } : { square: thing?.userData.square };
  }

  private pointAt(e: MouseEvent): void {
    const { token, square } = this.under(e);
    this.board.canvas.style.cursor = token || (square && (this.inHand || this.placing || this.marking.checked)) ? "pointer" : "";
    this.describe(token ? undefined : square);
  }

  /** Shows the ways to a square and what they cost, or else what to do next. */
  private describe(over?: Square): void {
    const options = this.inHand;
    const to = options && over !== options.token.square ? over : undefined;
    const showHard = options && to && options.hasShortcut(to);
    this.easyPath.show(options && to ? options.easy.pathTo(to) : []);
    this.hardPath.show(showHard ? options.any.pathTo(to) : []);
    this.board.draw();
    if (!options) {
      this.status.textContent = !this.game ? ""
        : this.placing ? "Click a square for the new token, or press Escape."
        : this.marking.checked ? "Click squares to mark them as challenging, or to clear them. Press Escape when done."
        : this.asPlayers.checked && !this.game.squares.squares.some((s) => this.game!.playersSeeAny(s.rooms))
          ? "The players can’t see anything yet. Tick a room’s “Player view”."
        : this.asPlayers.checked ? "This is what the players see. Untick “See as players” to go back to your own view."
        : "Click a token to pick it up. Drag to turn, right-drag to move, scroll to zoom.";
      return;
    }
    const { name } = options.token.details, { move, run } = options.ranges;
    if (!to) {
      this.status.replaceChildren(
        GmWindow.line(undefined, `${name}: click a square to go there, or press Escape to let go.`),
        GmWindow.line("#35d07f", `move ${move}`), GmWindow.line("#4d9dff", `run ${run}`));
      return;
    }
    const ways: [Routes, string][] = [[options.easy, GmWindow.EASY]];
    if (showHard) ways.push([options.any, GmWindow.HARD]);
    const lines = ways.filter(([routes]) => routes.distanceTo(to) !== undefined).map(([routes, color]) => {
      const line = GmWindow.line(color, GmWindow.costOf(routes, to));
      if (ways.length > 1 && routes === options.chosen(to)) {
        line.style.fontWeight = "600";
        line.append(` (${name} goes this way)`);
      }
      return line;
    });
    const range = options.rangeOf(to);
    const reach = lines.length === 0 ? "No way there. Click to put it there anyway."
      : range === "move" ? "Within its move." : range === "run" ? "Within its run." : "Further than it can run. Click to go anyway.";
    this.status.replaceChildren(...lines, GmWindow.line(undefined, reach));
  }

  private static costOf(routes: Routes, to: Square): string {
    const squares = routes.distanceTo(to)!, challenges = routes.challengesTo(to);
    const count = `${squares} square${squares === 1 ? "" : "s"}`;
    if (challenges.length === 0) return count;
    const names = challenges.map(({ kind, metres }: Challenge) => (kind === "ground" ? "marked" : `${metres.toFixed(1)} m ${kind}`));
    return `${count}, ${challenges.length} challenging (${names.join(", ")}): uses ${routes.costTo(to)}`;
  }

  private static line(color: string | undefined, text: string): HTMLDivElement {
    if (!color) return Html.make("div", {}, text);
    const key = Html.make("span", { className: "key" });
    key.style.background = color;
    return Html.make("div", {}, key, ` ${text}`);
  }
}
