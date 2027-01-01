import { Html } from "../../page/Html.ts";
import { RuleSet } from "../../regions/RuleSet.ts";
import type { Settings, ZoomsTo } from "../../settings/Settings.ts";

/** What holds for the whole app, whatever map is open: the rule set, how movement is counted, how regions look, and how the view zooms. */
export class SettingsPanel {
  /** page: where it goes. */
  constructor(page: HTMLElement, settings: Settings) {
    const ruleSet = Html.make("select", { title: "Sets everything else here that depends on the rules" }, ...RuleSet.ALL.map(({ name, title }) => new Option(title, name)));
    ruleSet.onchange = () => { settings.ruleSet = RuleSet.named(ruleSet.value); };
    const strength = Html.make("input", { type: "range", min: "0.05", max: "0.8", step: "0.05" });
    strength.oninput = () => { settings.regionStrength = strength.valueAsNumber; };
    const zoom = Html.make("select", { title: "In the players’ window too" }, new Option("the pointer", "pointer"), new Option("the middle of the window", "middle"));
    zoom.onchange = () => { settings.zoomsTo = zoom.value as ZoomsTo; };

    const move = Html.squares("Usual move", (value) => { if (value !== undefined) settings.setRanges({ move: value }); });
    const run = Html.squares("Usual run", (value) => { if (value !== undefined) settings.setRanges({ run: value }); });
    const cost = Html.squares("A challenging square uses", (value) => { if (value) settings.setRules({ challengingCost: value }); }, 1);
    const climb = Html.squares("Each square up an easy climb uses", (value) => { if (value) settings.setRules({ easyClimbCost: value }); }, 0.5, 0.5);
    climb.row.title = "A ladder, rigging or anything else that the map says is easy to climb. What is counted is the height, so a 3 m ladder is a square and a half.";
    const diagonals = Html.tick("Every second diagonal counts as two", (on) => settings.setRules({ everySecondDiagonalIsTwo: on }));
    const width = Html.make("b");
    const squeeze = Html.make("input", { type: "range", min: "0.5", max: "2", step: "0.05" });
    squeeze.oninput = () => settings.setRules({ squeezeBelow: squeeze.valueAsNumber });

    const show = () => {
      const { rules, ranges } = settings;
      const put = (input: HTMLInputElement | HTMLSelectElement, value: string | number) => {
        if (input !== document.activeElement || input === ruleSet) input.value = String(value); // not while it is being typed in
      };
      put(ruleSet, settings.ruleSet.name);
      put(strength, settings.regionStrength);
      zoom.value = settings.zoomsTo;
      put(move.input, ranges.move);
      put(run.input, ranges.run);
      put(cost.input, rules.challengingCost);
      put(climb.input, rules.easyClimbCost);
      put(squeeze, rules.squeezeBelow);
      diagonals.input.checked = rules.everySecondDiagonalIsTwo;
      width.textContent = `${rules.squeezeBelow.toFixed(2)} m`;
    };
    show();
    settings.watch(show);
    const row = (...inside: Node[]) => Html.make("div", { className: "controls" }, ...inside);
    page.append(
      row(Html.make("label", {}, "Rule set ", ruleSet), Html.make("label", {}, "How solid regions look ", strength), Html.make("label", {}, "Zoom towards ", zoom), Html.make("small", {}, "These hold for every map.")),
      row(move.row, run.row, cost.row, climb.row, diagonals.row, Html.make("label", {}, "Squeeze if narrower than ", width, squeeze)));
  }
}
