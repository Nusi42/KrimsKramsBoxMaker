// The texts and pictures in the settings: a list of them, a drawing of the
// surface to move and turn them on, and the settings of the chosen one.
import { binSize } from "../engine/bin.ts";
import { compartmentBlocks, crosswise, makeGrid, span, upright } from "../engine/compartments.ts";
import type { PlacedMark } from "../engine/decor.ts";
import { toMark, type Design } from "../engine/design.ts";
import {
  inCells,
  MARK_FIELDS,
  MARK_KEYS,
  markApplies,
  markField,
  newMark,
  type Mark,
} from "../engine/marks.ts";
import { labelWords } from "../engine/text.ts";
import type { LengthUnit } from "../engine/units.ts";
import { h, svg } from "./dom.ts";
import { drawing } from "./editors.ts";
import { Inputs, type Values } from "./inputs.ts";
import { openFile, readPicture } from "./platform.ts";

type Change = (marks: readonly Mark[], name?: string) => void;

const nameOf = (m: Mark, i: number) =>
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
  private readonly rows: {
    applies: (m: Mark) => boolean;
    element: HTMLElement;
    fill: (v: Values) => void;
  }[];
  private design: Design | undefined;
  private unit: LengthUnit = "mm";
  private chosen = 0;
  private lying: readonly PlacedMark[] = [];

  constructor(change: Change) {
    this.change = change;
    const does = (text: string, run: () => void) => {
      const b = h("button", { type: "button" }, text);
      b.addEventListener("click", run);
      return b;
    };
    this.each.addEventListener("click", () => {
      this.split();
    });
    this.tools = h(
      "div",
      { class: "mark-tools" },
      this.each,
      does("Copy it", () => {
        const { marks, chosen } = this;
        const mark = marks[chosen];
        if (mark) this.replace([...marks, mark], marks.length);
      }),
      does("Remove it", () => {
        this.replace(
          this.marks.filter((_, i) => i !== this.chosen),
          this.chosen - 1,
        );
      }),
    );
    this.rows = MARK_KEYS.map((key) => {
      const field = markField(key);
      const id = `mark-${key}`;
      const { control, fill } =
        field.type === "picture"
          ? this.pictureControl(id)
          : field.type === "set" || field.type === "marks"
            ? { control: h("span"), fill: () => undefined }
            : this.inputs.make(key, field, id);
      return {
        applies: (m) => markApplies(key, m),
        fill,
        element: h(
          "div",
          { class: `row ${field.type}${field.type === "text" ? " wide" : ""}`, "data-key": id },
          h("label", { for: id }, field.label),
          control,
          ...(field.help === undefined
            ? []
            : [h("p", { class: "help", id: `${id}-help` }, field.help)]),
        ),
      };
    });
    const conversion = MARK_KEYS.findIndex((k) => MARK_FIELDS[k].group === "Conversion");
    const rows = this.rows.map((r) => r.element);
    this.element.append(
      h(
        "div",
        { class: "mark-tools" },
        does("Add a text", () => {
          this.replace([...this.marks, newMark], this.marks.length);
          this.element.querySelector<HTMLInputElement>("#mark-text")?.focus();
        }),
        does("Add a picture…", () => {
          void this.pick((picture) => {
            const mark = toMark({ kind: "picture", picture, size: 30 });
            this.replace([...this.marks, mark], this.marks.length);
          });
        }),
      ),
      this.problem,
      this.list,
      this.stage,
      this.tools,
      ...rows.slice(0, conversion),
      ...rows.slice(conversion),
    );
  }

  private get marks(): readonly Mark[] {
    return this.design?.marks ?? [];
  }

  show(design: Design, unit: LengthUnit): void {
    this.design = design;
    this.unit = unit;
    const { marks } = design;
    this.chosen = Math.max(0, Math.min(this.chosen, marks.length - 1));
    this.list.replaceChildren(
      ...marks.map((m, i) => {
        const b = h(
          "button",
          { type: "button", "aria-pressed": String(i === this.chosen) },
          nameOf(m, i),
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
    for (const row of this.rows) row.element.hidden = !mark || !row.applies(mark);
    if (!mark) return;
    this.inputs.shown = { of: mark, unit };
    for (const row of this.rows) if (!row.element.hidden) row.fill(this.inputs.shown);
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
    return this.design ? compartmentBlocks(gridOf(this.design)).length : 0;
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
      this.problem.textContent = e instanceof Error ? e.message : String(e);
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
    const reach = high / 2 + 7;
    const handle = svg("circle", { class: "handle", cy: -reach, r: 3 });
    const at = (x: number, y: number, turn: number) => `translate(${x} ${-y}) rotate(${-turn})`;
    const piece = svg(
      "g",
      {
        class: p.mark === this.chosen ? "mark chosen" : "mark",
        transform: at(p.x, p.y, p.turn),
        tabindex: 0,
        role: "button",
        "aria-label": `${nameOf(m, p.mark)}${p.cell > 0 ? `, compartment ${p.cell}` : ""}: arrow keys move it, R turns it`,
      },
      svg("rect", { x: -w / 2, y: -high / 2, width: w, height: high }),
      svg("title", {}, p.word || nameOf(m, p.mark)),
      ...p.paths.map(({ d, colour }) =>
        svg("path", {
          d,
          ...(colour === undefined
            ? { "fill-opacity": Math.max(0.3, 1 / p.paths.length) }
            : { style: `fill: ${colour}` }),
        }),
      ),
      ...(p.mark === this.chosen
        ? [svg("line", { class: "handle", y1: -high / 2, y2: -reach }), handle]
        : []),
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
    /** Follows the pointer from where it went down until it is let go. */
    const drag = (
      e: PointerEvent,
      follow: (x: number, y: number, e: PointerEvent) => void,
      done: () => void,
    ) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const from = root.getScreenCTM()?.inverse();
      if (!from) return;
      root.setPointerCapture(e.pointerId);
      const move = (now: PointerEvent) => {
        const q = new DOMPoint(now.clientX, now.clientY).matrixTransform(from);
        follow(q.x, -q.y, now);
      };
      const end = (now: PointerEvent) => {
        root.removeEventListener("pointermove", move);
        root.removeEventListener("pointerup", end);
        root.removeEventListener("pointercancel", end);
        if (now.type === "pointerup") done();
        else this.draw();
      };
      root.addEventListener("pointermove", move);
      root.addEventListener("pointerup", end);
      root.addEventListener("pointercancel", end);
    };
    piece.addEventListener("pointerdown", (e) => {
      const from = root.getScreenCTM()?.inverse();
      if (!from) return;
      const start = new DOMPoint(e.clientX, e.clientY).matrixTransform(from);
      let [dx, dy] = [0, 0];
      drag(
        e,
        (x, y) => {
          [dx, dy] = [x - start.x, y + start.y];
          piece.setAttribute("transform", at(p.x + dx, p.y + dy, p.turn));
        },
        () => {
          if (Math.hypot(dx, dy) > 0.5) put(moved(dx, dy));
          else if (this.chosen !== p.mark && this.design) {
            this.chosen = p.mark;
            this.show(this.design, this.unit);
          }
        },
      );
    });
    handle.addEventListener("pointerdown", (e) => {
      let turn = p.turn;
      drag(
        e,
        (x, y, now) => {
          const raw = (Math.atan2(y - p.y, x - p.x) * 180) / Math.PI - 90;
          turn = now.shiftKey ? Math.round(raw) : Math.round(raw / 15) * 15;
          piece.setAttribute("transform", at(p.x, p.y, turn));
        },
        () => {
          put({ turn: upTo180(m.turn + turn - p.turn) });
        },
      );
    });
    piece.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 10 : 1;
      const ways: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, step],
        ArrowDown: [0, -step],
      };
      const way = ways[e.key];
      if (way) put(moved(...way), "mark-move");
      else if (e.key.toLowerCase() === "r")
        put({ turn: upTo180(m.turn + (e.shiftKey ? -15 : 15)) }, "mark-turn");
      else return;
      e.preventDefault();
    });
    return piece;
  }
}

/** The same turn between -180 and 180 degrees. */
const upTo180 = (turn: number) => ((((turn + 180) % 360) + 360) % 360) - 180;

function gridOf(d: Design) {
  const { outer } = binSize(d);
  return makeGrid(d, {
    x0: outer.x0 + d.wall,
    x1: outer.x1 - d.wall,
    y0: outer.y0 + d.wall,
    y1: outer.y1 - d.wall,
  });
}

/** A wall from outside, or the bin from above with its dividers. */
function surfaceOf(d: Design, on: Mark["on"]): SVGSVGElement {
  const { outer, body } = binSize(d);
  if (on !== "floor" && on !== "ledge") {
    const wide = on === "front" || on === "back" ? outer.x1 - outer.x0 : outer.y1 - outer.y0;
    const root = drawing(-wide / 2, 0, wide, body);
    root.append(
      svg("rect", { class: "outline", x: -wide / 2, y: -body, width: wide, height: body }),
    );
    return root;
  }
  const root = drawing(outer.x0, outer.y0, outer.x1 - outer.x0, outer.y1 - outer.y0);
  const [width, height] = [outer.x1 - outer.x0, outer.y1 - outer.y0];
  root.append(
    svg("rect", { class: "outline", x: outer.x0, y: -outer.y1, width, height, rx: 3.75 }),
  );
  if (d.interior !== "compartments") return root;
  const g = gridOf(d);
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    root.append(svg("line", { class: "divider", x1, y1: -y1, x2, y2: -y2 }));
  };
  g.x.lines.forEach((x, i) => {
    for (let r = 0; r < g.rows; r++) {
      const [a, b] = span(g.y, r, r);
      if (upright(g, i + 1, r)) line(x, a, x, b);
    }
  });
  g.y.lines.forEach((y, i) => {
    for (let c = 0; c < g.cols; c++) {
      const [a, b] = span(g.x, c, c);
      if (crosswise(g, i + 1, c)) line(a, y, b, y);
    }
  });
  return root;
}
