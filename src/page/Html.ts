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

  /** A button that asks at the first click, in a colour that stands out, and acts on a second one soon after. */
  static askingTwice(text: string, question: string, act: () => void): HTMLButtonElement {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = (asking: boolean) => {
      clearTimeout(timer);
      timer = asking ? setTimeout(() => ask(false), 10_000) : undefined;
      button.textContent = asking ? question : text;
      button.classList.toggle("asking", asking);
    };
    const button = Html.button(text, () => {
      const sure = timer !== undefined;
      ask(!sure);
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
  static squares(text: string, onchange: (value: number | undefined) => void, least = 0, step = 1): { row: HTMLElement; input: HTMLInputElement } {
    const input = Html.make("input", { type: "number", min: String(least), max: "99", step: String(step) });
    input.oninput = () => {
      if (input.value === "") onchange(undefined);
      else if (input.validity.valid) onchange(input.valueAsNumber);
    };
    return { row: Html.make("label", {}, `${text} `, input), input };
  }
}
