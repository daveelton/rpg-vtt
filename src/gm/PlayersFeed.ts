import type { BoardPose, BoardView } from "../board/BoardView.ts";
import type { Change, Game } from "../game/Game.ts";
import type { Token } from "../game/Token.ts";
import { PlayersLink, type FromPlayers, type HeldToken, type ToPlayers } from "../players/PlayersLink.ts";
import type { MapChoice } from "../scene/MapList.ts";
import type { Square } from "../squares/SquareMap.ts";

/** Keeps the players' window up to date with the game, and with where the GM is looking. */
export class PlayersFeed {
  private readonly link = new PlayersLink<ToPlayers, FromPlayers>(() => this.sendBoard());
  private readonly board: BoardView;
  private map?: MapChoice;
  private game?: Game;
  private held?: HeldToken;
  /** What the players' view is held to while it is frozen. */
  private frozenAt?: BoardPose;

  constructor(board: BoardView) {
    this.board = board;
    board.watchPose((pose) => { if (!this.frozenAt) this.link.send({ kind: "pose", pose }); });
  }

  /** Call once a game is ready to be seen. */
  open(map: MapChoice, game: Game): void {
    this.map = map;
    this.game = game;
    this.held = undefined;
    if (this.frozenAt) this.frozenAt = this.board.pose; // the old view is of another map
    game.watch((change) => { if (game === this.game) this.follow(change); });
    this.sendBoard();
  }

  /** Holds the players' view still while the GM looks around, or lets it catch up. */
  freeze(on: boolean): void {
    this.frozenAt = on ? this.board.pose : undefined;
    if (!on) this.link.send({ kind: "pose", pose: this.board.pose });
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
        const { name, color, isPlayer } = token.details;
        this.link.send({
          kind: "moved", token: { id: token.id, details: { name, color, isPlayer } },
          path: path.map((square) => square.place), leaves: !game.playersSee(token),
        });
      }
    }
    this.link.send({ kind: "game", game: game.copyForPlayers() });
  }

  private sendBoard(): void {
    if (!this.map || !this.game) return;
    this.link.send({ kind: "board", map: this.map, game: this.game.copyForPlayers(), pose: this.frozenAt ?? this.board.pose, held: this.held });
  }
}
