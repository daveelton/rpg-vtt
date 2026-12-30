import type { Game } from "../../game/Game.ts";
import { Html } from "./Html.ts";

/** Which rooms the players can see, and the switch for hiding everyone else's tokens. */
export class PlayersPanel {
  readonly element: HTMLElement;

  constructor(game: Game, titles: ReadonlyMap<string, string>) {
    const rooms = [...titles].map(([name, title]) => {
      const tick = Html.tick(title, (on) => game.showRoom(name, on ? "everyone" : []));
      tick.input.checked = game.isRoomShown(name);
      return tick.row;
    });
    const others = Html.tick("Hide all tokens not run by players", (on) => game.hideOthers(on));
    others.input.checked = game.othersHidden;
    this.element = Html.make("details", { open: true },
      Html.make("summary", {}, "Players can see"), ...rooms, Html.make("hr"), others.row);
  }
}
