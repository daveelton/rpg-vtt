import { Html } from "../../page/Html.ts";
import type { Region, RegionKind } from "../../regions/Region.ts";
import type { RuleSet } from "../../regions/RuleSet.ts";

/** What the panel asks for. */
export interface RegionActions {
  start(kind: RegionKind): void;
  /** Takes a region up again, to put it somewhere else. */
  move(region: Region): void;
  remove(region: Region): void;
  choose(region: Region | undefined): void;
  /** Something about a region has been changed here. */
  changed(): void;
}

/**
 * A prototype: the regions on the board, and a form for the one being changed. The form
 * shows what its rule set leaves to choose, with the rest folded away under "Advanced".
 */
export class RegionsPanel {
  readonly element: HTMLElement;
  private readonly actions: RegionActions;
  private readonly kinds = Html.make("div", { className: "row" });
  private readonly list = Html.make("ul");
  private readonly form = Html.make("fieldset", { hidden: true });
  private regions: readonly Region[] = [];
  private chosen?: Region;
  /** Stays as the GM left it from one region to the next. */
  private isAdvancedOpen = false;

  constructor(actions: RegionActions) {
    this.actions = actions;
    this.element = Html.make("details", { open: true }, Html.make("summary", {}, "Regions (trial)"), this.kinds, this.list, this.form);
  }

  /** Offers the shapes that a rule set uses. */
  offer(rules: RuleSet): void {
    this.kinds.replaceChildren(...(["sphere", "cone", "cube"] as const).filter((kind) => rules.templates[kind]).map((kind) => {
      const button = Html.button(kind[0].toUpperCase() + kind.slice(1), () => this.actions.start(kind));
      button.title = `Place a ${kind}`;
      return button;
    }));
  }

  show(regions: readonly Region[], chosen: Region | undefined): void {
    this.regions = regions;
    this.chosen = chosen;
    this.list.replaceChildren(...regions.map((region) => this.row(region)));
    this.form.hidden = !chosen;
    this.form.replaceChildren(...(chosen ? this.controls(chosen) : []));
  }

  private row(region: Region): HTMLElement {
    const swatch = Html.make("span", { className: "swatch" });
    swatch.style.background = region.color;
    const pick = Html.button("", () => this.actions.choose(region === this.chosen ? undefined : region));
    pick.className = "token";
    pick.setAttribute("aria-pressed", String(region === this.chosen));
    pick.append(swatch, Html.make("span", { className: "name" }, region.name));
    const move = Html.button("Move", () => this.actions.move(region)), remove = Html.button("Remove", () => this.actions.remove(region));
    move.className = remove.className = "hide";
    return Html.make("li", {}, pick, move, remove);
  }

  private controls(region: Region): HTMLElement[] {
    const { choice } = region.template;
    const color = Html.make("input", { type: "color", value: region.color, ariaLabel: "Colour" });
    color.oninput = () => { region.color = color.value; this.actions.changed(); };
    color.onchange = () => this.showAgain(); // the list has its colour too
    const first = Html.make("label", {}, "Colour ", color);
    if (choice === "everything") return [first, this.size(region), ...this.fine(region)];
    if (choice === "size") return [first, this.size(region), this.advanced(this.fine(region))];
    const usual = choice === "fixed" ? this.fixed(region) : this.sizes(region, choice);
    return [first, usual, this.advanced([this.size(region), ...this.fine(region)])];
  }

  private advanced(controls: HTMLElement[]): HTMLElement {
    const fold = Html.make("details", { open: this.isAdvancedOpen, className: "stacked" }, Html.make("summary", {}, "Advanced"), ...controls);
    fold.ontoggle = () => { this.isAdvancedOpen = fold.open; };
    return fold;
  }

  /** For a shape whose size the rules settle. */
  private fixed({ size, width, rules }: Region): HTMLElement {
    return Html.make("div", {}, `${rules.inWords(size)} long, ${width ?? size} wide`);
  }

  private sizes(region: Region, sizes: { name: string; size: number }[]): HTMLElement {
    return Html.make("div", { className: "choices" }, ...sizes.map(({ name, size }) => {
      const button = Html.button(name, () => this.set(() => { region.size = size; }));
      button.title = `${region.rules.inWords(size)} in radius`;
      button.setAttribute("aria-pressed", String(region.size === size));
      return button;
    }));
  }

  private size(region: Region): HTMLElement {
    const { template: { most, step }, rules } = region;
    return this.slider({ sphere: "Radius", cone: "Length", cube: "Side" }[region.kind], region.size, [step, most, step],
      (value) => rules.inWords(value), (value) => { region.size = value; });
  }

  /** What is seldom changed. */
  private fine(region: Region): HTMLElement[] {
    const { kind, rules, template } = region, controls: HTMLElement[] = [];
    if (kind === "cone") {
      if (template.width === undefined) {
        const same = Html.tick("As wide as it is long", (on) => this.set(() => { region.width = on ? undefined : region.size; }));
        same.input.checked = region.width === undefined;
        controls.push(same.row);
      }
      if (region.width !== undefined) {
        controls.push(this.slider("Width at the end", region.width, [template.step, template.most, template.step],
          (value) => rules.inWords(value), (value) => { region.width = value; }));
      }
    }
    if (kind === "cube") controls.push(this.slider("Turned", region.turn, [0, 85, 5], (value) => `${value}°`, (value) => { region.turn = value; }));
    controls.push(this.slider({ sphere: "Centre above the ground", cone: "Tip above the ground", cube: "Above the ground" }[kind],
      region.height, [0, 8, 0.25], (value) => `${value} m`, (value) => { region.height = value; }));
    return controls;
  }

  private slider(
    text: string, value: number, [min, max, step]: [number, number, number], inWords: (value: number) => string, set: (value: number) => void,
  ): HTMLElement {
    const input = Html.make("input", { type: "range", min: String(min), max: String(max), step: String(step) });
    input.value = String(value);
    const said = Html.make("strong", {}, inWords(value));
    input.oninput = () => {
      set(input.valueAsNumber);
      said.textContent = inWords(input.valueAsNumber);
      this.actions.changed();
    };
    input.onchange = () => this.showAgain(); // other controls may say the same thing in another way
    return Html.make("label", {}, `${text}: `, said, input);
  }

  private set(change: () => void): void {
    change();
    this.showAgain();
    this.actions.changed();
  }

  private showAgain(): void {
    this.show(this.regions, this.chosen);
  }
}
