import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Game, type Options } from "../game/Game.ts";
import type { Token } from "../game/Token.ts";
import type { FootPath } from "../room/FootPath.ts";
import { SceneModel } from "../scene/SceneModel.ts";
import type { Routes, Square } from "../squares/SquareMap.ts";
import { BoardView } from "./BoardView.ts";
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
  private readonly leftOut = document.querySelector<HTMLInputElement>("#left-out")!;
  private readonly topDown = document.querySelector<HTMLInputElement>("#top-down")!;
  private readonly cut = document.querySelector<HTMLInputElement>("#cut")!;
  private readonly squeeze = document.querySelector<HTMLInputElement>("#squeeze")!;
  private game?: Game;
  private squares?: SquaresView;
  private tokens?: TokensView;
  /** What the token in hand could do. Nothing, when none is picked up. */
  private inHand?: Options;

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
      this.squares.rebuild(this.leftOut.checked);
      this.tokens = new TokensView(game, this.board);
      this.board.show(place);
      place.axes.add(this.squares.group, this.tokens.group, this.hardPath.group, this.easyPath.group);
      this.setSqueeze();
      new StarterTokens(place.squares, game.rules).addTo(game);
      game.watch(() => this.refresh());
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
      if (e.key === "Escape") this.pickUp(undefined);
      if (e.key.toLowerCase() === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey) { e.preventDefault(); this.undo(); }
    });
    this.undoButton.addEventListener("click", () => this.undo());
    this.leftOut.addEventListener("change", () => { this.squares?.rebuild(this.leftOut.checked); this.refresh(); });
    this.topDown.addEventListener("change", () => this.board.lookFromAbove(this.topDown.checked));
    this.cut.addEventListener("input", () => { this.board.cutAbove(this.cutHeight); this.refresh(); });
    this.squeeze.addEventListener("input", () => this.setSqueeze());
  }

  private click(e: MouseEvent): void {
    const { token, square } = this.under(e);
    if (token) this.pickUp(token === this.inHand?.token ? undefined : token);
    else if (square && this.inHand) {
      const { token: mover } = this.inHand;
      this.pickUp(undefined); // let go, so that a stray click can't move it again
      this.game!.move(mover, square);
    }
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

  private setSqueeze(): void {
    const width = this.squeeze.valueAsNumber;
    document.querySelector("#squeeze-width")!.textContent = `${width.toFixed(2)} m`;
    this.game?.setRules({ squeezeBelow: width });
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

  /** After any change in the game, or in what is on show. */
  private refresh(): void {
    const height = this.cutHeight;
    document.querySelector("#cut-height")!.textContent = Number.isFinite(height) ? `${height.toFixed(1)} m` : "nothing";
    this.squares?.filter((square) => square.spot.z < height);
    this.tokens?.filter((token) => token.square.spot.z < height);
    this.undoButton.disabled = !this.game?.canUndo;
    this.pickUp(this.inHand?.token);
  }

  private under(e: MouseEvent): { token?: Token; square?: Square } {
    if (!this.squares || !this.tokens) return {};
    const thing = this.board.under(e, [...this.tokens.bodies, ...this.squares.targets]);
    const token = thing && TokensView.tokenOf(thing);
    if (token) return { token };
    // A name can be clicked too, but not while choosing where to go: it may be hiding the square.
    const label = this.inHand ? undefined : this.board.under(e, this.tokens.labels);
    return label ? { token: TokensView.tokenOf(label) } : { square: thing?.userData.square };
  }

  private pointAt(e: MouseEvent): void {
    const { token, square } = this.under(e);
    this.board.canvas.style.cursor = token || (square && this.inHand) ? "pointer" : "";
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
      this.status.textContent = this.game ? "Click a token to pick it up. Drag to turn, right-drag to move, scroll to zoom." : "";
      return;
    }
    const { name, move, run } = options.token.details;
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
    const names = challenges.map((way: FootPath) => (way.climb > 0 ? `${way.climb.toFixed(1)} m climb` : `${way.width.toFixed(1)} m squeeze`));
    return `${count}, ${challenges.length} challenging (${names.join(", ")}): uses ${routes.costTo(to)}`;
  }

  private static line(color: string | undefined, text: string): HTMLDivElement {
    const line = document.createElement("div");
    if (color) {
      const key = document.createElement("span");
      key.className = "key";
      key.style.background = color;
      line.append(key, " ");
    }
    line.append(text);
    return line;
  }
}
