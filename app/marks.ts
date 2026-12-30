// The texts and pictures in the settings: a list of them, a drawing of the
// surface to move and turn them on, and the settings of the chosen one.
import { binSize, gridOf } from "../engine/bin.ts";
import { compartmentBlocks } from "../engine/compartments.ts";
import { movedTo, type PlacedMark } from "../engine/decor.ts";
import { toMark, type Design } from "../engine/design.ts";
import {
  inCells,
  markApplies,
  markField,
  newMark,
  type Mark,
  type MarkKey,
} from "../engine/marks.ts";
import { labelWords } from "../engine/text.ts";
import type { LengthUnit } from "../engine/units.ts";
import { h, redraw, svg } from "./dom.ts";
import { cabinetDrawing, drawing, floorDrawing, insideOf } from "./editors.ts";
import { does } from "./icons.ts";
import { t } from "./lang.ts";
import { Inputs, type Values } from "./inputs.ts";
import { messageOf } from "../kit/work/message.ts";
import { at, handleOf, movable, upTo180 } from "./movable.ts";
import { MARK_LAYOUT } from "./layout.ts";
import { choices, copyAndRemove, toTenth, within } from "./pieces.ts";
import { measure } from "./measure.ts";
import { openFile } from "../kit/ui/files.ts";
import { readPicture, trueWidth } from "./platform.ts";
import { rowsOf, type Row } from "./rows.ts";

type Change = (marks: readonly Mark[], name?: string) => void;

const DRAWER_FRONTS = "Drawer fronts";
const FRONT = "Front wall, outside";
const ONE_PER_DRAWER =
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
  private readonly thumb = h("img", { alt: "The chosen picture", draggable: "false" });
  /** Open while the true size of the chosen picture is measured. */
  private readonly measuring = h("div", { hidden: true });
  private readonly measureButton = h("button", { type: "button" }, "Measure…");
  private readonly problem = h("p", { class: "help failed", role: "alert" });
  private readonly each = h("button", { type: "button" }, "One for each compartment");
  private readonly tools: HTMLElement;
  private readonly groups: { element: HTMLElement; rows: readonly Row<MarkKey>[] }[];
  private design: Design | undefined;
  private unit: LengthUnit = "mm";
  private chosen = 0;
  private lying: readonly PlacedMark[] = [];
  /** How the chosen one was when a setting came into use. */
  private before: PlacedMark | undefined;

  constructor(change: Change) {
    this.change = change;
    this.each.addEventListener("click", () => {
      this.split();
    });
    this.measureButton.addEventListener("click", () => {
      const mark = this.marks[this.chosen];
      const open = this.measuring.hidden && mark !== undefined;
      this.measuring.replaceChildren(
        ...(open && mark
          ? [
              measure(mark.picture, this.unit, (pictureWidth) => {
                this.closeMeasure();
                this.update({ pictureWidth });
              }),
            ]
          : []),
      );
      this.measuring.hidden = !open;
    });
    this.tools = h(
      "div",
      { class: "mark-tools" },
      ...copyAndRemove(
        () => ({ all: this.marks, chosen: this.chosen }),
        (marks, choose) => {
          this.replace(marks, choose);
        },
      ),
    );
    this.groups = MARK_LAYOUT.map(({ name, keys }) => {
      const rows = rowsOf(keys, markField, "mark", (key, field, id) => {
        if (field.type === "picture") return this.pictureControl(id);
        if (field.type === "set" || field.type === "marks" || field.type === "elements")
          throw new Error(`${key} has no control`);
        return this.inputs.make(key, field, id);
      });
      const inside = h("div", { class: "rows" }, ...rows.map((r) => r.element));
      const element =
        name === ""
          ? inside
          : h(
              "details",
              { class: "group", open: name === "Place" },
              h("summary", {}, name),
              inside,
            );
      return { element, rows };
    });
    const [surface, ...others] = this.groups.map((g) => g.element);
    // What a row opens lies below it.
    const below = (key: MarkKey, more: HTMLElement) => {
      for (const e of others) e.querySelector(`[data-key="mark-${key}"]`)?.after(more);
    };
    below("picture", this.measuring);
    below("cell", this.each);
    this.element.append(
      h(
        "div",
        { class: "mark-tools" },
        does("Add a text", () => {
          this.replace([...this.marks, this.first], this.marks.length);
          this.element.querySelector<HTMLInputElement>("#mark-text")?.focus();
        }),
        does("Add a picture…", () => {
          void this.addPicture();
        }),
      ),
      this.problem,
      this.list,
      ...(surface ? [surface] : []),
      this.stage,
      this.tools,
      ...others,
    );
  }

  /** A new one lies where there is room: on the fronts of drawers, or on a solid block. */
  private get first(): Mark {
    if (this.block) return { ...newMark, on: "block" };
    return this.design?.kind === "cabinet" ? { ...newMark, on: "front" } : newMark;
  }

  /** The inside is filled: what is cut into it from above can be deep. */
  private get block(): boolean {
    return (
      this.design?.interior === "solid" &&
      !(this.design.kind === "cabinet" && this.design.drawerGrid)
    );
  }

  /** Takes a picture, or asks for one; in a solid block it becomes a pocket of its shape. */
  addPicture(file?: File): Promise<void> {
    const pocket = this.block ? { deep: 10, grow: 0.3, fillHoles: true } : {};
    return this.pick((picture, pictureWidth) => {
      const mark = toMark({
        ...this.first,
        ...pocket,
        kind: "picture",
        picture,
        size: 30,
        ...(this.block && { pictureWidth }),
      });
      this.replace([...this.marks, mark], this.marks.length);
    }, file);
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
    this.chosen = within(this.chosen, marks);
    this.list.replaceChildren(
      ...choices(marks.map(labelOf), this.chosen, (i) => {
        this.choose(i);
      }),
    );
    const mark = marks[this.chosen];
    this.tools.hidden = this.stage.hidden = !mark;
    if (mark?.kind !== "picture") this.closeMeasure();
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

  private closeMeasure(): void {
    this.measuring.hidden = true;
    this.measuring.replaceChildren();
  }

  choose(i: number): void {
    if (i !== this.chosen) this.closeMeasure();
    this.chosen = i;
    if (this.design) this.show(this.design, this.unit);
  }

  placed(marks: readonly PlacedMark[]): void {
    this.lying = marks;
    if (this.marks.length > 0) this.draw();
  }

  /**
   * The chosen picture as it is cut, beside how it was when the setting came into use: the
   * 3D view shows little of it, and what it does depends on the picture.
   */
  compared(key: MarkKey, first: boolean): SVGSVGElement | undefined {
    const known = markField(key).group === "Conversion" || key === "grow" || key === "outline";
    if (!known || this.marks[this.chosen]?.kind !== "picture") return undefined;
    const now = this.lying.find((p) => p.mark === this.chosen);
    if (first || this.before?.mark !== this.chosen) this.before = now;
    const was = this.before;
    if (!was) return undefined;
    const drawn = (p: PlacedMark | undefined) => JSON.stringify(p && [p.paths, p.width]);
    const both = drawn(was) !== drawn(now);
    const most = (side: "width" | "height") => Math.max(was[side], now?.[side] ?? 0);
    const fit = (wide: number, high: number) =>
      Math.min(wide / most("width"), high / most("height"));
    // Beside each other or, where that is larger, below each other.
    const beside = fit(110, 136) >= fit(244, 60);
    const scale = !both ? fit(244, 136) : beside ? fit(110, 136) : fit(244, 60);
    const picture = (p: PlacedMark | undefined, x: number, y: number) =>
      svg("g", { transform: `translate(${x} ${y}) scale(${scale})` }, ...(p ? outlines(p) : []));
    const arrow = beside ? "M123 75h14m-5 -5 5 5 -5 5" : "M130 68v14m-5 -5 5 5 5 -5";
    return svg(
      "svg",
      { viewBox: "0 0 260 150", "aria-hidden": "true" },
      ...(!both
        ? [picture(was, 130, 75)]
        : [
            beside ? picture(was, 62, 75) : picture(was, 130, 35),
            svg("path", { class: "dim", d: arrow }),
            beside ? picture(now, 198, 75) : picture(now, 130, 115),
          ]),
    );
  }

  private replace(marks: readonly Mark[], choose = this.chosen): void {
    if (choose !== this.chosen) this.closeMeasure();
    this.chosen = choose;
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

  private async pick(
    use: (picture: string, trueWidth: number) => void,
    given?: File,
  ): Promise<void> {
    this.problem.textContent = "";
    try {
      const file = given ?? (await openFile("image/*,.svg"));
      if (file) use(await readPicture(file), await trueWidth(file));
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
      control: h("span", { class: "thumb" }, this.thumb, other, this.measureButton),
      fill: (v: Values) => {
        this.thumb.src = String(v.of.picture);
      },
    };
  }

  /** The surface of the chosen one, with everything that lies on it. */
  private draw(): void {
    const mark = this.marks[this.chosen];
    if (!mark || !this.design) return;
    const root = surfaceOf(this.design, mark.on);
    for (const p of this.lying) {
      const m = this.marks[p.mark];
      if (m?.on === mark.on) root.append(this.piece(root, p, m));
    }
    redraw(this.stage, root);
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
      ...outlines(p),
      ...(handle ? [handle.line, handle.knob] : []),
    );
    const middle = { x: (p.area.x0 + p.area.x1) / 2, y: (p.area.y0 + p.area.y1) / 2 };
    const put = (values: Partial<Mark>, name = "") => {
      this.chosen = p.mark;
      this.update(values, name);
    };
    const moved = (dx: number, dy: number) => ({
      x: toTenth(p.x + dx - middle.x),
      y: toTenth(p.y + dy - middle.y),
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
          if (this.chosen !== p.mark) this.choose(p.mark);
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

const outlines = (p: PlacedMark) =>
  p.paths.map(({ d, colour }) =>
    svg("path", {
      d,
      ...(colour === undefined
        ? { "fill-opacity": Math.max(0.3, 1 / p.paths.length) }
        : { style: `fill: ${colour}` }),
    }),
  );

/** A wall from outside, or the bin from above with its dividers. */
function surfaceOf(of: Design, on: Mark["on"]): SVGSVGElement {
  if (on.startsWith("cabinet-")) return cabinetDrawing(of, on);
  const d = insideOf(of);
  const { outer, body } = binSize(d);
  if (on !== "floor" && on !== "ledge" && on !== "block") {
    const wide = on === "front" || on === "back" ? outer.x1 - outer.x0 : outer.y1 - outer.y0;
    return drawing({ x0: -wide / 2, x1: wide / 2, y0: 0, y1: body });
  }
  return floorDrawing(d);
}
