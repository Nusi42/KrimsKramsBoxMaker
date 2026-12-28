// The settings on the left, made from the table in engine/fields.ts.
import { defaults, type Design } from "../engine/design.ts";
import {
  applies,
  FIELD_KEYS,
  fieldOf,
  type Field,
  type FieldKey,
  type Kind,
} from "../engine/fields.ts";
import { formatLength, MM_PER_INCH, parseLength, type LengthUnit } from "../engine/units.ts";
import { h } from "./dom.ts";
import { cellEditor, wallEditor } from "./editors.ts";

export interface Shown {
  design: Design;
  unit: LengthUnit;
}
type Set = (values: Partial<Design>, name?: string) => void;

interface Row {
  key: FieldKey;
  element: HTMLElement;
  /** Puts the design's value into the control. */
  fill: (s: Shown) => void;
}

/** A finer step with Alt, a coarser one with Shift. */
function stepOf(field: Field & { type: "number" }, unit: LengthUnit, e: KeyboardEvent): number {
  const inches = field.step >= 1 ? 1 / 16 : 1 / 128;
  const step = field.unit === "length" && unit === "in" ? inches * MM_PER_INCH : field.step;
  return step * (e.shiftKey ? 10 : 1);
}

export class Controls {
  private readonly panel: HTMLElement;
  private readonly set: Set;
  private kind: Kind | undefined;
  private rows: Row[] = [];
  private groups: { element: HTMLDetailsElement; keys: FieldKey[] }[] = [];
  private shown: Shown = { design: defaults, unit: "mm" };
  /** Rows that are no setting, shown at the end of a group. */
  private readonly extras: Record<string, HTMLElement>;
  /** Groups the user opened or closed, by name. */
  private readonly open = new Map([
    ["Labels", false],
    ["Walls", false],
    ["Lid", false],
    ["Grid standard", false],
  ]);

  constructor(panel: HTMLElement, set: Set, extras: Record<string, HTMLElement>) {
    this.panel = panel;
    this.set = set;
    this.extras = extras;
  }

  show(s: Shown): void {
    this.shown = s;
    if (s.design.kind !== this.kind) this.make(s.design.kind);
    for (const row of this.rows) {
      row.element.hidden = !applies(row.key, s.design);
      if (!row.element.hidden) row.fill(s);
    }
    for (const g of this.groups) g.element.hidden = !g.keys.some((k) => applies(k, s.design));
  }

  private make(kind: Kind): void {
    this.kind = kind;
    this.rows = [];
    this.groups = [];
    const keys = FIELD_KEYS.filter((k) => fieldOf(k).kinds.includes(kind));
    const names = [...new Set(keys.map((k) => fieldOf(k).group))];
    this.panel.replaceChildren(
      ...names.map((name) => {
        const rows = keys.filter((k) => fieldOf(k).group === name).map((k) => this.row(k));
        const extra = this.extras[name];
        const element = h(
          "details",
          { class: "group", open: this.open.get(name) ?? true },
          h("summary", {}, name),
          h("div", { class: "rows" }, ...rows.map((r) => r.element), ...(extra ? [extra] : [])),
        );
        element.addEventListener("toggle", () => this.open.set(name, element.open));
        this.rows.push(...rows);
        this.groups.push({ element, keys: rows.map((r) => r.key) });
        return element;
      }),
    );
  }

  private put(key: FieldKey, value: unknown): void {
    this.set({ [key]: value }, key);
  }

  private row(key: FieldKey): Row {
    const field = fieldOf(key);
    const id = `field-${key}`;
    const { control, fill } = this.control(key, field, id);
    const help =
      field.help === undefined ? [] : [h("p", { class: "help", id: `${id}-help` }, field.help)];
    const wide = field.type === "set" || field.type === "text" || field.type === "lengths";
    const label = h(
      field.type === "set" ? "span" : "label",
      { for: field.type === "set" ? undefined : id },
      field.label,
    );
    const element = h(
      "div",
      { class: `row ${field.type}${wide ? " wide" : ""}`, "data-key": key },
      label,
      control,
      ...help,
    );
    return { key, element, fill };
  }

  private control(
    key: FieldKey,
    field: Field,
    id: string,
  ): { control: HTMLElement; fill: Row["fill"] } {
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
        return { control: input, fill: (s) => (input.checked = s.design[key] === true) };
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
        return { control: input, fill: (s) => (input.value = String(s.design[key])) };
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
          fill: (s) => {
            // Not while typing: it would move the cursor.
            if (input.value !== s.design[key]) input.value = String(s.design[key]);
          },
        };
      }
      case "lengths":
        return this.typed(id, described, {
          text: (s) =>
            (s.design[key] as readonly number[]).map((n) => formatLength(n, s.unit)).join("; "),
          read: (text) => {
            const all = text
              .split(";")
              .filter((t) => t.trim() !== "")
              .map((t) => parseLength(t, this.shown.unit));
            return all.every((n) => n !== undefined && n > 0) ? all : undefined;
          },
          put: (v) => {
            this.put(key, v);
          },
        });
      case "number":
        return this.number(key, field, id, described);
      case "set": {
        const box = h("div", { class: "editor", role: "group", "aria-label": field.label });
        return {
          control: box,
          fill: (s) => {
            const edit = field.editor === "walls" ? wallEditor : cellEditor;
            const drawing = edit(s.design, (names) => {
              this.put(key, names);
            });
            // Keeps the keyboard where it was.
            const label = box.contains(document.activeElement)
              ? document.activeElement?.getAttribute("aria-label")
              : null;
            box.replaceChildren(drawing);
            if (label)
              box.querySelector<SVGElement>(`[aria-label="${CSS.escape(label)}"]`)?.focus();
          },
        };
      }
    }
  }

  /** A text box that takes a value on Enter or when left, and shows what it cannot read. */
  private typed(
    id: string,
    described: string | undefined,
    o: {
      text: (s: Shown) => string;
      read: (text: string) => unknown;
      put: (value: unknown) => void;
    },
  ): { control: HTMLInputElement; fill: Row["fill"] } {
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
      fill: (s) => {
        if (document.activeElement === input && input.getAttribute("aria-invalid")) return;
        input.removeAttribute("aria-invalid");
        input.value = o.text(s);
      },
    };
  }

  private number(
    key: FieldKey,
    field: Field & { type: "number" },
    id: string,
    described: string | undefined,
  ): { control: HTMLElement; fill: Row["fill"] } {
    const length = field.unit === "length";
    const { control: input, fill } = this.typed(id, described, {
      text: (s) => (length ? formatLength(s.design[key] as number, s.unit) : String(s.design[key])),
      read: (text) => {
        if (length) return parseLength(text, this.shown.unit);
        const n = Number(text.replace(",", "."));
        return text.trim() === "" || !Number.isFinite(n) ? undefined : n;
      },
      put: (v) => {
        this.put(key, v);
      },
    });
    const step = (by: number) => {
      this.put(key, Number(((this.shown.design[key] as number) + by).toFixed(6)));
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
        fill: (s) => {
          suffix.textContent = s.unit;
          fill(s);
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
