// The settings on the left, made from the table in engine/fields.ts.
import { changes, type Design } from "../engine/design.ts";
import type { MarkKey } from "../engine/marks.ts";
import { fieldOf, type Field, type FieldKey, type Kind } from "../engine/fields.ts";
import type { PlacedMark } from "../engine/decor.ts";
import type { LengthUnit } from "../kit/print/lengths.ts";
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
import { isUsual } from "./filaments.ts";
import { t } from "./lang.ts";
import { lookRows } from "./look.ts";
import { MarksEditor } from "./marks.ts";
import type { Target } from "./pick.ts";
import { heldBy, isExtra, LAYOUT, there, type Extra, PARTS } from "./layout.ts";
import { group, Rows } from "../kit/ui/rows.ts";
import { rowsOf, type Row } from "./rows.ts";

export interface Shown {
  design: Design;
  unit: LengthUnit;
  /** It is a part of the drawer plan. */
  inPlan: boolean;
  /** Its grid follows from its place there. */
  automatic: boolean;
}
type Set = (values: Partial<Design>, name?: string, untouched?: true) => void;

interface Group {
  element: HTMLDetailsElement;
  keys: readonly (FieldKey | Extra)[];
  rows: readonly Row<FieldKey | Extra>[];
  /** What is said where nothing of it applies. */
  instead?: HTMLElement;
}

export class Controls {
  private readonly panel: HTMLElement;
  private readonly set: Set;
  private kind: Kind | undefined;
  private groups: Group[] = [];
  /** Follows the design with what the kit's groups say of it. */
  private readonly follows = new Rows({ t });
  private now: Design | undefined;
  private inPlan = false;
  private readonly inputs = new Inputs(
    (key, value) => {
      this.set({ [key]: value }, key);
    },
    (design, name, untouched) => {
      const before = this.now as Readonly<Record<string, unknown>> | undefined;
      const values = Object.entries(design).filter(
        ([key, value]) => JSON.stringify(before?.[key]) !== JSON.stringify(value),
      );
      // The usual list has to be said, also where it is the same.
      const { filaments } = design;
      this.set({ ...Object.fromEntries(values), ...(untouched && { filaments }) }, name, untouched);
    },
  );
  private readonly marks: MarksEditor;
  private readonly label = lookRows<Design["labelStyle"]>({
    ...{ id: "label", plate: true, help: fieldOf("labelStyle").help, design: () => this.now },
    get: () =>
      this.now && {
        ...{ style: this.now.labelStyle, filament: (this.now.labelFilament || 2) - 1 },
        split: false,
      },
    put: (labelStyle, i) => {
      this.set({ labelStyle, ...(i !== undefined && { labelFilament: i + 1 }) });
    },
  });
  private readonly elements = new ElementsEditor((elements, name) => {
    this.set({ elements }, name);
  });
  /** All walls, joints, caps and floors there are to print. */
  private readonly pieces = h("p", { class: "pieces" });
  /** Rows that are no setting. */
  private readonly extras: Record<Extra, HTMLElement>;

  constructor(
    panel: HTMLElement,
    set: Set,
    extras: Record<Extra, HTMLElement>,
    /** `several`: the printer changes filaments by itself. `added`: a text or picture is there, to be seen from this side. */
    {
      several,
      say,
      added,
      failed,
    }: {
      several: () => boolean;
      say: (text: string) => void;
      added: (from: "top" | "front") => void;
      failed: (text: string) => void;
    },
  ) {
    this.panel = panel;
    this.set = set;
    this.inputs.say = say;
    this.marks = new MarksEditor(
      (marks, name) => {
        this.set({ marks }, name);
      },
      several,
      added,
      failed,
    );
    this.extras = extras;
  }

  show(s: Shown): void {
    const shown = { of: s.design, unit: s.unit, inPlan: s.inPlan, automatic: s.automatic };
    this.inputs.shown = shown;
    this.now = s.design;
    if (s.design.kind !== this.kind) this.make(s.design.kind);
    this.inPlan = s.inPlan;
    for (const g of this.groups) {
      for (const row of g.rows) row.show(shown, (key) => there(key, s.design, s.inPlan));
      const some = g.keys.some((key) => there(key, s.design, s.inPlan));
      g.element.hidden = !some && !g.instead;
      if (g.instead) g.instead.hidden = some;
    }
    if (s.design.kind === "walls")
      this.pieces.textContent = t(`To print: ${pieceList(s.design) || "nothing yet"}.`);
    this.follows.sync(this.panel);
  }

  /** How many of these settings are not the standard, and have an effect. */
  private changed(keys: Group["keys"]): number {
    const { now } = this;
    if (!now) return 0;
    const all = changes(now);
    return keys.filter(
      (k) =>
        k in all && !isUsual(k, now) && there(k, now, this.inPlan) && !heldBy(k, now, this.inPlan),
    ).length;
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
    if (!focus || !row || item !== undefined) return;
    // Of a choice side by side it is the chosen one that takes the keys.
    const chosen = control?.matches("[role=radiogroup]")
      ? control.querySelector<HTMLElement>(":checked")
      : undefined;
    (chosen ?? control)?.focus({ preventScroll: true });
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
    this.follows.forget(this.panel);
    this.panel.replaceChildren(
      ...LAYOUT[kind].map(({ name, keys, open, instead: words }) => {
        const rows = this.rows(keys);
        const instead = words === undefined ? undefined : h("p", { class: "help" }, words);
        const element = group(
          {
            title: t(name),
            storedAs: `KrimsKramsBoxMaker.open.${kind}.${name}`,
            open: open ?? false,
            changed: { rows: this.follows, t, count: () => this.changed(keys) },
          },
          ...rows.map((r) => r.element),
          ...(instead ? [instead] : []),
          ...(kind === "walls" && name === PARTS ? [this.pieces] : []),
        );
        this.groups.push({ element, keys, rows, ...(instead && { instead }) });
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
      } else if (key === "labelStyle") {
        settle();
        const { element, sync } = this.label;
        rows.push({
          element,
          show: (_, applies) => {
            element.hidden = !applies(key);
            sync();
          },
        });
      } else if (key !== "labelFilament" && !(EDGE_KEYS as readonly FieldKey[]).includes(key))
        keys.push(key);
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
    // Names, finishes and spools stand beside the colours.
    const own = keys.filter((k) => !["names", "finishes", "spools"].includes(fieldOf(k).type));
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
      },
    };
  }
}
