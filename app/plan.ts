// The drawer plan as a drawing: pull open a bin, move it, resize it, choose it.
import type { Design } from "../engine/design.ts";
import { PITCH, PLATE_RADIUS } from "../engine/spec.ts";
import { handles, boxOf, type Pulled } from "../kit/ui/chosen.ts";
import { arrowWay, follow, h, placeIn, svg } from "./dom.ts";
import { inPart } from "./filaments.ts";
import { wallPlan } from "../engine/walls.ts";
import {
  closedIn,
  halvedCells,
  isFree,
  layerOf,
  misplaced,
  mostGrid,
  planGrid,
  resized,
  roomOf,
  snappedWithin,
  standings,
  stepFor,
  unfooted,
  type Plan,
  type PlanItem,
  type Room,
} from "./plan-model.ts";

export interface PlanActions {
  /** What a new bin or area of walls of this many units would take up. */
  room: (width: number, depth: number, x: number, y: number) => Room;
  /** Something was let go where it cannot be. */
  refuse: () => void;
  /** False when the drawer takes no more. */
  add: (x: number, y: number, width: number, depth: number) => boolean;
  move: (index: number, x: number, y: number) => void;
  /** Its sides were pulled: this is what it is now. */
  resize: (index: number, item: PlanItem) => void;
  choose: (index: number | undefined) => void;
  open: (index: number) => void;
  remove: (index: number) => void;
}

/** The walls of an area as lines, from its left back corner on. */
function standing(design: Design): SVGElement[] {
  const { cols, rows, step, stretches } = wallPlan(design);
  const [left, back] = [(cols * step) / 2, (rows * step) / 2];
  return stretches
    .filter((s) => s.stands)
    .map(({ upright, at, from, to }) => {
      const [[x1, y1], [x2, y2]] = upright
        ? [
            [at, from],
            [at, to],
          ]
        : [
            [from, at],
            [to, at],
          ];
      return svg("line", {
        class: "stands",
        x1: left + (x1 ?? 0),
        y1: back - (y1 ?? 0),
        x2: left + (x2 ?? 0),
        y2: back - (y2 ?? 0),
      });
    });
}

const sizeOf = (d: Design) =>
  d.customSize
    ? `${Math.round(d.outsideWidth)}×${Math.round(d.outsideDepth)} mm`
    : `${d.width}×${d.depth}`;

/** How finely a pull is taken, across and to the back, from the first choice on. */
const STEPS = [
  [1, 1],
  [0.5, 1],
  [1, 0.5],
  [0.5, 0.5],
] as const;
interface Span {
  from: number;
  to: number;
}
/** How high letters are at least, in pixels. */
const SMALLEST = 9;
/** What is written on a bin; what is long goes on two lines. */
const nameLines = (size: string, high: string): SVGElement[] =>
  (size.length + high.length < 9 ? [`${size}×${high}`] : [size, `×${high}`]).map((line) =>
    svg("tspan", {}, line),
  );
/** In ms. */
const DOUBLE_CLICK = 500;

export class PlanView {
  private readonly box: HTMLElement;
  private readonly act: PlanActions;
  private last = { index: -1, at: 0 };

  private drawing: Element | undefined;
  private hint: Element | undefined;
  private readonly grips = handles((sides, e, handle) => this.pull?.(sides, e, handle));
  /** What a handle does to the chosen one. */
  private pull: ((sides: Pulled, e: PointerEvent, handle: HTMLElement) => void) | undefined;
  /** The next drawing gives the chosen one the focus. */
  private focusChosen = false;
  /** The next drawing gives the focus to the one that follows on this place. */
  private focusNext: number | undefined;
  /** The names in the drawing, and how much room each has in it. */
  private names: { text: SVGTextElement; wide: number; deep: number }[] = [];
  private readonly front = h("p", { class: "front", "aria-hidden": "true" }, "Front");
  /** What is drawn: a pull that began in another plan, before a key changed it, means nothing. */
  private plan: Plan | undefined;
  /** The chosen one in the drawing. */
  private held: SVGElement | undefined;

  constructor(box: HTMLElement, act: PlanActions) {
    this.box = box;
    this.act = act;
    box.append(this.grips.element, this.front);
    new ResizeObserver(() => {
      this.write();
      this.surround();
    }).observe(box);
  }

  /** After this one was removed the focus stays in the drawing. */
  goOnFrom(index: number): void {
    this.focusNext = index;
  }

  /** Gives the names a size one can read, or leaves them out, and says where the front is. */
  private write(): void {
    const drawer = this.drawing?.querySelector(".drawer");
    if (!drawer || this.box.clientWidth === 0) return;
    const seen = drawer.getBoundingClientRect();
    const scale = seen.width / Number(drawer.getAttribute("width"));
    this.front.style.top = `${seen.bottom - this.box.getBoundingClientRect().top + 4}px`;
    for (const { text, wide, deep } of this.names) {
      const lines = [...text.children];
      const longest = Math.max(...lines.map((l) => l.textContent.length));
      const most = Math.min((wide - 6) / (longest * 0.6), (deep - 4) / (lines.length * 1.15));
      const size = Math.min(most, Math.max(11, SMALLEST / scale));
      // The chosen one says its size in the settings.
      text.style.display = size * scale < SMALLEST - 0.5 ? "none" : "";
      text.setAttribute("font-size", String(size));
      text.setAttribute("x", String(wide / 2));
      text.setAttribute("y", String(deep / 2 - ((lines.length - 1) * size * 1.15) / 2));
      lines.forEach((line, i) => {
        line.setAttribute("x", String(wide / 2));
        line.setAttribute("dy", i === 0 ? "0" : "1.15em");
      });
    }
  }

  /** Puts the handles around the chosen one. */
  private surround(): void {
    const { box, held } = this;
    const shape = box.clientWidth > 0 ? held?.querySelector("rect") : undefined;
    this.grips.place(shape ? boxOf(shape, box) : undefined, {
      width: box.clientWidth,
      height: box.clientHeight,
    });
  }

  /** Chooses a bin, or opens it with the second click. Choosing draws the plan
   *  afresh, so the browser's own double click never comes. */
  private click(index: number): void {
    const now = performance.now();
    const twice = this.last.index === index && now - this.last.at < DOUBLE_CLICK;
    this.last = { index, at: now };
    if (twice) this.act.open(index);
    else this.act.choose(index);
  }

  /** Draws one layer of the drawer; of the one below only its outlines. */
  show(plan: Plan, chosen: number | undefined, layer: number): void {
    this.plan = plan;
    const { cols, rows } = planGrid(plan);
    const most = mostGrid(plan);
    const wrong = new Set([...misplaced(plan), ...unfooted(plan), ...standings(plan).loose]);
    const width = Math.max(plan.width, cols * PITCH);
    const depth = Math.max(plan.depth, rows * PITCH);
    const left = (cols * PITCH - width) / 2;
    const back = (rows * PITCH - depth) / 2;
    const root = svg("svg", {
      class: "plan",
      viewBox: `${left - 6} ${back - 6} ${width + 12} ${depth + 12}`,
      "aria-label": `Drawer, ${cols} by ${rows} units, seen from above, front at the bottom`,
      role: "group",
      tabindex: -1,
    });
    root.append(svg("rect", { class: "drawer", x: left, y: back, width, height: depth, rx: 3 }));
    // The first row is at the front: at the bottom of the drawing.
    const top = (y: number, d: number) => (rows - y - d) * PITCH;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const [w, d] = [Math.min(1, cols - x), Math.min(1, rows - y)];
        root.append(
          svg("rect", {
            class: "socket",
            x: x * PITCH + 1,
            y: top(y, d) + 1,
            width: w * PITCH - 2,
            height: d * PITCH - 2,
            rx: PLATE_RADIUS,
          }),
        );
      }
    }
    // Where the drawer has room for half cells, and nothing has needed them yet.
    const spare = (x0: number, y0: number, x1: number, y1: number) =>
      svg("rect", {
        class: "spare",
        x: x0 + 1,
        y: y0 + 1,
        width: x1 - x0 - 2,
        height: y1 - y0 - 2,
      });
    const [wide, deep] = [cols * PITCH, rows * PITCH];
    if (most.cols > cols) root.append(spare(wide, 0, left + width, deep));
    if (most.rows > rows) root.append(spare(0, back, wide, 0));
    for (const cell of halvedCells(plan)) {
      const [x = 0, y = 0] = cell.split(".").map(Number);
      const [w, d] = [Math.min(1, cols - x), Math.min(1, rows - y)];
      const [left, high] = [x * PITCH, top(y, d)];
      const lines = [
        ...(w > 0.5 ? [`M${left + PITCH / 2} ${high}v${d * PITCH}`] : []),
        ...(d > 0.5 ? [`M${left} ${top(y, 0.5)}h${w * PITCH}`] : []),
      ];
      root.append(svg("path", { class: "halved", d: lines.join("") }));
    }
    for (const { x, y } of closedIn(plan))
      root.append(
        svg("rect", {
          class: "closed",
          x: x.from * PITCH,
          y: (rows - y.to) * PITCH,
          width: (x.to - x.from) * PITCH,
          height: (y.to - y.from) * PITCH,
        }),
      );
    for (const item of plan.items) {
      if (layerOf(item) !== layer - 1) continue;
      const { x, y } = roomOf(item.design);
      const d = y.to - y.from;
      root.append(
        svg("rect", {
          class: "under",
          x: (item.x + x.from) * PITCH + 1,
          y: top(item.y + y.from, d) + 1,
          width: (x.to - x.from) * PITCH - 2,
          height: d * PITCH - 2,
          rx: PLATE_RADIUS,
        }),
      );
    }
    const place = (e: PointerEvent) => {
      const p = placeIn(root, e);
      return p ? { x: p.x / PITCH, y: rows - p.y / PITCH } : { x: 0, y: 0 };
    };

    // Pulling over free cells makes a bin.
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target instanceof Element && e.target.closest(".item"))) return;
      const start = place(e);
      if (start.x < 0 || start.y < 0) return;
      const [right, behind] = [(left + width) / PITCH, rows - back / PITCH];
      if (start.x >= right || start.y >= behind) return;
      if (start.x >= most.cols || start.y >= most.rows) return;
      const ghost = svg("rect", { class: "ghost", rx: PLATE_RADIUS });
      root.append(ghost);
      /** The half cells at the edge count when it begins or ends on them, not anywhere beyond. */
      const end = (a: number, b: number, own: number, all: number, drawer: number) =>
        [a, b].some((at) => at >= own && at < drawer) ? all : own;
      const covered = (
        now: { x: number; y: number },
        [across, deep]: readonly [number, number],
      ) => {
        const along = (a: number, b: number, step: number, last: number) => {
          const from = Math.max(0, Math.floor(Math.min(a, b) / step) * step);
          const to = Math.min(last, Math.max(step, Math.ceil(Math.max(a, b) / step) * step));
          return [from, to - from] as const;
        };
        const lastX = end(start.x, now.x, cols, most.cols, right);
        const lastY = end(start.y, now.y, rows, most.rows, behind);
        const [x, w] = along(start.x, now.x, across, lastX);
        const [y, d] = along(start.y, now.y, deep, lastY);
        return { x, y, w, d };
      };
      const fits = ({ x, y, w, d }: ReturnType<typeof covered>) =>
        w > 0 && d > 0 && isFree(plan, x, y, this.act.room(w, d, x, y), { layer });
      /** Whole cells; halves, one way or both, where something else has a part of them. */
      const area = (now: { x: number; y: number }) =>
        STEPS.map((steps) => covered(now, steps)).find(fits) ?? covered(now, [1, 1]);
      let last = area(start);
      let pulled = false;
      const paint = () => {
        ghost.classList.toggle("wrong", !fits(last));
        for (const [k, v] of Object.entries({
          x: last.x * PITCH,
          y: top(last.y, last.d),
          width: last.w * PITCH,
          height: last.d * PITCH,
        })) {
          ghost.setAttribute(k, String(v));
        }
      };
      paint();
      const move = (m: PointerEvent) => {
        pulled ||= Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 4;
        last = area(place(m));
        paint();
      };
      follow(root, e, move, (letGo) => {
        ghost.remove();
        if (this.plan !== plan) return;
        // A mere click lets go of the chosen bin first.
        if (letGo && !pulled && chosen !== undefined) this.act.choose(undefined);
        else if (letGo && fits(last)) {
          // The new one is moved and removed by keys at once.
          this.focusChosen = true;
          if (!this.act.add(last.x, last.y, last.w, last.d)) this.focusChosen = false;
        } else if (letGo) this.act.refuse();
      });
    });

    const shapes: SVGElement[] = [];
    this.names = [];
    plan.items.forEach((item, i) => {
      if (layerOf(item) !== layer) return;
      const others = { but: i, layer };
      const step = stepFor(item);
      const room = roomOf(item.design);
      const [w, d] = [room.x.to - room.x.from, room.y.to - room.y.from];
      const lies = (x: number, y: number) =>
        `translate(${(x + room.x.from) * PITCH} ${top(y + room.y.from, d)})`;
      const size = sizeOf(item.design);
      const walls = item.design.kind === "walls";
      const high =
        walls || item.design.heightMode === "units"
          ? `${item.design.heightUnits}`
          : `${Math.round(item.design.height)} mm`;
      const name = `${size}×${high}`;
      const text = svg("text", {}, ...nameLines(size, high));
      const g = svg(
        "g",
        {
          class: `item drawn${walls ? " walls" : ""}${i === chosen ? " chosen" : ""}${wrong.has(i) ? " wrong" : ""}`,
          tabindex: 0,
          role: "button",
          "aria-pressed": String(i === chosen),
          "aria-label": `${walls ? "Walls" : "Bin"} ${name} at column ${item.x + 1}, row ${item.y + 1}${wrong.has(i) ? ", does not fit here" : ""}`,
          transform: lies(item.x, item.y),
          // Each in its own filament.
          style: inPart(item.design),
        },
        svg("rect", { x: 1, y: 1, width: w * PITCH - 2, height: d * PITCH - 2, rx: PLATE_RADIUS }),
        ...(walls ? standing(item.design) : []),
        text,
      );
      this.names.push({ text, wide: w * PITCH, deep: d * PITCH });
      g.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const start = place(e);
        let to = { x: item.x, y: item.y };
        const paint = () => {
          this.away();
          g.setAttribute("transform", lies(to.x, to.y));
          g.classList.toggle("wrong", !isFree(plan, to.x, to.y, room, others));
        };
        const move = (m: PointerEvent) => {
          const now = place(m);
          const snap = (at: number, by: number, own: number, all: number, high: number) =>
            Math.max(0, snappedWithin(at + by + high, own, all, step, high) - high);
          const next = {
            x: snap(item.x, now.x - start.x, cols, most.cols, room.x.high),
            y: snap(item.y, now.y - start.y, rows, most.rows, room.y.high),
          };
          if (next.x === to.x && next.y === to.y) return;
          to = next;
          paint();
        };
        follow(g, e, move, (letGo) => {
          if (this.plan !== plan) return;
          if (!letGo) {
            to = { x: item.x, y: item.y };
            paint();
            this.surround();
          } else if (to.x === item.x && to.y === item.y) this.click(i);
          else if (isFree(plan, to.x, to.y, room, others)) this.act.move(i, to.x, to.y);
          else {
            this.act.choose(i);
            this.act.refuse();
          }
        });
      });
      g.addEventListener("keydown", (e) => {
        const way = arrowWay(e.key, e.shiftKey ? step : 1);
        if (way) {
          const [x, y] = [item.x + way[0], item.y + way[1]];
          if (isFree(plan, x, y, room, others)) this.act.move(i, x, y);
          else this.act.refuse();
        } else if (e.key === "Delete" || e.key === "Backspace") this.act.remove(i);
        else if (e.key === "Enter") this.act.open(i);
        else if (e.key === " ") this.act.choose(i);
        else return;
        e.preventDefault();
      });
      root.append(g);
      shapes[i] = g;
    });
    this.held = chosen === undefined ? undefined : shapes[chosen];
    const one = chosen === undefined ? undefined : plan.items[chosen];
    this.pull = (sides, e, handle) => {
      const { held } = this;
      if (chosen === undefined || !one || !held) return;
      const [across, down] = sides;
      const step = stepFor(one);
      const start = place(e);
      const room = roomOf(one.design);
      // One of a free size keeps what it has beyond whole units.
      const free = one.design.kind === "bin" && one.design.customSize;
      const by = (edge: number, moved: number, own: number, all: number, drawer: Span) => {
        if (!free) return Math.max(0, snappedWithin(edge + moved, own, all, step)) - edge;
        // As far as the drawer goes, in steps from where it was.
        const least = Math.ceil((drawer.from - edge) / step - 1e-6) * step;
        const farthest = Math.floor((drawer.to - edge) / step + 1e-6) * step;
        return Math.min(farthest, Math.max(least, Math.round(moved / step) * step));
      };
      const inX = { from: left / PITCH, to: (left + width) / PITCH };
      const inY = { from: rows - (back + depth) / PITCH, to: rows - back / PITCH };
      let to: PlanItem | undefined = one;
      const fits = () =>
        to !== undefined &&
        isFree(plan, to.x, to.y, roomOf(to.design), { but: chosen, layer: layerOf(to) });
      const move = (m: PointerEvent) => {
        const now = place(m);
        const [dx, dy] = [now.x - start.x, now.y - start.y];
        const next = resized(one, {
          left: across < 0 ? by(one.x + room.x.from, dx, cols, most.cols, inX) : 0,
          right: across > 0 ? by(one.x + room.x.to, dx, cols, most.cols, inX) : 0,
          // Down on the screen is towards the front.
          front: down > 0 ? by(one.y + room.y.from, dy, rows, most.rows, inY) : 0,
          back: down < 0 ? by(one.y + room.y.to, dy, rows, most.rows, inY) : 0,
        });
        // Past what it can be, it stays as it was last.
        if (!next) return;
        to = next;
        const { x, y } = roomOf(to.design);
        const [w, d] = [x.to - x.from, y.to - y.from];
        held.setAttribute(
          "transform",
          `translate(${(to.x + x.from) * PITCH} ${top(to.y + y.from, d)})`,
        );
        held.classList.add("pulled");
        held.classList.toggle("wrong", !fits());
        const shape = held.querySelector("rect");
        shape?.setAttribute("width", String(w * PITCH - 2));
        shape?.setAttribute("height", String(d * PITCH - 2));
        const name = this.names.find((n) => held.contains(n.text));
        if (name) {
          name.text.replaceChildren(svg("tspan", {}, sizeOf(to.design)));
          [name.wide, name.deep] = [w * PITCH, d * PITCH];
          this.write();
        }
        this.surround();
      };
      follow(handle, e, move, (letGo) => {
        if (this.plan !== plan) return;
        if (letGo && to && to !== one && fits()) {
          this.act.resize(chosen, to);
          return;
        }
        if (letGo && !fits()) this.act.refuse();
        // As it was.
        this.show(plan, chosen, layer);
      });
    };
    const held = this.focusChosen || this.drawing?.contains(document.activeElement) === true;
    // The pointer made it: the frame that shows where keys go would only be in the way.
    root.classList.toggle("by-pointer", this.focusChosen);
    this.focusChosen = false;
    // Only the drawing: what lies over it keeps the focus.
    if (this.drawing) this.drawing.replaceWith(root);
    else this.box.prepend(root);
    this.drawing = root;
    const from = this.focusNext;
    this.focusNext = undefined;
    if (from !== undefined) {
      // Those of other layers have none.
      const here = shapes.flatMap((shape, i) => [{ shape, i }]);
      const next = here.find((s) => s.i >= from) ?? here.at(-1);
      // An empty drawing takes it itself, so that Tab goes on from here.
      (next?.shape ?? root).focus();
    } else if (held && chosen !== undefined) shapes[chosen]?.focus();
    this.hint?.remove();
    this.hint = undefined;
    if (plan.items.length === 0) {
      this.hint = h("p", { class: "hint" }, "Pull over the grid to put a bin there.");
      this.box.append(this.hint);
    }
    this.write();
    this.surround();
  }

  /** Takes away what lies around the chosen one while something is moved. */
  private away(): void {
    this.grips.place(undefined, { width: 0, height: 0 });
  }
}
