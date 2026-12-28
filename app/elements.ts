// The walls, ledges and scoops put in by hand: a list of them, a drawing to
// move and turn them on, and the settings of the chosen one.
import { roomOf } from "../engine/bin.ts";
import { toElement, type Design } from "../engine/design.ts";
import {
  ELEMENT_FIELDS,
  ELEMENT_KEYS,
  elementApplies,
  newElement,
  standing,
  type Element as Piece,
  type ElementKey,
} from "../engine/elements.ts";
import { h, svg } from "./dom.ts";
import { floorDrawing, insideOf } from "./editors.ts";
import { does } from "./icons.ts";
import { Inputs, type Values } from "./inputs.ts";
import { at, handleOf, movable, upTo180 } from "./movable.ts";
import { rowsOf, type Row } from "./rows.ts";

const NAMES = { wall: "Wall", ledge: "Ledge", scoop: "Scoop" } as const;
const STARTS: { text: string; values: Partial<Piece> }[] = [
  { text: "Add a wall", values: {} },
  { text: "Add a ledge", values: { is: "ledge", align: "back" } },
  { text: "Add a scoop", values: { is: "scoop", align: "front", turn: 180 } },
];

export class ElementsEditor {
  readonly element: HTMLElement;
  private readonly change: (elements: readonly Piece[], name?: string) => void;
  private readonly inputs = new Inputs((key, value) => {
    this.update({ [key]: value }, `element-${key}`);
  });
  private readonly list = h("div", {
    class: "mark-list",
    role: "group",
    "aria-label": "Elements",
  });
  private readonly stage = h("div", { class: "editor", role: "group", "aria-label": "Place" });
  private readonly chosenOnes: HTMLElement;
  private readonly rows: readonly Row<ElementKey>[];
  private design: Design | undefined;
  private shown: Values["unit"] = "mm";
  private chosen = 0;

  constructor(change: ElementsEditor["change"]) {
    this.change = change;
    this.rows = rowsOf(
      ELEMENT_KEYS,
      (k) => ELEMENT_FIELDS[k],
      "element",
      (key, field, id) => {
        if (field.type !== "number" && field.type !== "choice")
          throw new Error(`${key} has no control`);
        return this.inputs.make(key, field, id);
      },
    );
    this.chosenOnes = h(
      "div",
      { class: "marks" },
      this.stage,
      h(
        "div",
        { class: "mark-tools" },
        does(
          "Copy it",
          () => {
            const one = this.all[this.chosen];
            if (one) this.replace([...this.all, one], this.all.length);
          },
          "copy",
        ),
        does(
          "Remove it",
          () => {
            this.replace(
              this.all.filter((_, i) => i !== this.chosen),
              this.chosen - 1,
            );
          },
          "remove",
        ),
      ),
      ...this.rows.map((r) => r.element),
    );
    this.element = h(
      "div",
      { class: "marks" },
      h(
        "div",
        { class: "mark-tools" },
        ...STARTS.map(({ text, values }) =>
          does(text, () => {
            this.replace([...this.all, { ...newElement, ...values }], this.all.length);
          }),
        ),
      ),
      this.list,
      this.chosenOnes,
    );
  }

  private get all(): readonly Piece[] {
    return this.design?.elements ?? [];
  }

  show(design: Design, unit: Values["unit"]): void {
    this.design = insideOf(design);
    this.shown = unit;
    const { elements } = design;
    this.chosen = Math.max(0, Math.min(this.chosen, elements.length - 1));
    this.list.replaceChildren(
      ...elements.map((e, i) => {
        const b = does(`${i + 1}: ${NAMES[e.is]}`, () => {
          this.choose(i);
        });
        b.setAttribute("aria-pressed", String(i === this.chosen));
        return b;
      }),
    );
    const one = elements[this.chosen];
    this.chosenOnes.hidden = !one;
    if (!one) return;
    this.inputs.shown = { of: one, unit };
    for (const row of this.rows) row.show(this.inputs.shown, (key) => elementApplies(key, one));
    this.draw(this.design);
  }

  private choose(i: number): void {
    this.chosen = i;
    if (this.design) this.show(this.design, this.shown);
  }

  private replace(elements: readonly Piece[], choose = this.chosen): void {
    this.chosen = Math.max(0, choose);
    this.change(elements);
  }

  private update(values: Partial<Piece>, name = ""): void {
    this.change(
      this.all.map((e, i) => (i === this.chosen ? toElement({ ...e, ...values }) : e)),
      name === "" ? "" : `${name}-${this.chosen}`,
    );
  }

  private draw(design: Design): void {
    const focus = this.stage.contains(document.activeElement)
      ? document.activeElement?.getAttribute("data-index")
      : null;
    const root = floorDrawing(design);
    const room = roomOf(design);
    const clip = `room-of-elements`;
    root.append(
      svg(
        "clipPath",
        { id: clip },
        svg("rect", {
          x: room.x0,
          y: -room.y1,
          width: room.x1 - room.x0,
          height: room.y1 - room.y0,
        }),
      ),
    );
    this.all.forEach((e, i) => {
      const p = standing(e, room);
      const handle = i === this.chosen ? handleOf(p.deep) : undefined;
      const box = (cls: string, deep: number) =>
        svg("rect", { class: cls, x: -p.length / 2, y: -deep / 2, width: p.length, height: deep });
      const piece = svg(
        "g",
        {
          class: `mark element${i === this.chosen ? " chosen" : ""}`,
          transform: at(p),
          tabindex: 0,
          role: "button",
          "data-index": i,
          "aria-label": `${i + 1}: ${NAMES[e.is]}: arrow keys move it, R turns it`,
        },
        // A thin wall is easier to take hold of.
        box("grab", Math.max(p.deep, 6)),
        box("ink", p.deep),
        // The high side of what has one.
        ...(e.is === "wall"
          ? []
          : [
              svg("line", {
                class: "high",
                x1: -p.length / 2,
                x2: p.length / 2,
                y1: -p.deep / 2,
                y2: -p.deep / 2,
              }),
            ]),
        ...(handle ? [handle.line, handle.knob] : []),
      );
      movable(
        root,
        piece,
        p,
        {
          move: (dx, dy, name) => {
            this.chosen = i;
            const round = (v: number) => Math.round(v * 10) / 10;
            // From where it really is: at the edge it may be less than was asked for.
            const now = standing({ ...e, x: 0, y: 0 }, room);
            const to = (from: number, by: number, low: number, high: number) =>
              Math.min(high, Math.max(low, from + by));
            this.update(
              {
                x: round(to(p.x, dx, room.x0, room.x1) - now.x),
                y: round(to(p.y, dy, room.y0, room.y1) - now.y),
              },
              name && `element-${name}`,
            );
          },
          turn: (by, name) => {
            this.chosen = i;
            this.update({ turn: upTo180(e.turn + by) }, name && `element-${name}`);
          },
          click: () => {
            this.choose(i);
          },
          cancel: () => {
            this.draw(design);
          },
        },
        handle?.knob,
      );
      root.append(svg("g", { "clip-path": `url(#${clip})` }, piece));
    });
    this.stage.replaceChildren(root);
    if (focus) this.stage.querySelector<SVGElement>(`[data-index="${focus}"]`)?.focus();
  }
}
