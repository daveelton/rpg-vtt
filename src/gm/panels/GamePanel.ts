import { Html } from "../../page/Html.ts";

/** Saving to a file, opening one, and starting a map afresh. */
export class GamePanel {
  readonly element: HTMLElement;
  private readonly note = Html.make("small", {}, "Saved in this browser as you play.");

  constructor(actions: { save(): void; open(text: string): void; restart(): void }) {
    const file = Html.make("input", { type: "file", accept: ".json,application/json", hidden: true });
    file.onchange = async () => {
      const [chosen] = file.files ?? [];
      file.value = ""; // so that the same file can be chosen again
      if (chosen) actions.open(await chosen.text());
    };
    this.element = Html.make("details", {},
      Html.make("summary", {}, "This game"), this.note,
      Html.make("div", { className: "column" },
        Html.button("Save to a file", actions.save), Html.button("Open a file…", () => file.click()), file,
        GamePanel.askingTwice("Start again", "Lose this game and start again?", actions.restart)));
  }

  /** Something the GM should know about the game. */
  tell(text: string): void {
    this.note.textContent = text;
    this.element.setAttribute("open", "");
  }

  /** A button that changes its words at the first click, and acts on a second one soon after. */
  private static askingTwice(text: string, question: string, act: () => void): HTMLButtonElement {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const button = Html.button(text, () => {
      const sure = timer !== undefined;
      clearTimeout(timer);
      timer = sure ? undefined : setTimeout(() => { timer = undefined; button.textContent = text; }, 4000);
      button.textContent = sure ? text : question;
      if (sure) act();
    });
    return button;
  }
}
