// One control for each type of setting: how it is typed, checked and shown.
import { parseColour } from "../engine/colour.ts";
import { MAX_FILAMENTS } from "../engine/design.ts";
import type { Field } from "../engine/fields.ts";
import { formatLength, MM_PER_INCH, parseLength, type LengthUnit } from "../engine/units.ts";
import { h } from "./dom.ts";

/** Settings of any kind by their names, and the unit lengths are shown in. */
export interface Values {
  of: Readonly<Record<string, unknown>>;
  unit: LengthUnit;
}
type NumberField = Field & { type: "number" };
export interface Control {
  control: HTMLElement;
  /** Puts the value into the control. */
  fill: (v: Values) => void;
}
export type Simple = Exclude<Field, { type: "set" | "marks" | "picture" }>;

/** A coarser step with Shift. */
function stepOf(field: NumberField, unit: LengthUnit, e: KeyboardEvent): number {
  const inches = field.step >= 1 ? 1 / 16 : 1 / 128;
  const step = field.unit === "length" && unit === "in" ? inches * MM_PER_INCH : field.step;
  return step * (e.shiftKey ? 10 : 1);
}

/** Makes the controls of one list of settings. */
export class Inputs {
  /** What is shown now, to step from and to read units by. */
  shown: Values = { of: {}, unit: "mm" };
  private readonly put: (key: string, value: unknown) => void;

  constructor(put: (key: string, value: unknown) => void) {
    this.put = put;
  }

  make(key: string, field: Simple, id: string): Control {
    const described = field.help === undefined ? undefined : `${id}-help`;
    switch (field.type) {
      case "bool": {
        const input = h("input", {
          type: "checkbox",
          id,
          role: "switch",
          "aria-describedby": described,
        });
        input.addEventListener("change", () => {
          this.put(key, input.checked);
        });
        return { control: input, fill: (v) => (input.checked = v.of[key] === true) };
      }
      case "choice": {
        const input = h(
          "select",
          { id, "aria-describedby": described },
          ...field.options.map((o) => h("option", { value: o.value }, o.label)),
        );
        input.addEventListener("change", () => {
          this.put(key, input.value);
        });
        return { control: input, fill: (v) => (input.value = String(v.of[key])) };
      }
      case "text": {
        const input = h("input", {
          type: "text",
          id,
          maxlength: field.max,
          "aria-describedby": described,
        });
        input.addEventListener("input", () => {
          this.put(key, input.value);
        });
        return {
          control: input,
          fill: (v) => {
            // Not while typing: it would move the cursor.
            if (input.value !== v.of[key]) input.value = String(v.of[key]);
          },
        };
      }
      case "lengths":
        return this.typed(id, described, {
          text: (v) =>
            (v.of[key] as readonly number[]).map((n) => formatLength(n, v.unit)).join("; "),
          read: (text) => {
            const all = text
              .split(";")
              .filter((t) => t.trim() !== "")
              .map((t) => parseLength(t, this.shown.unit));
            return all.every((n) => n !== undefined && n > 0) ? all : undefined;
          },
          put: (value) => {
            this.put(key, value);
          },
        });
      case "colour":
        return this.colour(key, id, described);
      case "colours":
        return this.colours(key, field, id);
      case "number":
        return this.number(key, field, id, described);
    }
  }

  /** A text box that takes a value on Enter or when left, and shows what it cannot read. */
  private typed(
    id: string,
    described: string | undefined,
    o: {
      text: (v: Values) => string;
      read: (text: string) => unknown;
      put: (value: unknown) => void;
    },
  ): { control: HTMLInputElement; fill: Control["fill"] } {
    const input = h("input", {
      type: "text",
      id,
      inputmode: "decimal",
      autocomplete: "off",
      "aria-describedby": described,
    });
    const take = () => {
      if (input.value === o.text(this.shown)) {
        input.removeAttribute("aria-invalid");
        return;
      }
      const value = o.read(input.value);
      if (value === undefined) {
        input.setAttribute("aria-invalid", "true");
        return;
      }
      input.removeAttribute("aria-invalid");
      o.put(value);
      // The value may have been moved to a limit.
      input.value = o.text(this.shown);
    };
    input.addEventListener("change", take);
    input.addEventListener("focus", () => {
      input.select();
    });
    return {
      control: input,
      fill: (v) => {
        if (document.activeElement === input && input.getAttribute("aria-invalid")) return;
        input.removeAttribute("aria-invalid");
        input.value = o.text(v);
      },
    };
  }

  private number(
    key: string,
    field: NumberField,
    id: string,
    described: string | undefined,
  ): Control {
    const length = field.unit === "length";
    const { control: input, fill } = this.typed(id, described, {
      text: (v) => (length ? formatLength(v.of[key] as number, v.unit) : String(v.of[key])),
      read: (text) => {
        if (length) return parseLength(text, this.shown.unit);
        const n = Number(text.replace(",", "."));
        return text.trim() === "" || !Number.isFinite(n) ? undefined : n;
      },
      put: (value) => {
        this.put(key, value);
      },
    });
    const step = (by: number) => {
      this.put(key, Number(((this.shown.of[key] as number) + by).toFixed(6)));
    };
    input.addEventListener("keydown", (e) => {
      const way = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
      if (way === 0) return;
      e.preventDefault();
      step(way * stepOf(field, this.shown.unit, e));
    });
    if (length) {
      const suffix = h("span", { class: "unit" });
      return {
        control: h("span", { class: "number" }, input, suffix),
        fill: (v) => {
          suffix.textContent = v.unit;
          fill(v);
        },
      };
    }
    const button = (text: string, name: string, by: number) => {
      const b = h(
        "button",
        { type: "button", tabindex: -1, "aria-label": `${field.label}: ${name}` },
        text,
      );
      b.addEventListener("click", () => {
        step(by);
      });
      return b;
    };
    return {
      control: h(
        "span",
        { class: "number steps" },
        button("−", "less", -field.step),
        input,
        button("+", "more", field.step),
      ),
      fill,
    };
  }

  /** A colour typed as text or picked; `take` gets it, or "" when the text is emptied. */
  private swatch(
    id: string,
    label: string | undefined,
    described: string | undefined,
    take: (colour: string) => void,
  ) {
    const text = this.typed(id, described, {
      text: (v) => (typeof v.of[id] === "string" ? v.of[id] : ""),
      read: (t) => (t.trim() === "" ? "" : parseColour(t)),
      put: (value) => {
        take(String(value));
      },
    });
    text.control.inputMode = "text";
    if (label !== undefined) text.control.setAttribute("aria-label", label);
    const picker = h("input", { type: "color", "aria-label": `${label ?? "Colour"}: pick` });
    picker.addEventListener("change", () => {
      take(picker.value);
    });
    return {
      control: h("span", { class: "swatch" }, picker, text.control),
      fill: (colour: string, otherwise = "#ffffff") => {
        text.fill({ of: { [id]: colour }, unit: this.shown.unit });
        picker.value = colour === "" ? otherwise : colour;
      },
    };
  }

  private colour(key: string, id: string, described: string | undefined): Control {
    const { control, fill } = this.swatch(id, undefined, described, (colour) => {
      this.put(key, colour);
    });
    return {
      control,
      fill: (v) => {
        fill(String(v.of[key]));
      },
    };
  }

  /** A list of colours to add to, change and take from. */
  private colours(key: string, field: Simple, id: string): Control {
    const list = h("ol", { class: "colours" });
    const now = () => this.shown.of[key] as readonly string[];
    const add = h("button", { type: "button", id }, "Add a filament");
    add.addEventListener("click", () => {
      const all = now();
      this.put(key, [...all, all.length === 0 ? "#e8743b" : "#ffffff"]);
      list.querySelector<HTMLInputElement>("li:last-child input[type=text]")?.focus();
    });
    return {
      control: h(
        "div",
        { class: "filaments", role: "group", "aria-label": field.label },
        list,
        add,
      ),
      fill: (v) => {
        const all = v.of[key] as readonly string[];
        add.disabled = all.length >= MAX_FILAMENTS;
        const rows = [...list.children].map((row) => (row as HTMLElement).dataset.colour);
        if (rows.join() === all.join()) return;
        list.replaceChildren(
          ...all.map((colour, i) => {
            const name = `Filament ${i + 1}`;
            const { control, fill } = this.swatch(`${id}-${i}`, name, undefined, (to) => {
              // Emptied, it goes.
              this.put(key, to === "" ? now().toSpliced(i, 1) : now().toSpliced(i, 1, to));
            });
            fill(colour);
            const remove = h("button", { type: "button", "aria-label": `Remove ${name}` }, "×");
            remove.addEventListener("click", () => {
              this.put(key, now().toSpliced(i, 1));
            });
            return h("li", { "data-colour": colour }, control, remove);
          }),
        );
      },
    };
  }
}
