import type { Ranges } from "../game/Token.ts";
import { RuleSet } from "../regions/RuleSet.ts";
import type { CountingRules } from "../squares/SquareMap.ts";

/** Where turning the wheel takes the view: to what is under the pointer, or to what is in the middle of the window. */
export type ZoomsTo = "pointer" | "middle";

/** What the GM has set for the whole app, whatever map is open. Kept in this browser. */
export class Settings {
  private static readonly KEY = "rpg-vtt settings";
  private readonly watchers: (() => void)[] = [];
  /** rules and ranges: only once they have been set. Until then they are the rule set's. */
  private current: { ruleSet: RuleSet; regionStrength: number; zoomsTo: ZoomsTo; rules?: CountingRules; ranges?: Ranges } = { ruleSet: RuleSet.named(undefined), regionStrength: 0.25, zoomsTo: "pointer" };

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
      this.current.zoomsTo = kept.zoomsTo === "middle" ? "middle" : "pointer";
      const { rules, ranges } = this.current.ruleSet;
      this.current.rules = kept.rules && { ...rules, ...kept.rules };
      this.current.ranges = kept.ranges && { ...ranges, ...kept.ranges };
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

  /** Takes its way of counting movement too, in place of whatever was set. */
  set ruleSet(ruleSet: RuleSet) {
    this.change({ ruleSet, rules: ruleSet.rules, ranges: ruleSet.ranges });
  }

  /** How movement is counted, for every token. */
  get rules(): CountingRules {
    return this.current.rules ?? this.ruleSet.rules;
  }

  setRules(rules: Partial<CountingRules>): void {
    this.change({ rules: { ...this.rules, ...rules }, ranges: this.ranges });
  }

  /** The ranges of any token that has none of its own. */
  get ranges(): Ranges {
    return this.current.ranges ?? this.ruleSet.ranges;
  }

  setRanges(ranges: Partial<Ranges>): void {
    this.change({ rules: this.rules, ranges: { ...this.ranges, ...ranges } });
  }

  /** Takes the rules of a game from when each had its own, unless some have been set since. */
  takeOver(rules: CountingRules, ranges: Ranges): void {
    if (!this.current.rules) this.change({ rules, ranges });
  }

  /** How solid regions look, from 0 to 1. */
  get regionStrength(): number {
    return this.current.regionStrength;
  }

  set regionStrength(regionStrength: number) {
    this.change({ regionStrength });
  }

  get zoomsTo(): ZoomsTo {
    return this.current.zoomsTo;
  }

  set zoomsTo(zoomsTo: ZoomsTo) {
    this.change({ zoomsTo });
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
