import { MapReport } from "../check/MapReport.ts";
import { MapFiles } from "../import/MapFiles.ts";
import { Html } from "../page/Html.ts";
import { MapList, type MapChoice } from "../scene/MapList.ts";

/**
 * Adds a map dropped anywhere on the page, or chosen as a file. It is read and checked here,
 * and what the checks say is shown before the GM decides. A map with faults can be added too.
 */
export class AddMap {
  private readonly dialog = Html.make("dialog", { id: "add-map" });
  private readonly picker = Html.make("input", { type: "file", multiple: true, accept: ".zip,.glb,.json", hidden: true });
  private readonly veil = Html.make("div", { id: "drop-here", hidden: true }, "Drop a map here to add it");
  /** The maps there are, to tell whether one would be replaced. */
  private readonly maps: () => readonly MapChoice[];
  private readonly added: (folder: string) => void;
  private readonly openGame: (text: string) => void;
  private isBusy = false;

  /** added: told the new map's folder. openGame: given a saved game that was dropped instead of a map. */
  constructor(page: { maps(): readonly MapChoice[]; added(folder: string): void; openGame(text: string): void }) {
    this.maps = page.maps;
    this.added = page.added;
    this.openGame = page.openGame;
    document.body.append(this.dialog, this.picker, this.veil);
    this.picker.addEventListener("change", () => {
      const files = [...this.picker.files ?? []];
      this.picker.value = ""; // so that the same file can be chosen again, once mended
      if (files.length > 0) void this.read(Promise.resolve(files.map((file) => ({ path: file.name, file }))));
    });
    // The buttons hold the whole map. It may have been opened again by the time this is heard.
    this.dialog.addEventListener("close", () => { if (!this.dialog.open) this.dialog.replaceChildren(); });
    this.dialog.addEventListener("cancel", (e) => { if (this.isBusy) e.preventDefault(); });
    this.listen();
  }

  choose(): void {
    this.picker.click();
  }

  private listen(): void {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
    addEventListener("dragover", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // or the browser would open the file in place of the page
      this.veil.hidden = this.dialog.open && this.isBusy;
    });
    addEventListener("dragleave", (e) => { if (!e.relatedTarget) this.veil.hidden = true; });
    addEventListener("drop", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.veil.hidden = true;
      if (!this.isBusy) void this.read(AddMap.dropped(e.dataTransfer!));
    });
  }

  /** Every file dropped, with those inside folders. */
  private static async dropped({ items }: DataTransfer): Promise<{ path: string; file: File }[]> {
    const found: { path: string; file: File }[] = [];
    const visit = async (entry: FileSystemEntry): Promise<void> => {
      const path = entry.fullPath.replace(/^\//, "");
      if (entry.isFile) {
        found.push({ path, file: await new Promise<File>((done, fail) => (entry as FileSystemFileEntry).file(done, fail)) });
        return;
      }
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      for (;;) { // a folder is read some of it at a time
        const some = await new Promise<FileSystemEntry[]>((done, fail) => reader.readEntries(done, fail));
        if (some.length === 0) return;
        await Promise.all(some.map(visit));
      }
    };
    await Promise.all([...items].filter(({ kind }) => kind === "file").map((item) => {
      const entry = item.webkitGetAsEntry(), file = item.getAsFile();
      if (entry) return visit(entry);
      if (file) found.push({ path: file.name, file });
    }));
    return found;
  }

  private async read(coming: Promise<{ path: string; file: File }[]>): Promise<void> {
    this.isBusy = true;
    this.show("Reading the map…");
    try {
      const files = await coming;
      const [only] = files;
      if (!only) throw new Error("there is nothing in it");
      if (files.length === 1 && /\.json$/i.test(only.path)) {
        const text = await only.file.text();
        if (AddMap.isGame(text)) {
          this.dialog.close();
          this.openGame(text);
          return;
        }
      }
      const data = await Promise.all(files.map(async ({ path, file }) => [path, new Uint8Array(await file.arrayBuffer())] as const));
      const folder = only.path.includes("/") ? only.path.split("/")[0] : only.path;
      const map = files.length === 1 ? MapFiles.fromFile(...data[0]) : new MapFiles(new Map(data), MapFiles.title(folder));
      const report = await MapReport.of(map, async (title) => {
        this.show(`Checking ${title}. The page can’t respond until it’s done.`);
        await new Promise((painted) => setTimeout(painted, 30));
      });
      this.offer(map, report);
    } catch (error) {
      this.show("That map can’t be added", Html.make("p", {}, `${(error as Error).message.replace(/^./, (c) => c.toUpperCase())}.`), this.buttons());
    } finally {
      this.isBusy = false;
    }
  }

  private static isGame(text: string): boolean {
    try {
      const saved = JSON.parse(text);
      return Boolean(saved.game && saved.map);
    } catch {
      return false;
    }
  }

  private show(title: string, ...inside: (Node | string)[]): void {
    this.dialog.replaceChildren(Html.make("h2", {}, title), ...inside);
    if (!this.dialog.open) this.dialog.showModal();
  }

  private buttons(...before: HTMLElement[]): HTMLElement {
    return Html.make("div", { className: "row" }, ...before, Html.button("Close", () => this.dialog.close()));
  }

  /** Shows what the checks say, and lets the GM add the map. */
  private offer(map: MapFiles, report: MapReport): void {
    const [fix, ask] = [report.count("fix"), report.count("ask")];
    const things = (n: number) => `${n} thing${n > 1 ? "s" : ""}`;
    const summary = fix > 0 ? `${things(fix)} would get in the way of play${ask > 0 ? `, and ${things(ask)} may not be meant` : ""}.`
      : ask > 0 ? `It will play. ${things(ask)} may not be meant.` : "Everything about it fits.";
    const old = this.maps().find(({ folder }) => folder === `my-maps/${map.folderName}`);
    const copy = Html.button("Copy report for its maker", async () => {
      await navigator.clipboard.writeText(report.toString());
      copy.textContent = "Copied";
    });
    const add = Html.button(old ? "Replace my map" : "Add to my maps", () => void this.keep(map, report));
    add.className = "main";
    add.autofocus = true;
    this.show(map.info.scene,
      Html.make("p", {}, summary, old ? ` You already have a map called “${old.title}”, which this would replace.` : ""),
      AddMap.findings(report),
      this.buttons(...(report.scene ? [add] : []), copy));
  }

  private static findings(report: MapReport): HTMLElement {
    const list = Html.make("div", { className: "findings" });
    for (const level of ["fix", "ask", "fine"] as const) {
      const items = report.sections.flatMap(({ title, findings }) => findings.filter((finding) => finding.level === level)
        .map(({ text }) => Html.make("li", {}, Html.make("b", {}, `${title}:`), ` ${text}`)));
      if (items.length === 0) continue;
      const section = Html.make("details", { open: level !== "fine" }, Html.make("summary", {}, `${MapReport.HEADINGS[level]} (${items.length})`), Html.make("ul", {}, ...items));
      list.append(section);
    }
    return list;
  }

  private async keep(map: MapFiles, { scene }: MapReport): Promise<void> {
    this.isBusy = true;
    this.show(`Adding ${map.info.scene}…`);
    try {
      await MapList.add(map.folderName, MapFiles.zip(new Map([...map.converted(), ...scene?.keepSquares() ?? []])));
      this.dialog.close();
      this.added(`my-maps/${map.folderName}`);
    } catch (error) {
      this.show("That map can’t be added", Html.make("p", {}, `${(error as Error).message}.`), this.buttons());
    } finally {
      this.isBusy = false;
    }
  }
}
