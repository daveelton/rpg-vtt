import { Html } from "../../page/Html.ts";
import { Tabs } from "./Tabs.ts";

/** The tabs of the side panel, which has what is used in play. */
export class SideTabs extends Tabs<SideTab> {
  private static readonly ICONS = {
    Tokens: '<circle cx="12" cy="6.500" r="3.500"/><path d="M9.500 10h5M10.500 10c0 4-1.500 6.500-4 8.500h11c-2.500-2-4-4.500-4-8.500M5.500 18.500h13V21h-13z"/>',
    Regions: '<circle cx="12" cy="12" r="8.500" stroke-dasharray="3.400 3.300"/><circle cx="12" cy="12" r="1.200" fill="currentColor"/>',
    Rooms: '<path d="M9.500 20.500h-6v-17h17v17h-6M12 3.500v6M3.500 12.500H12M16 12.500h4.500"/>',
  };
  private readonly panel: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly pages: Readonly<Record<SideTab, HTMLElement>>;

  constructor(panel: HTMLElement, onChoose: () => void) {
    const page = (name: SideTab) => Html.make("div", { id: `${name.toLowerCase()}-page`, className: "page" });
    const strip = Html.make("div"), pages = { Tokens: page("Tokens"), Regions: page("Regions"), Rooms: page("Rooms") };
    super(strip, SideTabs.ICONS, (name) => pages[name], onChoose);
    this.panel = panel;
    this.strip = strip;
    this.pages = pages;
  }

  /** Puts in what belongs to a map. The panel is empty, and out of sight, until there is one. */
  fill(contents: Readonly<Record<SideTab, HTMLElement>>): void {
    for (const name of Object.keys(contents) as SideTab[]) this.pages[name].replaceChildren(contents[name]);
    this.panel.replaceChildren(this.strip, ...Object.values(this.pages));
  }
}

export type SideTab = "Tokens" | "Regions" | "Rooms";
