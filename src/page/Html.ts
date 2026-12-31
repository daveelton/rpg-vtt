/** Short ways to make the page's controls. */
export class Html {
  static make<K extends keyof HTMLElementTagNameMap>(
    tag: K, properties: Partial<HTMLElementTagNameMap[K]> = {}, ...inside: (Node | string)[]
  ): HTMLElementTagNameMap[K] {
    const element = Object.assign(document.createElement(tag), properties);
    element.append(...inside);
    return element;
  }

  static button(text: string, onclick: () => void): HTMLButtonElement {
    return Html.make("button", { type: "button", textContent: text, onclick });
  }

/** A button that changes its words at the first click, and acts on a second one soon after. */
  static askingTwice(text: string, question: string, act: () => void): HTMLButtonElement {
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

  static tick(text: string, onchange: (on: boolean) => void): { row: HTMLElement; input: HTMLInputElement } {
    const input = Html.make("input", { type: "checkbox" });
    input.onchange = () => onchange(input.checked);
    return { row: Html.make("label", {}, input, ` ${text}`), input };
  }

  /** A box for a whole number of squares. Gives undefined when it is empty. */
  static squares(text: string, onchange: (value: number | undefined) => void, least = 0): { row: HTMLElement; input: HTMLInputElement } {
    const input = Html.make("input", { type: "number", min: String(least), max: "99", step: "1" });
    input.oninput = () => {
      if (input.value === "") onchange(undefined);
      else if (input.validity.valid) onchange(input.valueAsNumber);
    };
    return { row: Html.make("label", {}, `${text} `, input), input };
  }
}
