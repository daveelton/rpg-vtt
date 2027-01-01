import { Html } from "../../page/Html.ts";

/** Saving the game to a file, opening one, and starting a map afresh. */
export class GamePanel {
  private readonly note = Html.make("small");
  /** What can only be done with a game open. */
  private readonly needGame: readonly HTMLButtonElement[];
  private readonly show: () => void;

  /** page: where it goes. show: brings that into view. */
  constructor(page: HTMLElement, show: () => void, actions: { save(): void; open(text: string): void; restart(): void }) {
    this.show = show;
    const file = Html.make("input", { type: "file", accept: ".json,application/json", hidden: true });
    file.onchange = async () => {
      const [chosen] = file.files ?? [];
      file.value = ""; // so that the same file can be chosen again
      if (chosen) actions.open(await chosen.text());
    };
    const save = Html.button("Save to a file", actions.save);
    const restart = Html.askingTwice("Start again", "Lose this game and start again?", actions.restart);
    this.needGame = [save, restart];
    page.append(save, Html.button("Open a file…", () => file.click()), file, restart, this.note);
    this.follow(undefined);
  }

  /** title: the map whose game is open, or nothing while there is none. */
  follow(title: string | undefined): void {
    for (const button of this.needGame) button.disabled = !title;
    this.note.textContent = title ? `${title}. Saved in this browser as you play.` : "";
  }

  /** Something the GM should know about the game. */
  tell(text: string): void {
    this.note.textContent = text;
    this.show();
  }
}
