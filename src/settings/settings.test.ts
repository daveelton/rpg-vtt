import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { RuleSet } from "../regions/RuleSet.ts";
import { USUAL_RULES } from "../squares/SquareMap.ts";
import { Settings } from "./Settings.ts";

const kept = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => kept.set(key, text) } });
beforeEach(() => kept.clear());

test("choosing a rule set fills in the rules, and each can still be changed", () => {
  const settings = new Settings();
  settings.setRanges({ move: 5 });
  settings.ruleSet = RuleSet.named("d20");
  assert.deepEqual([settings.rules.everySecondDiagonalIsTwo, settings.ranges.move], [false, 6]);
  settings.setRules({ everySecondDiagonalIsTwo: true });
  const again = new Settings();
  assert.deepEqual([again.ruleSet.name, again.rules, again.ranges], ["d20", settings.rules, settings.ranges], "kept for next time");
  settings.ruleSet = RuleSet.named("swade");
  assert.deepEqual(settings.rules, USUAL_RULES);
});

test("the rules of an older game are taken over once, and never in place of some that were set", () => {
  const settings = new Settings(), fussy = { ...USUAL_RULES, squeezeBelow: 1 };
  settings.takeOver(fussy, { move: 4, run: 8 });
  assert.deepEqual([settings.rules, settings.ranges], [fussy, { move: 4, run: 8 }]);
  settings.takeOver(USUAL_RULES, { move: 6, run: 12 });
  assert.deepEqual(settings.rules, fussy);
});

test("zooming goes to the pointer until the middle is chosen, which is kept and leaves the rules alone", () => {
  const settings = new Settings();
  assert.equal(settings.zoomsTo, "pointer");
  settings.zoomsTo = "middle";
  const again = new Settings();
  assert.deepEqual([again.zoomsTo, again.rules], ["middle", settings.rules]);
  again.ruleSet = RuleSet.named("d20");
  assert.equal(new Settings().zoomsTo, "middle");
});
