// The texts and pictures in the settings: a list of them, a drawing of the
// surface to move and turn them on, and the settings of the chosen one.
import { binSize, gridOf } from "../engine/bin.ts";
import { compartmentBlocks } from "../engine/compartments.ts";
import { movedTo, type PlacedMark } from "../engine/decor.ts";
import { toMark, type Design } from "../engine/design.ts";
import {
  inCells,
  MARK_KEYS,
  markApplies,
  markField,
  newMark,
  type Mark,
  type MarkKey,
} from "../engine/marks.ts";
import { labelWords } from "../engine/text.ts";
import type { LengthUnit } from "../engine/units.ts";
import { h, svg } from "./dom.ts";
import { cabinetDrawing, drawing, floorDrawing, insideOf } from "./editors.ts";
import { does } from "./icons.ts";
import { t } from "./lang.ts";
import { Inputs, type Values } from "./inputs.ts";
import { messageOf } from "./message.ts";
import { at, handleOf, movable, upTo180 } from "./movable.ts";
import { openFile, readPicture } from "./platform.ts";
import { rowsOf, type Row } from "./rows.ts";

type Change = (marks: readonly Mark[], name?: string) => void;

export const DRAWER_FRONTS = "Drawer fronts";
const FRONT = "Front wall, outside";
export const ONE_PER_DRAWER =
  "One text for each drawer, from the top, separated by semicolons: Nuts;Bolts;Tape. A single one goes on every drawer.";

const labelOf = (m: Mark, i: number) =>
  m.kind === "picture" ? `${i + 1}: Picture` : `${i + 1}: ${m.text.trim() || "Text"}`;

export class MarksEditor {
  readonly element = h("div", { class: "marks" });
  private readonly change: Change;
  private readonly inputs = new Inputs((key, value) => {
    this.update({ [key]: value }, `mark-${key}`);
  });
  private readonly list = h("div", {
    class: "mark-list",
    role: "group",
    "aria-label": "Texts and pictures",
  });
  private readonly stage = h("div", { class: "editor", role: "group", "aria-label": "Place" });
  private readonly thumb = h("img", { alt: "The chosen picture" });
  private readonly problem = h("p", { class: "help failed", role: "alert" });
  private readonly each = h("button", { type: "button" }, "One for each compartment");
  private readonly tools: HTMLElement;
  private readonly groups: { element: HTMLElement; rows: readonly Row<MarkKey>[] }[];
  private design: Design | undefined;
  private unit: LengthUnit = "mm";
  private chosen = 0;
  private lying: readonly PlacedMark[] = [];

  constructor(change: Change) {
    this.change = change;
    this.each.addEventListener("click", () => {
      this.split();
    });
    this.tools = h(
      "div",
      { class: "mark-tools" },
      this.each,
      does(
        "Copy it",
        () => {
          const { marks, chosen } = this;
          const mark = marks[chosen];
          if (mark) this.replace([...marks, mark], marks.length);
        },
        "copy",
      ),
      does(
        "Remove it",
        () => {
          this.replace(
            this.marks.filter((_, i) => i !== this.chosen),
            this.chosen - 1,
          );
        },
        "remove",
      ),
    );
    const names = [...new Set(MARK_KEYS.map((k) => markField(k).group ?? ""))];
    this.groups = names.map((name) => {
      const keys = MARK_KEYS.filter((k) => markField(k).group === name);
      const rows = rowsOf(keys, markField, "mark", (key, field, id) => {
        if (field.type === "picture") return this.pictureControl(id);
        if (field.type === "set" || field.type === "marks" || field.type === "elements")
          throw new Error(`${key} has no control`);
        return this.inputs.make(key, field, id);
      });
      const element = h(
        "details",
        { class: "group", open: name === "Place" },
        h("summary", {}, name),
        h("div", { class: "rows" }, ...rows.map((r) => r.element)),
      );
      return { element, rows };
    });
    this.element.append(
      h(
        "div",
        { class: "mark-tools" },
        does("Add a text", () => {
          this.replace([...this.marks, this.first], this.marks.length);
          this.element.querySelector<HTMLInputElement>("#mark-text")?.focus();
        }),
        does("Add a picture…", () => {
          void this.pick((picture) => {
            const mark = toMark({ ...this.first, kind: "picture", picture, size: 30 });
            this.replace([...this.marks, mark], this.marks.length);
          });
        }),
      ),
      this.problem,
      this.list,
      this.stage,
      this.tools,
      ...this.groups.map((g) => g.element),
    );
  }

  /** A new one lies where there is room: on the fronts of drawers. */
  private get first(): Mark {
    return this.design?.kind === "cabinet" ? { ...newMark, on: "front" } : newMark;
  }

  private get marks(): readonly Mark[] {
    return this.design?.marks ?? [];
  }

  show(design: Design, unit: LengthUnit): void {
    this.design = design;
    this.unit = unit;
    // A bin has no cabinet around it, and a drawer has a front where a bin has a wall.
    const cabinet = design.kind === "cabinet";
    for (const o of this.element.querySelectorAll<HTMLOptionElement>("#mark-on option")) {
      o.hidden = o.disabled = o.value.startsWith("cabinet-") && !cabinet;
      if (o.value === "front") o.textContent = t(cabinet ? DRAWER_FRONTS : FRONT);
    }
    const { marks } = design;
    this.chosen = Math.max(0, Math.min(this.chosen, marks.length - 1));
    this.list.replaceChildren(
      ...marks.map((m, i) => {
        const b = h(
          "button",
          { type: "button", "aria-pressed": String(i === this.chosen) },
          labelOf(m, i),
        );
        b.addEventListener("click", () => {
          this.chosen = i;
          this.show(design, this.unit);
        });
        return b;
      }),
    );
    const mark = marks[this.chosen];
    this.tools.hidden = this.stage.hidden = !mark;
    if (mark) this.inputs.shown = { of: mark, unit };
    for (const { element, rows } of this.groups) {
      for (const row of rows)
        row.show(this.inputs.shown, (key) => mark !== undefined && markApplies(key, mark));
      element.hidden = rows.every((row) => row.element.hidden);
    }
    if (!mark) return;
    const help = this.element.querySelector("#mark-text-help");
    const fronts = cabinet && mark.on === "front";
    if (help) help.textContent = t(fronts ? ONE_PER_DRAWER : (markField("text").help ?? ""));
    this.each.hidden = !inCells(mark) || mark.cell !== 0 || this.cells() < 2;
    this.draw();
  }

  placed(marks: readonly PlacedMark[]): void {
    this.lying = marks;
    if (this.marks.length > 0) this.draw();
  }

  private replace(marks: readonly Mark[], choose = this.chosen): void {
    this.chosen = Math.max(0, choose);
    this.change(marks);
  }

  private update(values: Partial<Mark>, name = ""): void {
    this.change(
      this.marks.map((m, i) => (i === this.chosen ? toMark({ ...m, ...values }) : m)),
      name === "" ? "" : `${name}-${this.chosen}`,
    );
  }

  private cells(): number {
    return this.design ? compartmentBlocks(gridOf(insideOf(this.design))).length : 0;
  }

  /** From one for all to one for each, which can then be moved by themselves. */
  private split(): void {
    const mark = this.marks[this.chosen];
    if (!mark) return;
    const words = labelWords(mark.text);
    const all = Array.from({ length: this.cells() }, (_, i) => ({
      ...mark,
      cell: i + 1,
      text: mark.kind === "text" ? (words[i] ?? "") : "",
    })).filter((m) => m.kind === "picture" || m.text !== "");
    if (all.length > 0) this.replace(this.marks.toSpliced(this.chosen, 1, ...all));
  }

  private async pick(use: (picture: string) => void): Promise<void> {
    this.problem.textContent = "";
    try {
      const file = await openFile("image/*,.svg");
      if (file) use(await readPicture(file));
    } catch (e) {
      this.problem.textContent = messageOf(e);
    }
  }

  private pictureControl(id: string) {
    const other = h("button", { type: "button", id }, "Another one…");
    other.addEventListener("click", () => {
      void this.pick((picture) => {
        this.update({ picture });
      });
    });
    return {
      control: h("span", { class: "thumb" }, this.thumb, other),
      fill: (v: Values) => {
        this.thumb.src = String(v.of.picture);
      },
    };
  }

  /** The surface of the chosen one, with everything that lies on it. */
  private draw(): void {
    const mark = this.marks[this.chosen];
    if (!mark || !this.design) return;
    const focus = this.stage.contains(document.activeElement)
      ? document.activeElement?.getAttribute("aria-label")
      : null;
    const root = surfaceOf(this.design, mark.on);
    for (const p of this.lying) {
      const m = this.marks[p.mark];
      if (m?.on === mark.on) root.append(this.piece(root, p, m));
    }
    this.stage.replaceChildren(root);
    if (focus) this.stage.querySelector<SVGElement>(`[aria-label="${CSS.escape(focus)}"]`)?.focus();
  }

  private piece(root: SVGSVGElement, p: PlacedMark, m: Mark): SVGElement {
    const [w, high] = [p.width, p.height];
    const handle = p.mark === this.chosen ? handleOf(high) : undefined;
    const piece = svg(
      "g",
      {
        class: p.mark === this.chosen ? "mark chosen" : "mark",
        transform: at(p),
        tabindex: 0,
        role: "button",
        "aria-label": `${labelOf(m, p.mark)}${p.cell > 0 ? `, compartment ${p.cell}` : ""}: arrow keys move it, R turns it`,
      },
      svg("rect", { x: -w / 2, y: -high / 2, width: w, height: high }),
      svg("title", {}, p.word || labelOf(m, p.mark)),
      ...p.paths.map(({ d, colour }) =>
        svg("path", {
          d,
          ...(colour === undefined
            ? { "fill-opacity": Math.max(0.3, 1 / p.paths.length) }
            : { style: `fill: ${colour}` }),
        }),
      ),
      ...(handle ? [handle.line, handle.knob] : []),
    );
    const middle = { x: (p.area.x0 + p.area.x1) / 2, y: (p.area.y0 + p.area.y1) / 2 };
    const put = (values: Partial<Mark>, name = "") => {
      this.chosen = p.mark;
      this.update(values, name);
    };
    const round = (v: number) => Math.round(v * 10) / 10;
    const moved = (dx: number, dy: number) => ({
      x: round(p.x + dx - middle.x),
      y: round(p.y + dy - middle.y),
    });
    movable(
      root,
      piece,
      p,
      {
        move: (dx, dy, name) => {
          const to = moved(dx, dy);
          // The next step starts from here, even before the bin is built again.
          if (name) this.lying = this.lying.map((q) => (q.mark === p.mark ? movedTo(q, to) : q));
          put(to, name && `mark-${name}`);
        },
        turn: (by, name) => {
          put({ turn: upTo180(m.turn + by) }, name && `mark-${name}`);
        },
        click: () => {
          if (this.chosen === p.mark || !this.design) return;
          this.chosen = p.mark;
          this.show(this.design, this.unit);
        },
        cancel: () => {
          this.draw();
        },
      },
      handle?.knob,
    );
    return piece;
  }
}

/** A wall from outside, or the bin from above with its dividers. */
function surfaceOf(of: Design, on: Mark["on"]): SVGSVGElement {
  if (on.startsWith("cabinet-")) return cabinetDrawing(of, on);
  const d = insideOf(of);
  const { outer, body } = binSize(d);
  if (on !== "floor" && on !== "ledge") {
    const wide = on === "front" || on === "back" ? outer.x1 - outer.x0 : outer.y1 - outer.y0;
    return drawing({ x0: -wide / 2, x1: wide / 2, y0: 0, y1: body });
  }
  return floorDrawing(d);
}
