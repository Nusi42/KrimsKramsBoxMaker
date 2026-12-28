// One control for each type of setting: how it is typed, checked and shown.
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
}
