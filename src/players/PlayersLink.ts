import type { BoardPose } from "../board/BoardView.ts";
import type { GameCopy } from "../game/Game.ts";
import type { TokenDetails } from "../game/Token.ts";
import type { MapChoice } from "../scene/MapList.ts";
import type { Place } from "../squares/SquareMap.ts";

/** A token the GM is holding that the players may follow, and the square being pointed at. */
export interface HeldToken { id: number; to?: Place }

/** What the GM's window tells the players'. Everything in it is something the players may know. */
export type ToPlayers =
  /** pose: where the GM last snapped the players' view to, if they have. */
  | { kind: "board"; map: MapChoice; game: GameCopy; pose?: BoardPose; held?: HeldToken }
  | { kind: "game"; game: GameCopy }
  /** leaves: the token goes out of the players' sight at the end of the path. */
  | { kind: "moved"; token: { id: number; details: TokenDetails }; path: Place[]; leaves: boolean }
  | { kind: "held"; held?: HeldToken }
  | { kind: "pose"; pose: BoardPose }
  /** Look at all the rooms that are shown. */
  | { kind: "centre" };

/** What the players' window says: only that it is there, and would like to catch up. */
export type FromPlayers = { kind: "hello" };

/**
 * The line between the GM's window and the players', in one browser and without a
 * server. A server could carry the same messages over the network.
 */
export class PlayersLink<Out, In> {
  private readonly channel = new BroadcastChannel("rpg-vtt players");

  constructor(onMessage: (message: In) => void) {
    this.channel.onmessage = ({ data }) => onMessage(data);
  }

  send(message: Out): void {
    this.channel.postMessage(message);
  }
}
