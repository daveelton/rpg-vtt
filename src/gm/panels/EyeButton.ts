import type { Game } from "../../game/Game.ts";
import type { Token } from "../../game/Token.ts";
import { Html } from "../../page/Html.ts";

/** An eye to click: open for what the players see, crossed out for what is hidden from them, and half shut for some of each. */
export class EyeButton {
  private static readonly EYE = '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>';
  private static readonly LINES = {
    open: EyeButton.EYE,
    half: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM3 11.500h18M9 11.500a3 3.200 0 0 0 6 0"/>',
    shut: `${EyeButton.EYE}<path d="M4 3.500l16 17"/>`,
  };

  /** what: whose eye it is. isOutOfView: the players can't see the room, so the eye is faint unless it is shut. */
  static make(what: string, state: keyof typeof EyeButton.LINES, onclick: () => void, isOutOfView = false): HTMLButtonElement {
    const button = Html.button("", onclick), act = state === "shut" ? "show" : "hide";
    button.className = `eye ${state}${isOutOfView ? " waiting" : ""}`;
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${EyeButton.LINES[state]}</svg>`;
    button.ariaLabel = `${act === "show" ? "Show" : "Hide"}: ${what}`;
    const now = state === "shut" ? "Hidden from the players" : state === "half" ? "Some are hidden from the players, and some aren’t"
      : isOutOfView ? "The players will see this once they can see the room" : "Not hidden from the players";
    button.title = `${now}. Click to ${act} ${what}`;
    return button;
  }

  /** One for several tokens. It hides them all unless they all are already, as showing one by mistake is what can't be taken back. */
  static forAll(what: string, tokens: readonly Token[], game: Game, isOutOfView = false): HTMLButtonElement {
    const hidden = tokens.filter(({ details }) => details.hidden).length;
    const state = hidden === 0 ? "open" : hidden < tokens.length ? "half" : "shut";
    return EyeButton.make(what, state, () => game.hideTokens(tokens, state !== "shut"), isOutOfView);
  }
}
