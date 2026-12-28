// The settings on the left, made from the table in engine/fields.ts.
import type { Design } from "../engine/design.ts";
import {
  applies,
  FIELD_KEYS,
  fieldOf,
  type Field,
  type FieldKey,
  type Kind,
} from "../engine/fields.ts";
import type { PlacedMark } from "../engine/decor.ts";
import type { LengthUnit } from "../engine/units.ts";
import { h } from "./dom.ts";
import { cellEditor, wallEditor } from "./editors.ts";
import { Inputs, type Simple } from "./inputs.ts";
import { MarksEditor } from "./marks.ts";

export interface Shown {
  design: Design;
  unit: LengthUnit;
}
type Pair = { control: HTMLElement; fill: Row["fill"] };
type Set = (values: Partial<Design>, name?: string) => void;

interface Row {
  key: FieldKey;
  element: HTMLElement;
  /** Puts the design's value into the control. */
  fill: (s: Shown) => void;
}

export class Controls {
  private readonly panel: HTMLElement;
  private readonly set: Set;
  private kind: Kind | undefined;
  private rows: Row[] = [];
  private groups: { element: HTMLDetailsElement; keys: FieldKey[] }[] = [];
  private readonly inputs = new Inputs((key, value) => {
    this.set({ [key]: value }, key);
  });
  private readonly marks = new MarksEditor((marks, name) => {
    this.set({ marks }, name);
  });
  /** Rows that are no setting, shown at the end of a group. */
  private readonly extras: Record<string, HTMLElement>;
  /** Groups the user opened or closed, by name. */
  private readonly open = new Map([
    ["Labels", false],
    ["Texts and pictures", false],
    ["Filaments", false],
    ["Walls", false],
    ["Lid", false],
    ["Outside edge", false],
    ["Grid standard", false],
  ]);

  constructor(panel: HTMLElement, set: Set, extras: Record<string, HTMLElement>) {
    this.panel = panel;
    this.set = set;
    this.extras = extras;
  }

  show(s: Shown): void {
    this.inputs.shown = { of: s.design, unit: s.unit };
    if (s.design.kind !== this.kind) this.make(s.design.kind);
    for (const row of this.rows) {
      row.element.hidden = !applies(row.key, s.design);
      if (!row.element.hidden) row.fill(s);
    }
    for (const g of this.groups) g.element.hidden = !g.keys.some((k) => applies(k, s.design));
  }

  /** Where the texts and pictures of the built design lie. */
  placed(marks: readonly PlacedMark[]): void {
    this.marks.placed(marks);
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

  private row(key: FieldKey): Row {
    const field = fieldOf(key);
    const id = `field-${key}`;
    if (field.type === "marks") {
      this.marks.element.dataset.key = key;
      return {
        key,
        element: this.marks.element,
        fill: (s) => {
          this.marks.show(s.design, s.unit);
        },
      };
    }
    if (field.type === "picture") throw new Error("no design holds a picture of its own");
    const { control, fill } =
      field.type === "set" ? this.drawing(key, field) : this.simple(key, field, id);
    const help =
      field.help === undefined ? [] : [h("p", { class: "help", id: `${id}-help` }, field.help)];
    const wide =
      field.type === "colours" ||
      field.type === "set" ||
      field.type === "text" ||
      field.type === "lengths";
    const label = h(
      field.type === "set" || field.type === "colours" ? "span" : "label",
      { for: field.type === "set" || field.type === "colours" ? undefined : id },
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

  private simple(key: FieldKey, field: Simple, id: string): Pair {
    const { control, fill } = this.inputs.make(key, field, id);
    return {
      control,
      fill: (s) => {
        fill({ of: s.design, unit: s.unit });
      },
    };
  }

  /** Walls or cells to click in a drawing. */
  private drawing(key: FieldKey, field: Field & { type: "set" }): Pair {
    const box = h("div", { class: "editor", role: "group", "aria-label": field.label });
    return {
      control: box,
      fill: (s) => {
        const edit = field.editor === "walls" ? wallEditor : cellEditor;
        const drawing = edit(s.design, (names) => {
          this.set({ [key]: names }, key);
        });
        // Keeps the keyboard where it was.
        const label = box.contains(document.activeElement)
          ? document.activeElement?.getAttribute("aria-label")
          : null;
        box.replaceChildren(drawing);
        if (label) box.querySelector<SVGElement>(`[aria-label="${CSS.escape(label)}"]`)?.focus();
      },
    };
  }
}
