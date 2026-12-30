import type { Game } from "../../game/Game.ts";
import { Html } from "../../page/Html.ts";

/** How movement is counted, for every token. */
export class RulesPanel {
  readonly element: HTMLElement;

  /** onLeftOut: shows or hides the places nobody can get to. */
  constructor(game: Game, onLeftOut: (on: boolean) => void) {
    const { rules, usualRanges } = game;
    const move = Html.squares("Usual move", (value) => { if (value !== undefined) game.setUsualRanges({ move: value }); });
    const run = Html.squares("Usual run", (value) => { if (value !== undefined) game.setUsualRanges({ run: value }); });
    move.input.value = String(usualRanges.move);
    run.input.value = String(usualRanges.run);
    const cost = Html.squares("A challenging square uses", (value) => { if (value) game.setRules({ challengingCost: value }); }, 1);
    cost.input.value = String(rules.challengingCost);
    const diagonals = Html.tick("Every second diagonal counts as two", (on) => game.setRules({ everySecondDiagonalIsTwo: on }));
    diagonals.input.checked = rules.everySecondDiagonalIsTwo;
    const width = Html.make("b");
    const squeeze = Html.make("input", { type: "range", min: "0.5", max: "2", step: "0.05" });
    squeeze.value = String(rules.squeezeBelow);
    const showWidth = () => { width.textContent = `${squeeze.valueAsNumber.toFixed(2)} m`; };
    squeeze.oninput = () => { showWidth(); game.setRules({ squeezeBelow: squeeze.valueAsNumber }); };
    showWidth();
    this.element = Html.make("details", {},
      Html.make("summary", {}, "Rules"), move.row, run.row, cost.row, diagonals.row,
      Html.make("label", {}, "Squeeze if narrower than ", width, squeeze),
      Html.tick("Show places nobody can get to", onLeftOut).row);
  }
}
