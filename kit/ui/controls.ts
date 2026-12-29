// The controls of a settings panel. They hold no settings: the app hands in what
// is shown and hears what the user wants. All texts come translated.
import { button, h } from "./dom.ts";
import { COMMON, draw } from "./icons.ts";

/** A mark that opens an explanation below its row; `says` is its name for those who hear it. */
export function explained(text: string, id: string, says: string) {
  const more = h("p", { class: "help", id, hidden: true }, text);
  const mark = button(
    draw(COMMON.help),
    () => {
      more.hidden = !more.hidden;
      mark.setAttribute("aria-expanded", String(!more.hidden));
    },
    { class: "info", "aria-label": says, "aria-expanded": "false", "aria-controls": id },
  );
  return { mark, more };
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  /** What is seen of it; its label otherwise only is a tooltip. */
  inside?: Node;
}

/** A radio button for each choice, in a label of its own. */
export function radios<T extends string>(
  id: string,
  choices: readonly Choice<T>[],
  put: (value: T) => void,
) {
  return choices.map(({ value, label, inside }) => {
    const input = h("input", { type: "radio", name: id, value, "aria-label": label });
    input.addEventListener("change", () => {
      put(value);
    });
    const element = h("label", { title: label }, input, ...(inside ? [inside] : []));
    return { value, label, input, element };
  });
}

export interface Named {
  id: string;
  label: string;
  /** The id of the explanation. */
  described?: string | undefined;
}

/** A choice of few, each as an icon, with the name of the chosen one below. */
export function segments<T extends string>(
  { id, label, described }: Named,
  choices: readonly Choice<T>[],
  put: (value: T) => void,
) {
  const word = h("span", { class: "word", "aria-hidden": "true" });
  const all = radios(id, choices, put);
  return {
    element: h(
      "div",
      { id, role: "radiogroup", "aria-label": label, "aria-describedby": described },
      h("div", { class: "segments" }, ...all.map((a) => a.element)),
      word,
    ),
    show: (value: T) => {
      for (const a of all) {
        a.input.checked = a.value === value;
        if (a.input.checked) word.textContent = a.label;
      }
    },
  };
}

/** A text box that takes a value on Enter or when left, and marks what it cannot read. */
export function typed<V>(o: {
  id: string;
  described?: string | undefined;
  /** What is set, as text. */
  text: () => string;
  /** The value of a text; undefined for one that is none. */
  read: (text: string) => V | undefined;
  put: (value: V) => void;
}) {
  const element = h("input", {
    type: "text",
    id: o.id,
    inputmode: "decimal",
    autocomplete: "off",
    "aria-describedby": o.described,
  });
  element.addEventListener("change", () => {
    const value = element.value === o.text() ? undefined : o.read(element.value);
    if (value === undefined && element.value !== o.text()) {
      element.setAttribute("aria-invalid", "true");
      return;
    }
    element.removeAttribute("aria-invalid");
    if (value === undefined) return;
    o.put(value);
    // The value may have been moved to a limit.
    element.value = o.text();
  });
  element.addEventListener("focus", () => {
    element.select();
  });
  return {
    element,
    show: () => {
      // What cannot be read stays to be corrected.
      if (document.activeElement === element && element.getAttribute("aria-invalid")) return;
      element.removeAttribute("aria-invalid");
      element.value = o.text();
    },
  };
}

/**
 * A slider beside a number. It goes as far as is usual; the number may take
 * more. The number does the same with the arrow keys, so Tab passes the slider.
 */
export function slider(
  o: { label: string; min: number; max: number; step: number },
  put: (value: number) => void,
) {
  const element = h("input", {
    type: "range",
    min: o.min,
    max: o.max,
    step: o.step,
    tabindex: -1,
    "aria-label": o.label,
  });
  element.addEventListener("input", () => {
    put(Number(element.value));
  });
  return {
    element,
    show: (value: number) => {
      element.value = String(value);
    },
  };
}
