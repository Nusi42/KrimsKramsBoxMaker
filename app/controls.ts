// The settings on the left, made from the table in engine/fields.ts.
import { changes, type Design } from "../engine/design.ts";
import type { MarkKey } from "../engine/marks.ts";
import { fieldOf, type Field, type FieldKey, type Kind } from "../engine/fields.ts";
import type { PlacedMark } from "../engine/decor.ts";
import type { LengthUnit } from "../engine/units.ts";
import { h, redraw } from "./dom.ts";
import {
  cellEditor,
  floorsEditor,
  joinedEditor,
  pieceList,
  splitsEditor,
  wallEditor,
} from "./editors.ts";
import { EDGE_KEYS, edgesRow } from "./edges.ts";
import { ElementsEditor } from "./elements.ts";
import { Inputs, type Control } from "./inputs.ts";
import { t } from "./lang.ts";
import { MarksEditor } from "./marks.ts";
import type { Target } from "./pick.ts";
import { heldBy, isExtra, LAYOUT, there, type Extra } from "./layout.ts";
import { rowsOf, type Row } from "./rows.ts";

export interface Shown {
  design: Design;
  unit: LengthUnit;
}
type Set = (values: Partial<Design>, name?: string) => void;

interface Group {
  element: HTMLDetailsElement;
  keys: readonly (FieldKey | Extra)[];
  rows: readonly Row<FieldKey | Extra>[];
  /** What is said where nothing of it applies. */
  instead?: HTMLElement;
  /** Says how much in here is not the standard, for when the group is closed. */
  count: HTMLElement;
}

export class Controls {
  private readonly panel: HTMLElement;
  private readonly set: Set;
  private kind: Kind | undefined;
  private groups: Group[] = [];
  /** Groups the user opened or closed, by kind and name. */
  private readonly open = new Map<string, boolean>();
  private readonly inputs = new Inputs(
    (key, value) => {
      this.set({ [key]: value }, key);
    },
    (values, name) => {
      this.set(values, name);
    },
  );
  private readonly marks = new MarksEditor((marks, name) => {
    this.set({ marks }, name);
  });
  private readonly elements = new ElementsEditor((elements, name) => {
    this.set({ elements }, name);
  });
  /** Rows that are no setting. */
  private readonly extras: Record<Extra, HTMLElement>;

  constructor(panel: HTMLElement, set: Set, extras: Record<Extra, HTMLElement>) {
    this.panel = panel;
    this.set = set;
    this.extras = extras;
  }

  show(s: Shown): void {
    const shown = { of: s.design, unit: s.unit };
    this.inputs.shown = shown;
    if (s.design.kind !== this.kind) this.make(s.design.kind);
    const changed = changes(s.design);
    for (const g of this.groups) {
      for (const row of g.rows) row.show(shown, (key) => there(key, s.design));
      const some = g.keys.some((key) => there(key, s.design));
      g.element.hidden = !some && !g.instead;
      if (g.instead) g.instead.hidden = some;
      const n = g.keys.filter(
        (k) => k in changed && there(k, s.design) && !heldBy(k, s.design),
      ).length;
      g.count.textContent = n === 0 ? "" : t(`${n} changed`);
    }
  }

  /** The group a setting lies in. */
  private groupOf(key: FieldKey): Group | undefined {
    return this.groups.find((g) => g.keys.includes(key));
  }

  /** The name of the group that a click on something leads to. */
  nameOf({ key }: Target): string {
    const at = this.kind && LAYOUT[this.kind].find((g) => g.keys.includes(key));
    return at ? t(at.name) : "";
  }

  /** Opens the group of a setting and shows the row, or the wall or cell in its drawing. */
  reveal({ key, item, piece }: Target, focus: boolean): void {
    const group = this.groupOf(key);
    if (!group || group.element.hidden) return;
    group.element.open = true;
    if (item !== undefined) (key === "marks" ? this.marks : this.elements).choose(item);
    const inside = group.element;
    const control =
      piece !== undefined
        ? inside.querySelector<SVGElement>(`[data-piece="${CSS.escape(piece)}"]`)
        : item !== undefined
          ? inside.querySelector<HTMLElement>(".mark-list")
          : inside.querySelector<HTMLElement>(`#field-${key}`);
    const row = control?.closest<HTMLElement>(".row:not([hidden]), .editor, .mark-list");
    const seen = (piece === undefined ? row : control) ?? inside;
    seen.scrollIntoView({ block: "nearest" });
    // Once more, also when it was the last one.
    seen.classList.remove("shown");
    seen.getBoundingClientRect();
    seen.classList.add("shown");
    // On a phone the focus would bring up the keyboard.
    if (focus && row && item === undefined) control?.focus({ preventScroll: true });
  }

  /** Takes a picture, or asks for one, and opens its settings. */
  async addPicture(file?: File): Promise<void> {
    const before = this.kind;
    await this.marks.addPicture(file);
    if (this.kind === before) this.reveal({ key: "marks" }, false);
  }

  /** What a setting of a picture does to it. */
  compared(key: MarkKey, first: boolean): SVGSVGElement | undefined {
    return this.marks.compared(key, first);
  }

  /** Where the texts and pictures of the built design lie. */
  placed(marks: readonly PlacedMark[]): void {
    this.marks.placed(marks);
  }

  private make(kind: Kind): void {
    this.kind = kind;
    this.groups = [];
    this.panel.replaceChildren(
      ...LAYOUT[kind].map(({ name, keys, open, instead: words }) => {
        const rows = this.rows(keys);
        const count = h("span", { class: "count" });
        const instead = words === undefined ? undefined : h("p", { class: "help" }, words);
        const id = `${kind} ${name}`;
        const element = h(
          "details",
          { class: "group", open: this.open.get(id) ?? open ?? false },
          h("summary", {}, name, count),
          h("div", { class: "rows" }, ...rows.map((r) => r.element), ...(instead ? [instead] : [])),
        );
        element.addEventListener("toggle", () => this.open.set(id, element.open));
        this.groups.push({ element, keys, rows, count, ...(instead && { instead }) });
        return element;
      }),
    );
  }

  private rows(all: readonly (FieldKey | Extra)[]): Row<FieldKey | Extra>[] {
    const rows: Row<FieldKey | Extra>[] = [];
    let keys: FieldKey[] = [];
    const settle = () => {
      rows.push(...this.settings(keys));
      keys = [];
    };
    for (const key of all) {
      if (isExtra(key)) {
        settle();
        const element = this.extras[key];
        rows.push({
          element,
          show: (_, applies) => {
            element.hidden = !applies(key);
          },
        });
      } else if (key === EDGE_KEYS[0]) {
        settle();
        rows.push(edgesRow(this.set));
      } else if (!(EDGE_KEYS as readonly FieldKey[]).includes(key)) keys.push(key);
    }
    settle();
    return rows;
  }

  private settings(keys: readonly FieldKey[]): Row<FieldKey>[] {
    if (keys.some((k) => fieldOf(k).type === "marks"))
      return [
        {
          element: this.marks.element,
          show: (v) => {
            this.marks.show(v.of as unknown as Design, v.unit);
          },
        },
      ];
    if (keys.some((k) => fieldOf(k).type === "elements"))
      return [
        {
          element: this.elements.element,
          show: (v) => {
            this.elements.show(v.of as unknown as Design, v.unit);
          },
        },
      ];
    // Names and finishes stand beside the colours.
    const own = keys.filter((k) => !["names", "finishes"].includes(fieldOf(k).type));
    return rowsOf(own, fieldOf, "field", (key, field, id) => {
      if (field.type === "picture" || field.type === "marks" || field.type === "elements")
        throw new Error(`${key} is no single control`);
      return field.type === "set" ? this.drawing(key, field) : this.inputs.make(key, field, id);
    });
  }

  /** Walls or cells to click in a drawing. */
  private drawing(key: FieldKey, field: Field & { type: "set" }): Control {
    const box = h("div", { class: "editor", role: "group", "aria-label": field.label });
    return {
      control: box,
      fill: (v) => {
        const design = v.of as unknown as Design;
        const edit = {
          walls: wallEditor,
          cells: cellEditor,
          joined: joinedEditor,
          floors: floorsEditor,
          splits: splitsEditor,
        }[field.editor];
        const drawing = edit(design, (names) => {
          this.set({ [key]: names }, key);
        });
        redraw(box, drawing);
        if (field.editor === "joined")
          box.append(
            h("p", { class: "pieces" }, t(`To print: ${pieceList(design) || "nothing yet"}.`)),
          );
      },
    };
  }
}
