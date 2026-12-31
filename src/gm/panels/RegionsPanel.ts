import { Html } from "../../page/Html.ts";
import type { Region, RegionKind } from "../../regions/Region.ts";

/** What the panel asks for. */
export interface RegionActions {
  start(kind: RegionKind): void;
  /** Takes a region up again, to put it somewhere else. */
  move(region: Region): void;
  remove(region: Region): void;
  choose(region: Region | undefined): void;
  /** Something about a region has been changed here. */
  changed(): void;
  strengthen(strength: number): void;
}

/** A prototype: the regions on the board, and the sizes of the one being changed. */
export class RegionsPanel {
  readonly element: HTMLElement;
  private readonly actions: RegionActions;
  private readonly list = Html.make("ul");
  private readonly form = Html.make("fieldset", { hidden: true });

  constructor(actions: RegionActions, strength: number) {
    this.actions = actions;
    const seeThrough = Html.make("input", { type: "range", min: "0.05", max: "0.8", step: "0.05", value: String(strength) });
    seeThrough.oninput = () => actions.strengthen(seeThrough.valueAsNumber);
    this.element = Html.make("details", { open: true },
      Html.make("summary", {}, "Regions (trial)"),
      Html.make("div", { className: "row" }, Html.button("Place a sphere", () => actions.start("sphere")), Html.button("Place a cone", () => actions.start("cone"))),
      this.list, this.form,
      Html.make("label", {}, "How solid the shapes look", seeThrough));
  }

  show(regions: readonly Region[], chosen: Region | undefined): void {
    this.list.replaceChildren(...regions.map((region) => {
      const swatch = Html.make("span", { className: "swatch" });
      swatch.style.background = region.color;
      const pick = Html.button("", () => this.actions.choose(region === chosen ? undefined : region));
      pick.className = "token";
      pick.setAttribute("aria-pressed", String(region === chosen));
      pick.append(swatch, Html.make("span", { className: "name" }, region.name));
      const move = Html.button("Move", () => this.actions.move(region)), remove = Html.button("Remove", () => this.actions.remove(region));
      move.className = remove.className = "hide";
      return Html.make("li", {}, pick, move, remove);
    }));
    this.form.hidden = !chosen;
    if (!chosen) return;
    const isCone = chosen.kind === "cone";
    const color = Html.make("input", { type: "color", value: chosen.color, ariaLabel: "Colour" });
    color.oninput = () => { chosen.color = color.value; this.actions.changed(); };
    color.onchange = () => this.show(regions, chosen); // the list has its colour too
    const squares = (value: number) => `${value} square${value === 1 ? "" : "s"}`;
    this.form.replaceChildren(
      Html.make("label", {}, "Colour ", color),
      this.slider(isCone ? "Length" : "Radius", chosen.size, [0.5, 15, 0.5], squares, (value) => { chosen.size = value; }),
      ...(isCone ? [this.slider("Width at the end", chosen.width, [1, 15, 0.5], squares, (value) => { chosen.width = value; })] : []),
      this.slider(isCone ? "Tip above the ground" : "Centre above the ground", chosen.height, [0, 8, 0.25], (value) => `${value} m`, (value) => { chosen.height = value; }));
  }

  private slider(
    text: string, value: number, [min, max, step]: [number, number, number], inWords: (value: number) => string, set: (value: number) => void,
  ): HTMLElement {
    const input = Html.make("input", { type: "range", min: String(min), max: String(max), step: String(step), value: String(value) });
    const said = Html.make("strong", {}, inWords(value));
    input.oninput = () => {
      set(input.valueAsNumber);
      said.textContent = inWords(input.valueAsNumber);
      this.actions.changed();
    };
    return Html.make("label", {}, `${text}: `, said, input);
  }
}
