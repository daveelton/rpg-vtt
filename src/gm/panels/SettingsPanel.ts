import { Html } from "../../page/Html.ts";
import { RuleSet } from "../../regions/RuleSet.ts";
import type { Settings } from "../../settings/Settings.ts";

/** What holds for the whole app, whatever map is open. */
export class SettingsPanel {
  readonly element: HTMLElement;

  constructor(settings: Settings) {
    const ruleSet = Html.make("select", {}, ...RuleSet.ALL.map(({ name, title }) => new Option(title, name)));
    ruleSet.value = settings.ruleSet.name;
    ruleSet.onchange = () => { settings.ruleSet = RuleSet.named(ruleSet.value); };
    const strength = Html.make("input", { type: "range", min: "0.05", max: "0.8", step: "0.05" });
    strength.value = String(settings.regionStrength);
    strength.oninput = () => { settings.regionStrength = strength.valueAsNumber; };
    this.element = Html.make("details", { open: true },
      Html.make("summary", {}, "Settings"),
      Html.make("label", {}, "Rule set ", ruleSet),
      Html.make("label", {}, "How solid regions look", strength),
      Html.make("small", {}, "These hold for every map."));
  }
}
