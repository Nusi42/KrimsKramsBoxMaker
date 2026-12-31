// The drawer plan as a drawing: pull open a bin, move it, choose it.
import type { Design } from "../engine/design.ts";
import { PITCH, PLATE_RADIUS } from "../engine/spec.ts";
import { arrowWay, follow, h, placeIn, svg } from "./dom.ts";
import { wallPlan } from "../engine/walls.ts";
import {
  closedIn,
  halvedCells,
  isFree,
  layerOf,
  misplaced,
  planGrid,
  roomOf,
  standings,
  unfooted,
  type Plan,
  type Room,
} from "./plan-model.ts";

export interface PlanActions {
  /** What a new bin or area of walls of this many units would take up. */
  room: (width: number, depth: number, x: number, y: number) => Room;
  /** Something was let go where it cannot be. */
  refuse: () => void;
  add: (x: number, y: number, width: number, depth: number) => void;
  move: (index: number, x: number, y: number) => void;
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

/** In ms. */
const DOUBLE_CLICK = 500;

export class PlanView {
  private readonly box: HTMLElement;
  private readonly act: PlanActions;
  private last = { index: -1, at: 0 };

  constructor(box: HTMLElement, act: PlanActions) {
    this.box = box;
    this.act = act;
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
    const { cols, rows } = planGrid(plan);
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
    const step = plan.half ? 0.5 : 1;
    const place = (e: PointerEvent) => {
      const p = placeIn(root, e);
      return p ? { x: p.x / PITCH, y: rows - p.y / PITCH } : { x: 0, y: 0 };
    };

    // Pulling over free cells makes a bin.
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target instanceof Element && e.target.closest(".item"))) return;
      const start = place(e);
      if (start.x < 0 || start.y < 0 || start.x >= cols || start.y >= rows) return;
      const ghost = svg("rect", { class: "ghost", rx: PLATE_RADIUS });
      root.append(ghost);
      const area = (now: { x: number; y: number }) => {
        const low = (a: number, b: number) => Math.max(0, Math.floor(Math.min(a, b) / step) * step);
        const high = (a: number, b: number, most: number) =>
          Math.min(most, Math.max(step, Math.ceil(Math.max(a, b) / step) * step));
        const x = low(start.x, now.x);
        const y = low(start.y, now.y);
        return { x, y, w: high(start.x, now.x, cols) - x, d: high(start.y, now.y, rows) - y };
      };
      let last = area(start);
      let pulled = false;
      const paint = () => {
        const free = isFree(plan, last.x, last.y, this.act.room(last.w, last.d, last.x, last.y), {
          layer,
        });
        ghost.classList.toggle("wrong", !free);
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
        // A mere click lets go of the chosen bin first.
        if (letGo && !pulled && chosen !== undefined) this.act.choose(undefined);
        else if (
          letGo &&
          isFree(plan, last.x, last.y, this.act.room(last.w, last.d, last.x, last.y), { layer })
        )
          this.act.add(last.x, last.y, last.w, last.d);
        else if (letGo) this.act.refuse();
      });
    });

    const shapes: SVGElement[] = [];
    plan.items.forEach((item, i) => {
      if (layerOf(item) !== layer) return;
      const others = { but: i, layer };
      const room = roomOf(item.design);
      const [w, d] = [room.x.to - room.x.from, room.y.to - room.y.from];
      const lies = (x: number, y: number) =>
        `translate(${(x + room.x.from) * PITCH} ${top(y + room.y.from, d)})`;
      const size = item.design.customSize
        ? `${Math.round(item.design.outsideWidth)}×${Math.round(item.design.outsideDepth)} mm`
        : `${item.design.width}×${item.design.depth}`;
      const walls = item.design.kind === "walls";
      const high =
        walls || item.design.heightMode === "units"
          ? `${item.design.heightUnits}`
          : `${Math.round(item.design.height)} mm`;
      const name = `${size}×${high}`;
      const g = svg(
        "g",
        {
          class: `item${walls ? " walls" : ""}${i === chosen ? " chosen" : ""}${wrong.has(i) ? " wrong" : ""}`,
          tabindex: 0,
          role: "button",
          "aria-pressed": String(i === chosen),
          "aria-label": `${walls ? "Walls" : "Bin"} ${name} at column ${item.x + 1}, row ${item.y + 1}${wrong.has(i) ? ", does not fit here" : ""}`,
          transform: lies(item.x, item.y),
        },
        svg("rect", { x: 1, y: 1, width: w * PITCH - 2, height: d * PITCH - 2, rx: PLATE_RADIUS }),
        ...(walls ? standing(item.design) : []),
        svg(
          "text",
          {
            x: (w * PITCH) / 2,
            y: (d * PITCH) / 2,
            "font-size": Math.min(11, (w * 88) / Math.max(8, name.length)),
          },
          name,
        ),
      );
      g.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const start = place(e);
        let to = { x: item.x, y: item.y };
        const paint = () => {
          g.setAttribute("transform", lies(to.x, to.y));
          g.classList.toggle("wrong", !isFree(plan, to.x, to.y, room, others));
        };
        const move = (m: PointerEvent) => {
          const now = place(m);
          const snap = (at: number, by: number, most: number) =>
            Math.min(most, Math.max(0, at + Math.round(by / step) * step));
          to = {
            x: snap(item.x, now.x - start.x, cols - room.x.high),
            y: snap(item.y, now.y - start.y, rows - room.y.high),
          };
          paint();
        };
        follow(g, e, move, (letGo) => {
          if (!letGo) {
            to = { x: item.x, y: item.y };
            paint();
          } else if (to.x === item.x && to.y === item.y) this.click(i);
          else if (isFree(plan, to.x, to.y, room, others)) this.act.move(i, to.x, to.y);
          else {
            this.act.choose(i);
            this.act.refuse();
          }
        });
      });
      g.addEventListener("keydown", (e) => {
        const way = arrowWay(e.key, step);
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
    const held = this.box.contains(document.activeElement);
    this.box.replaceChildren(root);
    if (held && chosen !== undefined) shapes[chosen]?.focus();
    if (plan.items.length === 0) {
      this.box.append(h("p", { class: "hint" }, "Pull over the grid to put a bin there."));
    }
  }
}
