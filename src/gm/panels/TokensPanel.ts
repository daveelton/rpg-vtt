import type { Game } from "../../game/Game.ts";
import type { Token } from "../../game/Token.ts";
import type { Marker } from "../../scene/Marker.ts";
import { Html } from "../../page/Html.ts";
import { EyeButton } from "./EyeButton.ts";

/** The list of tokens by room, a form for the one being changed, and a drop-down of those the map suggests. */
export class TokensPanel {
  readonly element: HTMLElement;
  private readonly game: Game;
  private readonly titles: ReadonlyMap<string, string>;
  private readonly list = Html.make("div", { className: "tokens" });
  private readonly form: HTMLElement;
  private readonly name = Html.make("input", { type: "text", maxLength: 24 });
  private readonly color = Html.make("input", { type: "color" });
  private readonly player = Html.tick("Player controlled", (isPlayer) => this.edit(isPlayer ? { isPlayer, hidden: false } : { isPlayer }));
  private readonly move = Html.squares("Move", (move) => this.edit({ move }));
  private readonly run = Html.squares("Run", (run) => this.edit({ run }));
  /** How far the token went last time, for working out what is left when a move is split. */
  private readonly lastMove = Html.make("span");
  private readonly undoMove = Html.button("Undo", () => { if (this.editing) this.game.undoMove(this.editing); });
  /** The settings in a few words, so that they needn't be unfolded to be read. */
  private readonly settings = Html.make("summary");
  private editing?: Token;
  /** The folding sections each room's map tokens are in, outermost first. */
  private readonly mapSections = new Map<string, HTMLDetailsElement[]>();

  /** titles: what the rooms are called. onNew: starts placing a new token. onUse: makes a token from a marker. onFold: told when map tokens are folded away or opened. onArea: gives a token an area round it. */
  constructor(
    game: Game, titles: ReadonlyMap<string, string>, onNew: () => void, markers: readonly Marker[], onUse: (marker: Marker) => void, onFold: () => void,
    onArea: (token: Token) => void,
  ) {
    this.game = game;
    this.titles = titles;
    const add = Html.button("+", onNew);
    add.className = "plus";
    add.title = "Add a new token";
    add.ariaLabel = add.title;
    this.name.oninput = () => this.edit({ name: this.name.value.trim() || "Unnamed" });
    this.color.oninput = () => this.edit({ color: this.color.value });
    this.name.ariaLabel = "Name";
    this.color.ariaLabel = this.color.title = "Colour";
    this.undoMove.title = "Take back this token's last move";
    this.form = Html.make("fieldset", { hidden: true },
      Html.make("div", { className: "who" }, this.name, this.color), this.player.row,
      Html.make("div", { className: "last-move" }, this.lastMove, this.undoMove),
      Html.make("details", {}, this.settings, this.move.row, this.run.row),
      Html.button("Add an area round it", () => { if (this.editing) onArea(this.editing); }),
      Html.button("Remove token", () => { if (this.editing) this.game.remove(this.editing); }));
    // The button lies over the heading, not in it, so that clicking it doesn't fold the list away.
    const tokens = Html.make("details", { open: true }, Html.make("summary", {}, "Tokens"), this.list, this.form);
    if (markers.length > 0) tokens.append(this.mapTokens(tokens, markers, titles, onUse));
    for (const section of new Set([...this.mapSections.values()].flat())) section.addEventListener("toggle", onFold);
    this.element = Html.make("div", { className: "section" }, add, tokens);
    this.refresh();
  }

  /** Opens the form on a token picked on the board, unfolding the list and scrolling to it if need be. */
  reveal(token: Token): void {
    this.element.querySelector("details")!.open = true;
    this.show(token);
    this.form.scrollIntoView({ block: "nearest" });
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

  /** Whether a marker is in view in the list, with nothing it is under folded away. */
  isListed({ square }: Marker): boolean {
    return this.mapSections.get(square.rooms[0])?.every((section) => section.open) ?? false;
  }

  /** The map's suggestions under their rooms, each of which can be added any number of times. Folded away to begin with. */
  private mapTokens(
    tokens: HTMLDetailsElement, markers: readonly Marker[], titles: ReadonlyMap<string, string>, onUse: (marker: Marker) => void,
  ): HTMLElement {
    const row = (marker: Marker) => {
      const button = Html.button(marker.isStart ? "Bring here" : "Add", () => onUse(marker));
      button.className = "hide";
      button.ariaLabel = marker.isStart ? "Bring the players here" : `Add ${marker.name}`;
      if (marker.isStart) button.title = "Put every player-controlled token round this place";
      return Html.make("li", {}, Html.make("span", { className: "name", title: marker.name }, marker.name), button);
    };
    const all = Html.make("details", { className: "tree" }, Html.make("summary", {}, "Map tokens"));
    for (const [room, inRoom] of Map.groupBy(markers, ({ square }) => square.rooms[0])) {
      const section = Html.make("details", { open: true },
        Html.make("summary", {}, titles.get(room) ?? room), Html.make("ul", {}, ...inRoom.map(row)));
      all.append(section);
      this.mapSections.set(room, [tokens, all, section]);
    }
    return all;
  }

  /** After a change in the game. Leaves the form alone, as someone may be typing in it. */
  refresh(): void {
    if (this.editing && !this.game.tokens.includes(this.editing)) {
      this.editing = undefined;
      this.form.hidden = true;
    }
    if (this.editing) this.describe(this.editing);
    this.move.input.placeholder = String(this.game.usualRanges.move);
    this.run.input.placeholder = String(this.game.usualRanges.run);
    this.list.replaceChildren(...this.groups());
  }

  /** The players' tokens first, which stay there wherever they go, and then the others under their rooms. */
  private groups(): HTMLElement[] {
    const { game } = this, players = game.tokens.filter(({ details }) => details.isPlayer), others = game.othersByRoom;
    const groups: HTMLElement[] = [];
    if (players.length > 0) {
      const away = players.filter(({ square }) => !game.playersSeeAny(square.rooms)).map(({ details }) => details.name);
      const note = away.length === 0 ? undefined
        : away.length === players.length ? "Players can’t see the room they are in" : `Players can’t see the room with ${away.join(", ")}`;
      groups.push(this.group("Players", players, undefined, note));
    }
    for (const [room, title] of this.titles) {
      const inRoom = others.get(room);
      if (!inRoom) continue;
      const isSeen = game.isRoomShown(room);
      const eye = EyeButton.forAll(`every token in ${title}`, inRoom, game, !isSeen);
      groups.push(this.group(title, inRoom, eye, isSeen ? undefined : "Players can’t see this room"));
    }
    return groups;
  }

  /** note: why what is shown here isn't seen. */
  private group(title: string, tokens: readonly Token[], eye?: HTMLElement, note?: string): HTMLElement {
    return Html.make("section", {},
      Html.make("header", {}, Html.make("span", { className: "name", title }, title), ...(eye ? [eye] : [])),
      ...(note ? [Html.make("small", {}, note)] : []),
      Html.make("ul", {}, ...tokens.map((token) => this.row(token))));
  }

  /** What the form says of a token, apart from what can be typed in. */
  private describe(token: Token): void {
    const canUndo = this.game.hasMoved(token), { move, run } = this.game.rangesOf(token);
    const far = Html.make("strong", {}, token.lastMoved ?? "");
    this.lastMove.replaceChildren(...(token.lastMoved ? ["Last moved: ", far] : [canUndo ? "Put there by hand" : "Not moved yet"]));
    this.undoMove.hidden = !canUndo;
    const usual = (own: number | undefined) => (own === undefined ? " (usual)" : "");
    this.settings.textContent = `Move ${move}${usual(token.details.move)}, run ${run}${usual(token.details.run)}`;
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
    // A number at the end stays in view when a long name is cut short, or a crowd would all look alike.
    const [, words, number] = /^(.*?)( \d+)?$/.exec(name)!;
    button.append(swatch, Html.make("span", { className: "name" }, words), ...(number ? [Html.make("span", {}, number.trim())] : []), Html.make("small", { title: "move / run" }, `${move} / ${run}`));
    const { hidden = false } = token.details;
    const eye = EyeButton.make(name, hidden ? "shut" : "open", () => this.game.edit(token, { hidden: !hidden }), !this.game.playersSeeAny(token.square.rooms));
    return Html.make("li", { className: hidden ? "hidden" : "" }, button, eye);
  }

  private edit(details: Parameters<Game["edit"]>[1]): void {
    if (this.editing) this.game.edit(this.editing, details);
  }
}
