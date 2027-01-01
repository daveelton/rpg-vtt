import { Html } from "../../page/Html.ts";

/** A row of tabs, each an icon and a name. The page of the chosen one shows, and the others are hidden. */
export class Tabs<Name extends string> {
  private readonly tabs = new Map<Name, { button: HTMLButtonElement; page: HTMLElement }>();
  private current: Name;
  private readonly onChoose?: () => void;

  /** strip: where the tabs themselves go. icons: what is drawn for each, in order. The first is chosen to begin with. page: what each shows. onChoose: told when another is chosen. */
  constructor(strip: HTMLElement, icons: Readonly<Record<Name, string>>, page: (name: Name) => HTMLElement, onChoose?: () => void) {
    const names = Object.keys(icons) as Name[];
    for (const name of names) {
      const button = Html.button("", () => this.choose(name)), shown = page(name);
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
      button.append(Html.make("span", {}, name));
      button.id = `${shown.id}-tab`;
      button.title = name;
      button.role = "tab";
      button.setAttribute("aria-controls", shown.id);
      shown.role = "tabpanel";
      shown.setAttribute("aria-labelledby", button.id);
      this.tabs.set(name, { button, page: shown });
      strip.append(button);
    }
    strip.role = "tablist";
    strip.classList.add("tabs");
    strip.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      const at = names.findIndex((name) => this.tabs.get(name)!.button === document.activeElement);
      const next = names.at((at + step) % names.length)!;
      this.choose(next);
      this.tabs.get(next)!.button.focus();
    });
    this.current = names[0];
    this.choose(this.current);
    this.onChoose = onChoose;
  }

  get chosen(): Name {
    return this.current;
  }

  choose(chosen: Name): void {
    const isNew = chosen !== this.current;
    this.current = chosen;
    for (const [name, { button, page }] of this.tabs) {
      button.ariaSelected = String(name === chosen);
      button.tabIndex = name === chosen ? 0 : -1;
      page.hidden = name !== chosen;
    }
    if (isNew) this.onChoose?.();
  }
}
