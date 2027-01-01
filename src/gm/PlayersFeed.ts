import type { BoardPose, BoardView } from "../board/BoardView.ts";
import type { Change, Game } from "../game/Game.ts";
import type { Token } from "../game/Token.ts";
import { PlayersLink, type FromPlayers, type HeldToken, type ToPlayers } from "../players/PlayersLink.ts";
import { MapList, type MapChoice } from "../scene/MapList.ts";
import type { Square } from "../squares/SquareMap.ts";

/** Keeps the players' window up to date with the game. It looks where it likes, until the GM snaps it to their own view. */
export class PlayersFeed {
  private readonly link = new PlayersLink<ToPlayers, FromPlayers>("GM", ({ map }) => {
    if (map && (!this.map || MapList.key(map) !== MapList.key(this.map))) return; // it is showing another GM's window's map
    this.isWatched = true;
    this.sendBoard();
    this.onWatched?.();
  });
  /** Whether a players' window has been opened. */
  isWatched = false;
  /** Told when a players' window opens. */
  onWatched?: () => void;
  private readonly board: BoardView;
  private map?: MapChoice;
  private game?: Game;
  private held?: HeldToken;
  /** Where the players' view was last snapped to on this map, for a window opened later. */
  private snappedTo?: BoardPose;

  constructor(board: BoardView) {
    this.board = board;
  }

  /** Call once a game is ready to be seen. */
  open(map: MapChoice, game: Game): void {
    this.map = map;
    this.game = game;
    this.held = undefined;
    this.snappedTo = undefined;
    game.watch((change) => { if (game === this.game) this.follow(change); });
    this.sendBoard();
  }

  /** Makes the players' window look from where the GM is looking now, cut away in the same place. */
  snap(): void {
    const { pose } = this.board;
    this.snappedTo = pose;
    this.link.send({ kind: "pose", pose });
  }

  /** Has the players' window look at all the rooms the players can see. */
  centre(): void {
    this.snappedTo = undefined;
    this.link.send({ kind: "centre" });
  }

  /** Shows the players what their own token could do. For any other token they are told nothing. */
  hold(token: Token | undefined, to: Square | undefined): void {
    const game = this.game;
    const shown = token && token.details.isPlayer && game?.playersSee(token);
    const held = shown ? { id: token.id, to: to && this.isWayShown(token, to) ? to.place : undefined } : undefined;
    if (JSON.stringify(held) === JSON.stringify(this.held)) return;
    this.held = held;
    this.link.send({ kind: "held", held });
  }

  /** Whether the players can see all of each way that would be drawn. */
  private isWayShown(token: Token, to: Square): boolean {
    const { easy, any } = this.game!.optionsFor(token);
    return [to, ...easy.pathTo(to), ...any.pathTo(to)].every(({ rooms }) => this.game!.playersSeeAny(rooms));
  }

  private follow(change: Change): void {
    const game = this.game!;
    if (change.kind === "moved") {
      const { token } = change;
      const path = game.seenByPlayers(token, change.path);
      if (path.length > 0) {
        this.link.send({
          kind: "moved", token: { id: token.id, details: token.detailsForPlayers },
          path: path.map((square) => square.place), leaves: !game.playersSee(token),
        });
      }
    }
    this.link.send({ kind: "game", game: game.copyForPlayers() });
  }

  close(): void {
    this.link.close();
  }

  private sendBoard(): void {
    if (!this.map || !this.game) return;
    this.link.send({ kind: "board", map: this.map, game: this.game.copyForPlayers(), pose: this.snappedTo, held: this.held });
  }
}
