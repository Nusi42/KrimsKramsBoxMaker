// One control for each type of setting: how it is typed, checked and shown.
import { BODY_COLOUR, parseColour, SECOND_COLOUR } from "../engine/colour.ts";
import { MAX_FILAMENTS } from "../engine/design.ts";
import { ANCHORS, type Field } from "../engine/fields.ts";
import { formatLength, MM_PER_INCH, parseLength, type LengthUnit } from "../engine/units.ts";
import { h } from "./dom.ts";
import { t } from "./lang.ts";
import { hasIcon, icon } from "./icons.ts";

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
export type Simple = Exclude<Field, { type: "set" | "marks" | "picture" | "elements" }>;

/** A coarser step with Shift. */
function stepOf(field: NumberField, unit: LengthUnit, e: KeyboardEvent): number {
  const inches = field.step >= 1 ? 1 / 16 : 1 / 128;
  const step = field.unit === "length" && unit === "in" ? inches * MM_PER_INCH : field.step;
  return step * (e.shiftKey ? 10 : 1);
}

/**
 * Lengths one feels for rather than knows get a slider beside the number. It
 * goes as far as is usual, in mm; the number takes more.
 */
const SLIDERS: Record<string, number> = {
  wall: 4,
  floor: 6,
  floorEdge: 10,
  cornerRadius: 20,
  dividerThickness: 4,
  scoopRadius: 40,
  labelDepth: 30,
  lidThickness: 6,
  gripWidth: 120,
  gripHeight: 40,
  patternCell: 30,
  patternRib: 6,
  patternBorder: 20,
  panel: 4,
  edge: 30,
  edgeHeight: 30,
  edgeCorner: 30,
  holeSpacing: 10,
  jointClearance: 0.5,
  rimPlay: 0.5,
  wallPlay: 0.5,
  lidClearance: 1,
  holeClearance: 2,
  platePlay: 0.5,
  stackGap: 0.6,
  "mark-size": 100,
  "mark-grow": 2,
};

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
        if (field.options === ANCHORS) return this.pad(key, field, id, described);
        if (field.options.every((o) => hasIcon(`${key}-${o.value}`)))
          return this.segments(key, field, id, described);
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

  /** A radio button for each choice; `inside` is what is seen of it. */
  private radios(
    key: string,
    field: Field & { type: "choice" },
    id: string,
    inside: (value: string) => Node[] = () => [],
  ) {
    return field.options.map(({ value, label }) => {
      const input = h("input", { type: "radio", name: id, value, "aria-label": label });
      input.addEventListener("change", () => {
        this.put(key, value);
      });
      return {
        value,
        label,
        input,
        element: h("label", { title: label }, input, ...inside(value)),
      };
    });
  }

  /** A choice of few, each as an icon, with the name of the chosen one below. */
  private segments(
    key: string,
    field: Field & { type: "choice" },
    id: string,
    described: string | undefined,
  ): Control {
    const word = h("span", { class: "word", "aria-hidden": "true" });
    const all = this.radios(key, field, id, (value) => {
      const name = `${key}-${value}`;
      return hasIcon(name) ? [icon(name)] : [];
    });
    return {
      control: h(
        "div",
        { id, role: "radiogroup", "aria-label": field.label, "aria-describedby": described },
        h("div", { class: "segments" }, ...all.map((a) => a.element)),
        word,
      ),
      fill: (v) => {
        for (const a of all) {
          a.input.checked = a.value === v.of[key];
          if (a.input.checked) word.textContent = t(a.label);
        }
      },
    };
  }

  /** The sides and corners, laid out like the thing itself from above. */
  private pad(
    key: string,
    field: Field & { type: "choice" },
    id: string,
    described: string | undefined,
  ): Control {
    const all = this.radios(key, field, id);
    return {
      control: h(
        "div",
        {
          id,
          class: "pad",
          role: "radiogroup",
          "aria-label": field.label,
          "aria-describedby": described,
        },
        ...all.map((a) => a.element),
      ),
      fill: (v) => {
        for (const a of all) a.input.checked = a.value === v.of[key];
      },
    };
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
      const now = this.shown.of[key] as number;
      const whole = by > 0 ? Math.floor(now) + 1 : Math.ceil(now) - 1;
      this.put(key, field.whole ? Math.max(field.min, whole) : Number((now + by).toFixed(6)));
    };
    input.addEventListener("keydown", (e) => {
      const way = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
      if (way === 0) return;
      e.preventDefault();
      step(way * stepOf(field, this.shown.unit, e));
    });
    if (length) {
      const suffix = h("span", { class: "unit" });
      const far = SLIDERS[id.replace(/^field-/, "")];
      // The number beside it does the same with the arrow keys, so Tab passes the slider.
      const slider =
        far !== undefined &&
        h("input", {
          type: "range",
          min: field.min,
          max: Math.min(far, field.max),
          step: field.step,
          tabindex: -1,
          "aria-label": field.label,
        });
      if (slider)
        slider.addEventListener("input", () => {
          this.put(key, Number(slider.value));
        });
      return {
        control: h("span", { class: "number" }, ...(slider ? [slider] : []), input, suffix),
        fill: (v) => {
          suffix.textContent = v.unit;
          if (slider) slider.value = String(v.of[key]);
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

  /** A colour typed as text or picked; `now` is the one set, `take` gets the new one. "" is none. */
  private swatch(
    id: string,
    label: string | undefined,
    described: string | undefined,
    now: () => string,
    take: (colour: string) => void,
  ) {
    const text = this.typed(id, described, {
      text: now,
      read: (t) => (t.trim() === "" ? "" : parseColour(t)),
      put: (value) => {
        take(String(value));
      },
    });
    text.control.inputMode = "text";
    if (label !== undefined) text.control.setAttribute("aria-label", t(label));
    const picker = h("input", { type: "color", "aria-label": `${label ?? "Colour"}: pick` });
    picker.addEventListener("change", () => {
      take(picker.value);
    });
    return {
      control: h("span", { class: "swatch" }, picker, text.control),
      fill: () => {
        text.fill(this.shown);
        picker.value = now() || SECOND_COLOUR;
      },
    };
  }

  private colour(key: string, id: string, described: string | undefined): Control {
    return this.swatch(
      id,
      undefined,
      described,
      () => String(this.shown.of[key]),
      (colour) => {
        this.put(key, colour);
      },
    );
  }

  /** A list of colours to add to, change and take from. */
  private colours(key: string, field: Simple, id: string): Control {
    const list = h("ol", { class: "colours" });
    const now = () => this.shown.of[key] as readonly string[];
    const add = h("button", { type: "button", id }, "Add a filament");
    add.addEventListener("click", () => {
      const all = now();
      this.put(key, [...all, all.length === 0 ? BODY_COLOUR : SECOND_COLOUR]);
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
            const { control, fill } = this.swatch(
              `${id}-${i}`,
              name,
              undefined,
              () => now()[i] ?? "",
              (to) => {
                // Emptied, it goes.
                this.put(key, to === "" ? now().toSpliced(i, 1) : now().toSpliced(i, 1, to));
              },
            );
            fill();
            const remove = h(
              "button",
              { type: "button", "aria-label": `Remove filament ${i + 1}` },
              "×",
            );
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
