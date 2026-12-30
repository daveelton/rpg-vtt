import type { Game } from "../../game/Game.ts";
import type { Token } from "../../game/Token.ts";
import { Html } from "../../page/Html.ts";

/** The list of tokens, and a form for the one being changed. */
export class TokensPanel {
  readonly element: HTMLElement;
  private readonly game: Game;
  private readonly list = Html.make("ul");
  private readonly form: HTMLElement;
  private readonly name = Html.make("input", { type: "text", maxLength: 24 });
  private readonly color = Html.make("input", { type: "color" });
  private readonly player = Html.tick("Run by a player", (isPlayer) => this.edit({ isPlayer }));
  private readonly move = Html.squares("Move", (move) => this.edit({ move }));
  private readonly run = Html.squares("Run", (run) => this.edit({ run }));
  private editing?: Token;

  /** onAdd: starts placing a new token. */
  constructor(game: Game, onAdd: () => void) {
    this.game = game;
    this.name.oninput = () => this.edit({ name: this.name.value.trim() || "Unnamed" });
    this.color.oninput = () => this.edit({ color: this.color.value });
    this.form = Html.make("fieldset", { hidden: true },
      Html.make("label", {}, "Name ", this.name), Html.make("label", {}, "Colour ", this.color),
      this.player.row, this.move.row, this.run.row,
      Html.make("small", {}, "Leave a range empty to use the usual one."),
      Html.make("div", { className: "row" },
        Html.button("Remove", () => { if (this.editing) this.game.remove(this.editing); }),
        Html.button("Done", () => this.show(undefined))));
    this.element = Html.make("details", { open: true },
      Html.make("summary", {}, "Tokens"), this.list, Html.button("Add token", onAdd), this.form);
    this.refresh();
  }

  /** Opens the form on a token. isNew: with its name ready to be typed over. */
  show(token: Token | undefined, isNew = false): void {
    this.editing = token;
    this.form.hidden = !token;
    if (token) {
      const { name, color, isPlayer, move, run } = token.details;
      this.name.value = name;
      this.color.value = color;
      this.player.input.checked = isPlayer;
      this.move.input.value = move === undefined ? "" : String(move);
      this.run.input.value = run === undefined ? "" : String(run);
      if (isNew) this.name.select();
    }
    this.refresh();
  }

  /** After a change in the game. Leaves the form alone, as someone may be typing in it. */
  refresh(): void {
    if (this.editing && !this.game.tokens.includes(this.editing)) {
      this.editing = undefined;
      this.form.hidden = true;
    }
    this.move.input.placeholder = String(this.game.usualRanges.move);
    this.run.input.placeholder = String(this.game.usualRanges.run);
    this.list.replaceChildren(...this.game.tokens.map((token) => this.row(token)));
  }

  private row(token: Token): HTMLElement {
    const { name, color } = token.details;
    const { move, run } = this.game.rangesOf(token);
    const swatch = Html.make("span", { className: "swatch" });
    swatch.style.background = color;
    const button = Html.button("", () => this.show(token === this.editing ? undefined : token));
    button.className = "token";
    button.title = `Change ${name}`;
    button.setAttribute("aria-pressed", String(token === this.editing));
    button.append(swatch, Html.make("span", { className: "name" }, name), Html.make("small", { title: "move / run" }, `${move} / ${run}`));
    const { hidden = false } = token.details;
    const hide = Html.button(hidden ? "Show" : "Hide", () => this.game.edit(token, { hidden: !hidden }));
    hide.className = "hide";
    hide.title = `${hidden ? "Let the players see" : "Hide from the players"}: ${name}`;
    return Html.make("li", { className: hidden ? "hidden" : "" }, button, hide);
  }

  private edit(details: Parameters<Game["edit"]>[1]): void {
    if (this.editing) this.game.edit(this.editing, details);
  }
}
