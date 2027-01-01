import type { Game, RoomView } from "../../game/Game.ts";
import { Html } from "../../page/Html.ts";
import { EyeButton } from "./EyeButton.ts";

interface Column {
  heading: string;
  isOn(view: RoomView): boolean;
  set(on: boolean): Partial<RoomView>;
}

/** A table of rooms: which are in the GM's view, and which the players see. And an eye for the tokens in each, to be looked at before it is shown. */
export class RoomsPanel {
  readonly element: HTMLElement;
  private readonly game: Game;
  /** Called with the room whose row the pointer is on, and with nothing when it leaves. */
  private readonly point: (room: string | undefined) => void;
  private readonly rows = new Map<string, HTMLElement>();
  private readonly ticks: { input: HTMLInputElement; rooms: readonly string[]; column: Column }[] = [];
  private readonly eyes: { cell: HTMLElement; title: string; rooms: readonly string[] }[] = [];

  private static readonly COLUMNS: Column[] = [
    { heading: "GM view", isOn: (view) => view.gm, set: (gm) => ({ gm }) },
    { heading: "Player view", isOn: (view) => view.players === "everyone", set: (on) => ({ players: on ? "everyone" : [] }) },
  ];

  /** titles: each room's name, and what to call it. */
  constructor(game: Game, titles: ReadonlyMap<string, string>, point: (room: string | undefined) => void) {
    this.game = game;
    this.point = point;
    const rows = [...titles].map(([name, title]) => {
      const row = this.row(title, [name]);
      row.onpointerenter = () => this.point(name);
      row.onpointerleave = () => this.point(undefined);
      this.rows.set(name, row);
      return row;
    });
    if (titles.size > 1) rows.unshift(this.row("All rooms", [...titles.keys()]));
    this.element = Html.make("details", { open: true },
      Html.make("summary", {}, "Rooms"),
      Html.make("table", {},
        Html.make("thead", {}, Html.make("tr", {}, Html.make("td"),
          ...RoomsPanel.COLUMNS.map(({ heading }) => Html.make("th", { scope: "col" }, heading)), Html.make("th", { scope: "col" }, "Tokens"))),
        Html.make("tbody", {}, ...rows)));
    this.refresh();
  }

  private row(title: string, rooms: readonly string[]): HTMLElement {
    const cells = RoomsPanel.COLUMNS.map((column) => {
      const input = Html.make("input", { type: "checkbox", ariaLabel: `${title}: ${column.heading}` });
      input.onchange = () => {
        this.point(undefined); // so that the room is seen as it now is
        this.game.setRoomViews(rooms, column.set(input.checked));
      };
      this.ticks.push({ input, rooms, column });
      return Html.make("td", {}, input);
    });
    const cell = Html.make("td");
    this.eyes.push({ cell, title, rooms });
    return Html.make("tr", {}, Html.make("th", { scope: "row" }, title), ...cells, cell);
  }

  /** Marks the rows of the rooms that are pointed at on the map. */
  mark(rooms: readonly string[]): void {
    for (const [name, row] of this.rows) row.classList.toggle("marked", rooms.includes(name));
  }

  refresh(): void {
    for (const { input, rooms, column } of this.ticks) {
      const on = rooms.filter((room) => column.isOn(this.game.roomView(room))).length;
      input.checked = on === rooms.length;
      input.indeterminate = on > 0 && on < rooms.length; // some of them
    }
    // The same eyes as in the list of tokens. A room with nobody in it has none.
    const byRoom = this.game.othersByRoom;
    for (const { cell, title, rooms } of this.eyes) {
      const tokens = rooms.flatMap((room) => byRoom.get(room) ?? []);
      cell.replaceChildren(...(tokens.length > 0 ? [EyeButton.forAll(`every token in ${title === "All rooms" ? "every room" : title}`, tokens, this.game)] : []));
    }
  }
}
