import { RuleSet } from "../regions/RuleSet.ts";

/** What the GM has set for the whole app, whatever map is open. Kept in this browser. */
export class Settings {
  private static readonly KEY = "rpg-vtt settings";
  private readonly watchers: (() => void)[] = [];
  private current: { ruleSet: RuleSet; regionStrength: number } = { ruleSet: RuleSet.named(undefined), regionStrength: 0.25 };

  constructor() {
    this.read();
    // Another window has changed them.
    globalThis.addEventListener?.("storage", ({ key }) => {
      if (key !== Settings.KEY) return;
      this.read();
      this.tell();
    });
  }

  private read(): void {
    try {
      const kept = JSON.parse(localStorage.getItem(Settings.KEY) ?? "{}");
      this.current.ruleSet = RuleSet.named(kept.ruleSet);
      if (typeof kept.regionStrength === "number") this.current.regionStrength = kept.regionStrength;
    } catch {
      // nothing worth keeping: start afresh
    }
  }

  watch(watcher: () => void): void {
    this.watchers.push(watcher);
  }

  get ruleSet(): RuleSet {
    return this.current.ruleSet;
  }

  set ruleSet(ruleSet: RuleSet) {
    this.change({ ruleSet });
  }

  /** How solid regions look, from 0 to 1. */
  get regionStrength(): number {
    return this.current.regionStrength;
  }

  set regionStrength(regionStrength: number) {
    this.change({ regionStrength });
  }

  private change(what: Partial<typeof this.current>): void {
    this.current = { ...this.current, ...what };
    try {
      localStorage.setItem(Settings.KEY, JSON.stringify({ ...this.current, ruleSet: this.current.ruleSet.name }));
    } catch {
      // the browser won't keep it, but it still holds until the page is closed
    }
    this.tell();
  }

  private tell(): void {
    for (const watcher of this.watchers) watcher();
  }
}
