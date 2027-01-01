import { Tabs } from "./Tabs.ts";

/** The tabs of the top panel. Each part of the page marked with a tab's name shows while that tab is chosen. */
export class TopTabs extends Tabs<TabName> {
  private static readonly ICONS = {
    Map: '<path d="M3 6l6-2.500 6 2.500 6-2.500V18l-6 2.500L9 18l-6 2.500zM9 3.500V18M15 6v14.500"/>',
    View: '<path d="M2.500 12C5 7.500 8.300 5.500 12 5.500s7 2 9.500 6.500c-2.500 4.500-5.800 6.500-9.500 6.500S5 16.500 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
    Settings: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.500"/><path d="M12 5.500V2.500M12 21.500v-3M5.500 12h-3M21.500 12h-3M7.400 7.400 5.300 5.300M18.700 18.700l-2.100-2.100M16.600 7.400l2.100-2.100M5.300 18.700l2.100-2.100"/>',
    Session: '<path d="M6 3h8l4.500 4.500V21H6zM14 3v4.500h4.500"/>',
  };

  /** strip: where the tabs themselves go. */
  constructor(strip: HTMLElement) {
    super(strip, TopTabs.ICONS, TopTabs.page);
  }

  /** The part of the page that a tab shows. */
  static page(name: TabName): HTMLElement {
    return document.querySelector<HTMLElement>(`#${name.toLowerCase()}-page`)!;
  }
}

export type TabName = "Map" | "View" | "Settings" | "Session";
