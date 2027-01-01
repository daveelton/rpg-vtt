import { BoardView, type BoardPose } from "../board/BoardView.ts";
import { DoorsView } from "../board/DoorsView.ts";
import { RegionsView } from "../board/RegionsView.ts";
import { SquaresView } from "../board/SquaresView.ts";
import { TokensView } from "../board/TokensView.ts";
import { WaysView } from "../board/WaysView.ts";
import { Game } from "../game/Game.ts";
import { Settings } from "../settings/Settings.ts";
import { MapList } from "../scene/MapList.ts";
import type { Square } from "../squares/SquareMap.ts";
import { PlayersLink, type FromPlayers, type HeldToken, type ToPlayers } from "./PlayersLink.ts";

/**
 * What the players see, for a TV. It keeps a game of its own that holds only what the
 * GM's window sends. The mouse moves its view, and the GM can snap that to theirs, so
 * it never gives away where the GM is looking.
 */
export class PlayersWindow {
  private readonly board = new BoardView();
  private readonly link = new PlayersLink<FromPlayers, ToPlayers>("players", (message) => void this.hear(message));
  private readonly notice = document.querySelector<HTMLElement>("#notice")!;
  private readonly caption = document.querySelector<HTMLElement>("#caption")!;
  private readonly ways = new WaysView();
  private mapKey?: string;
  private game?: Game;
  private squares?: SquaresView;
  private tokens?: TokensView;
  private doors?: DoorsView;
  private regions?: RegionsView;
  private readonly settings = new Settings();
  private cut = Infinity;
  /** Whether the view is still to be set: to the first rooms shown, unless the GM snaps it first. */
  private isViewUnset = true;
  private held?: HeldToken;
  /** Tokens on their way out of sight. They stay until they get there. */
  private readonly leaving = new Set<number>();
  /** Counts the boards asked for, so that a slow one can't replace a newer one. */
  private opening = 0;

  start(): void {
    document.body.prepend(this.board.canvas);
    addEventListener("dblclick", () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()));
    this.board.zoomsTo = this.settings.zoomsTo;
    this.settings.watch(() => {
      this.board.zoomsTo = this.settings.zoomsTo;
      this.refresh();
    });
    this.board.watchPointer(() => this.squares?.targets ?? [], () => this.showHeld());
    this.link.send({ kind: "hello" });
  }

  private async hear(message: ToPlayers): Promise<void> {
    if (message.kind === "board") return this.openBoard(message);
    if (!this.game) return;
    if (message.kind === "game") {
      this.game.match(message.game, this.leaving);
      this.refresh();
    } else if (message.kind === "moved") {
      const { token, path, leaves } = message;
      if (leaves) this.leaving.add(token.id);
      else this.leaving.delete(token.id);
      const map = this.game.squares;
      const shown = this.game.showMove(token, path.map((place) => map.nearest(place)));
      if (leaves && path.length < 2) this.goneFromSight(shown.id);
    } else if (message.kind === "held") {
      this.held = message.held;
      this.showHeld();
    } else if (message.kind === "centre") {
      const { game } = this;
      this.board.frame((rooms) => game.playersSeeAny(rooms), true);
    } else this.lookAs(message.pose, true);
  }

  private async openBoard(message: Extract<ToPlayers, { kind: "board" }>): Promise<void> {
    const turn = ++this.opening;
    const key = `${MapList.key(message.map)} ${message.map.version ?? ""}`; // a map that was replaced is loaded again
    if (key !== this.mapKey) {
      this.game = undefined;
      this.say("Setting the scene…");
      const place = await MapList.open(message.map);
      if (turn !== this.opening) return;
      this.mapKey = key;
      this.leaving.clear();
      this.squares = new SquaresView(place.squares);
      this.squares.rebuild(false);
      const game = new Game(place.squares, place.doors.map(({ door }) => door));
      this.board.show(place);
      const regions = new RegionsView();
      this.regions = regions;
      this.tokens = new TokensView(game, this.board, PlayersWindow.LABELS, (paint, { id }) => regions.shading.mark(paint, id));
      const { tokens } = this;
      regions.whereIs = (id) => tokens.glidingAt(id);
      tokens.onStep = () => regions.draw();
      this.tokens.onStill = ({ id }) => this.goneFromSight(id);
      this.doors = new DoorsView(game, place.doors, this.board);
      place.axes.add(this.squares.group, this.tokens.group, this.ways.group, this.doors.group, regions.group);
      this.game = game;
      this.link.send({ kind: "hello", map: message.map }); // things may have changed while this was loading
      this.isViewUnset = true;
      this.cut = Infinity;
      this.board.cutAbove(Infinity);
      if (message.pose) this.lookAs(message.pose, false);
    }
    this.held = message.held;
    this.game!.match(message.game, this.leaving);
    this.refresh();
  }

  /** Names are bigger than in the GM's window, to be read across a room. */
  private static readonly LABELS = 0.024;

  private goneFromSight(id: number): void {
    if (!this.leaving.delete(id)) return;
    const token = this.game?.tokens.find((t) => t.id === id);
    if (!token) return;
    this.game!.drop(token);
    this.refresh(); // what it carried goes with it
  }

  private lookAs(pose: BoardPose, smoothly: boolean): void {
    this.isViewUnset = false;
    this.board.lookAs(pose, smoothly);
    const cut = pose.cut ?? Infinity;
    if (cut !== this.cut) {
      this.cut = cut;
      this.refresh();
    }
  }

  private refresh(): void {
    const { game } = this;
    if (!game) return;
    this.squares!.hatch(game.hardGround);
    const isSquareShown = (square: Square) => square.spot.z < this.cut && game.playersSeeAny(square.rooms);
    this.squares!.filter(isSquareShown);
    this.regions!.strength = this.settings.regionStrength;
    this.regions!.show(game.regions, game.squares.squares.filter(isSquareShown));
    this.doors!.filter((door, z) => z < this.cut && game.playersSeeAny(door.rooms));
    this.tokens!.filter((token) => token.square.spot.z < this.cut);
    this.board.lightRooms((rooms) => (game.playersSeeAny(rooms) ? "plain" : "gone"));
    const isAnyShown = game.squares.squares.some(({ rooms }) => game.playersSeeAny(rooms));
    this.say(isAnyShown ? "" : "Waiting for the GM to show a room");
    if (isAnyShown && this.isViewUnset) {
      this.isViewUnset = false;
      this.board.frame((rooms) => game.playersSeeAny(rooms));
    }
    this.showHeld();
  }

  private showHeld(): void {
    const { game, held } = this;
    const token = held && game?.tokens.find(({ id }) => id === held.id);
    const options = token && game!.optionsFor(token);
    this.squares?.shade(options);
    if (this.squares) this.squares.isDrawn = this.board.isPointedAt || !!options;
    const lines = this.ways.show(options, held?.to && game!.squares.nearest(held.to));
    this.caption.replaceChildren(...lines);
    this.caption.hidden = lines.length === 0;
    this.board.draw();
  }

  private say(text: string): void {
    this.notice.textContent = text;
    this.notice.hidden = text === "";
  }
}
