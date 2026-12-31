import { Html } from "../../page/Html.ts";
import type { Region } from "../../regions/Region.ts";
import type { Token } from "../../game/Token.ts";
import type { Measure, RegionKind, RuleSet } from "../../regions/RuleSet.ts";
import { ShapeIcon } from "./ShapeIcon.ts";

/** What the panel asks for. */
export interface RegionActions {
  start(kind: RegionKind): void;
  /** Takes a region up again, to put it somewhere else or change its squares. */
  move(region: Region): void;
  remove(region: Region): void;
  /** Hides a region from the players, or lets them see it. */
  hide(region: Region): void;
  choose(region: Region | undefined): void;
  /** The chosen region is being changed here, as while a slider is dragged. */
  changing(): void;
  /** The change is made. */
  changed(): void;
  /** A path or a painting is finished. */
  done(): void;
  setRing(region: Region, isRing: boolean): void;
  /** Gives a region to the token with a number, or to the GM. */
  own(region: Region, owner: number | undefined): void;
  carry(region: Region, isCarried: boolean): void;
}

/**
 * Buttons for the shapes, the regions on the board, and a form for the one
 * chosen, which is changed here directly. The likeliest shapes for the rule set come first, with the others behind
 * "More". The form shows what the rules leave to choose, with the rest under "Advanced".
 */
export class RegionsPanel {
  readonly element: HTMLElement;
  private readonly actions: RegionActions;
  private readonly most: number;
  private readonly shapes = Html.make("div", { className: "shapes" });
  private readonly list = Html.make("ul");
  private readonly form = Html.make("fieldset", { hidden: true });
  private readonly full: HTMLElement;
  /** The size of a wall, which changes as it is drawn or a slider is dragged. */
  private readonly face = Html.make("div");
  private tokens: readonly Token[] = [];
  private chosen?: Region;
  private isDrawing = false;
  /** These stay as the GM left them. */
  private isAdvancedOpen = false;
  private isMoreOpen = false;

  /** How many shapes are always on show. */
  private static readonly FIRST = 4;

  /** most: the number of regions there can be. */
  constructor(actions: RegionActions, most: number) {
    this.actions = actions;
    this.most = most;
    this.full = Html.make("small", { hidden: true }, `There can be ${most} regions at once. Remove one to add another.`);
    this.element = Html.make("details", { open: true },
      Html.make("summary", {}, "Regions"), this.shapes, this.full, this.list, this.form);
  }

  /** Offers the shapes in the order that suits a rule set. */
  offer(rules: RuleSet): void {
    const { order, templates } = rules, first = order.slice(0, RegionsPanel.FIRST), others = order.slice(RegionsPanel.FIRST);
    const shape = (kind: RegionKind) => {
      const { label } = templates[kind];
      const button = RegionsPanel.tile(kind, label, () => this.actions.start(kind));
      button.title = kind === "painted" ? "Any other shape: paint its squares" : `Place a ${label.toLowerCase()}`;
      return button;
    };
    const more = RegionsPanel.tile("more", this.isMoreOpen ? "Less" : "More", () => { this.isMoreOpen = !this.isMoreOpen; this.offer(rules); });
    more.setAttribute("aria-expanded", String(this.isMoreOpen));
    this.shapes.replaceChildren(...first.map(shape), more, ...(this.isMoreOpen ? others.map(shape) : []));
  }

  private static tile(icon: RegionKind | "more", label: string, onclick: () => void): HTMLButtonElement {
    const button = Html.button("", onclick);
    button.append(ShapeIcon.make(icon), label);
    return button;
  }

  /** Unfolds the list, and scrolls to the form. */
  reveal(): void {
    (this.element as HTMLDetailsElement).open = true;
    (this.form.hidden ? this.full : this.form).scrollIntoView({ block: "nearest" });
  }

  /** tokens: those that could carry a region. isDrawing: the chosen one is having its path or its squares put in. */
  show(regions: readonly Region[], chosen: Region | undefined, tokens: readonly Token[], isDrawing: boolean): void {
    this.tokens = tokens;
    this.chosen = chosen;
    this.isDrawing = isDrawing;
    this.full.hidden = regions.length < this.most;
    this.list.replaceChildren(...regions.map((region) => this.row(region)));
    this.form.hidden = !chosen;
    this.form.replaceChildren(...(chosen ? this.controls(chosen) : []));
  }

  /** Brings up to date what the form says of a wall's size, leaving its controls alone. */
  measure({ face, rules }: Region): void {
    if (!face) return;
    this.face.replaceChildren("Area: ", Html.make("strong", {}, rules.areaInWords(face.area)), Html.make("br"), `${rules.inWords(face.long)} long, ${rules.inWords(face.high)} high`);
  }

  private row(region: Region): HTMLElement {
    const swatch = Html.make("span", { className: "swatch" });
    swatch.style.background = region.color;
    const pick = Html.button("", () => this.actions.choose(region.id === this.chosen?.id ? undefined : region));
    pick.className = "token";
    pick.setAttribute("aria-pressed", String(region.id === this.chosen?.id));
    pick.append(swatch, Html.make("span", { className: "name" }, region.name));
    const owner = this.tokens.find(({ id }) => id === region.owner)?.details.name;
    if (owner) pick.append(Html.make("small", { className: "name", title: region.isCarried ? `Goes where ${owner} goes` : `Owned by ${owner}` }, owner));
    const move = Html.button(region.kind === "painted" ? "Repaint" : "Move", () => this.actions.move(region));
    const hide = Html.button(region.hidden ? "Show" : "Hide", () => this.actions.hide(region));
    hide.title = `${region.hidden ? "Let the players see" : "Hide from the players"}: ${region.name}`;
    const remove = Html.button("×", () => this.actions.remove(region));
    remove.title = remove.ariaLabel = `Remove ${region.name}`;
    move.className = hide.className = remove.className = "hide";
    return Html.make("li", { className: region.hidden ? "hidden" : "" }, pick, ...(region.isCarried ? [] : [move]), hide, remove);
  }

  private controls(region: Region): HTMLElement[] {
    const { main, presets } = region.template;
    const shown = region.measures.filter((measure) => main.includes(measure)), others = region.measures.filter((measure) => !main.includes(measure));
    const done = Html.button("Done", () => this.actions.done());
    done.className = "done";
    return [
      this.who(region),
      ...(this.isDrawing ? [done] : []),
      ...(region.kind === "wall" ? [RegionsPanel.choices([
        { text: "Path", isOn: !region.isRing, title: "Goes from point to point", choose: () => this.actions.setRing(region, false) },
        { text: "Ring", isOn: region.isRing, title: "A circle", choose: () => this.actions.setRing(region, true) },
      ])] : []),
      ...(presets ? [RegionsPanel.choices(presets.map(({ name, sizes }) => ({
        text: name, title: `${region.rules.inWords(sizes.radius ?? 0)} in radius`,
        isOn: Object.entries(sizes).every(([measure, size]) => region.sizeOf(measure as Measure) === size),
        choose: () => this.set(() => Object.assign(region.sizes, sizes)),
      })))] : []),
      // Nothing to choose, as the rules settle it: say what it is.
      ...(shown.length === 0 && !presets ? [Html.make("div", {}, `${region.rules.inWords(region.sizeOf("length"))} long, ${region.sizeOf("width")} wide`)] : []),
      ...shown.map((measure) => this.slider(region, measure)),
      ...(region.face ? [this.face] : []),
      ...(region.lastMove ? [Html.make("div", {}, "Last moved: ", Html.make("strong", {}, region.rules.inWords(region.lastMove)))] : []),
      ...(this.tokens.length > 0 ? this.owner(region) : []),
      ...(others.length > 0 ? [this.advanced(region, others)] : []),
    ];
  }

  private owner(region: Region): HTMLElement[] {
    const choice = Html.make("select", {}, new Option("GM", ""), ...this.tokens.map(({ id, details }) => new Option(details.name, String(id))));
    choice.value = String(region.owner ?? "");
    choice.onchange = () => this.actions.own(region, choice.value === "" ? undefined : Number(choice.value));
    const carried = Html.tick("Carried", (isCarried) => this.actions.carry(region, isCarried));
    carried.row.title = "It goes where its owner goes";
    carried.input.checked = region.isCarried;
    carried.input.disabled = region.owner === undefined;
    return [Html.make("label", { className: "owner" }, "Owner ", choice), ...(region.isCarriable ? [carried.row] : [])];
  }

  private who(region: Region): HTMLElement {
    const name = Html.make("input", { type: "text", maxLength: 24, value: region.name, ariaLabel: "Name" });
    name.onchange = () => this.set(() => { region.name = name.value.trim() || "Unnamed"; });
    const color = Html.make("input", { type: "color", value: region.color, ariaLabel: "Colour", title: "Colour" });
    color.oninput = () => { region.color = color.value; this.actions.changing(); };
    color.onchange = () => this.actions.changed();
    return Html.make("div", { className: "who" }, name, color);
  }

  private static choices(choices: { text: string; title: string; isOn: boolean; choose: () => void }[]): HTMLElement {
    return Html.make("div", { className: "choices" }, ...choices.map(({ text, title, isOn, choose }) => {
      const button = Html.button(text, choose);
      button.title = title;
      button.setAttribute("aria-pressed", String(isOn));
      return button;
    }));
  }

  private advanced(region: Region, measures: readonly Measure[]): HTMLElement {
    const controls = measures.map((measure) => this.slider(region, measure));
    if (region.kind === "cone" && region.template.sizes.width === undefined) {
      const same = Html.tick("As wide as it is long", (on) => this.set(() => { region.sizes.width = on ? undefined : region.sizeOf("length"); }));
      same.input.checked = region.sizes.width === undefined;
      controls.splice(0, same.input.checked ? 1 : 0, same.row); // no slider for a width that isn't its own
    }
    const fold = Html.make("details", { open: this.isAdvancedOpen, className: "stacked" }, Html.make("summary", {}, "Advanced"), ...controls);
    fold.ontoggle = () => { this.isAdvancedOpen = fold.open; };
    return fold;
  }

  private static label(kind: RegionKind, measure: Measure): string {
    switch (measure) {
      case "width": return kind === "cone" ? "Width at the end" : kind === "wall" ? "Thickness" : "Width";
      case "up": return "Height";
      case "down": return "Down below the ground";
      case "lift": return kind === "sphere" ? "Middle above the ground" : "Above the ground";
      case "turn": return "Turned";
      default: return measure[0].toUpperCase() + measure.slice(1);
    }
  }

  /** The least, the most and the step. */
  private static limits({ kind, carrier, rules }: Region, measure: Measure): [number, number, number] {
    const step = carrier === undefined ? rules.step : Math.min(0.5, rules.step); // half a square is the token's own
    switch (measure) {
      case "turn": return [0, 85, 5];
      case "lift": return [0, 10, 0.5];
      case "down": return [0, 20, step];
      case "length": return [step, 30, step];
      case "width": return kind === "wall" ? [0.1, 2, 0.1] : [step, 20, step];
      default: return [step, 20, step];
    }
  }

  private slider(region: Region, measure: Measure): HTMLElement {
    const inWords = (value: number) => (measure === "turn" ? `${value}°`
      : measure === "radius" && region.carrier !== undefined ? `${value} square${value === 1 ? "" : "s"}, ${region.rules.inWords(value - 0.5)} past its space`
      : region.rules.inWords(value));
    const [min, max, step] = RegionsPanel.limits(region, measure), value = region.sizeOf(measure);
    const input = Html.make("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    input.value = String(value);
    const said = Html.make("strong", {}, inWords(value));
    input.oninput = () => {
      region.sizes[measure] = input.valueAsNumber;
      region.refit();
      said.textContent = inWords(input.valueAsNumber);
      this.actions.changing();
    };
    input.onchange = () => this.actions.changed();
    return Html.make("label", {}, `${RegionsPanel.label(region.kind, measure)}: `, said, input);
  }

  private set(change: () => void): void {
    change();
    this.actions.changed();
  }
}
