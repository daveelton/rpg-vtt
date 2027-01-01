import { Html } from "../../page/Html.ts";

/** The tabs of the top panel. Each part of the page marked with a tab's name shows while that tab is chosen. */
export class TopTabs {
  private static readonly ICONS = {
    Map: '<path d="M3 6l6-2.500 6 2.500 6-2.500V18l-6 2.500L9 18l-6 2.500zM9 3.500V18M15 6v14.500"/>',
    View: '<path d="M2.500 12C5 7.500 8.300 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-5.800 6.500-9.500 6.500S5 16.500 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
    Settings: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.500"/><path d="M12 5.500V2.500M12 21.500v-3M5.500 12h-3M21.500 12h-3M7.400 7.400 5.300 5.300M18.700 18.700l-2.100-2.100M16.600 7.400l2.100-2.100M5.300 18.700l2.100-2.100"/>',
    Session: '<path d="M6 3h8l4.500 4.500V21H6zM14 3v4.500h4.500"/>',
  };
  private readonly tabs = new Map<TabName, { button: HTMLButtonElement; page: HTMLElement }>();

  /** strip: where the tabs themselves go. */
  constructor(strip: HTMLElement) {
    const names = Object.keys(TopTabs.ICONS) as TabName[];
    for (const name of names) {
      const button = Html.button("", () => this.choose(name)), page = TopTabs.page(name);
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${TopTabs.ICONS[name]}</svg>`;
      button.append(Html.make("span", {}, name));
      button.id = `${page.id}-tab`;
      button.title = name;
      button.role = "tab";
      button.setAttribute("aria-controls", page.id);
      page.role = "tabpanel";
      page.setAttribute("aria-labelledby", button.id);
      this.tabs.set(name, { button, page });
      strip.append(button);
    }
    strip.role = "tablist";
    strip.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!step) return;
      const at = names.findIndex((name) => this.tabs.get(name)!.button === document.activeElement);
      const next = names.at((at + step) % names.length)!;
      this.choose(next);
      this.tabs.get(next)!.button.focus();
    });
    this.choose("Map");
  }

  /** The part of the page that a tab shows. */
  static page(name: TabName): HTMLElement {
    return document.querySelector<HTMLElement>(`#${name.toLowerCase()}-page`)!;
  }

  choose(chosen: TabName): void {
    for (const [name, { button, page }] of this.tabs) {
      button.ariaSelected = String(name === chosen);
      button.tabIndex = name === chosen ? 0 : -1;
      page.hidden = name !== chosen;
    }
  }
}

export type TabName = "Map" | "View" | "Settings" | "Session";
