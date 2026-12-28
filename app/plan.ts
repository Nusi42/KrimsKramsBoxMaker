// The drawer plan as a drawing: pull open a bin, move it, choose it.
import { h, svg } from "./dom.ts";
import { gridOf, isFree, misplaced, type Plan } from "./plan-model.ts";

export interface PlanActions {
  add: (x: number, y: number, width: number, depth: number) => void;
  move: (index: number, x: number, y: number) => void;
  choose: (index: number | undefined) => void;
  open: (index: number) => void;
  remove: (index: number) => void;
}

/** Units of the drawing per grid unit. */
const UNIT = 42;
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

  show(plan: Plan, chosen: number | undefined): void {
    const { cols, rows } = gridOf(plan);
    const wrong = misplaced(plan);
    const width = Math.max(plan.width, cols * UNIT);
    const depth = Math.max(plan.depth, rows * UNIT);
    const left = (cols * UNIT - width) / 2;
    const back = (rows * UNIT - depth) / 2;
    const root = svg("svg", {
      class: "plan",
      viewBox: `${left - 6} ${back - 6} ${width + 12} ${depth + 12}`,
      "aria-label": `Drawer, ${cols} by ${rows} units, seen from above, front at the bottom`,
      role: "group",
    });
    root.append(svg("rect", { class: "drawer", x: left, y: back, width, height: depth, rx: 3 }));
    // The first row is at the front: at the bottom of the drawing.
    const top = (y: number, d: number) => (rows - y - d) * UNIT;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const [w, d] = [Math.min(1, cols - x), Math.min(1, rows - y)];
        root.append(
          svg("rect", {
            class: "socket",
            x: x * UNIT + 1,
            y: top(y, d) + 1,
            width: w * UNIT - 2,
            height: d * UNIT - 2,
            rx: 4,
          }),
        );
      }
    }
    const step = plan.half ? 0.5 : 1;
    const place = (e: PointerEvent) => {
      const m = root.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
      return { x: p.x / UNIT, y: rows - p.y / UNIT };
    };

    // Pulling over free cells makes a bin.
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target instanceof Element && e.target.closest(".item"))) return;
      const start = place(e);
      if (start.x < 0 || start.y < 0 || start.x >= cols || start.y >= rows) return;
      root.setPointerCapture(e.pointerId);
      const ghost = svg("rect", { class: "ghost", rx: 4 });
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
      const paint = () => {
        const free = isFree(plan, last.x, last.y, last.w, last.d);
        ghost.classList.toggle("wrong", !free);
        for (const [k, v] of Object.entries({
          x: last.x * UNIT,
          y: top(last.y, last.d),
          width: last.w * UNIT,
          height: last.d * UNIT,
        })) {
          ghost.setAttribute(k, String(v));
        }
      };
      paint();
      const move = (m: PointerEvent) => {
        last = area(place(m));
        paint();
      };
      const end = (done: boolean) => () => {
        root.removeEventListener("pointermove", move);
        ghost.remove();
        if (done && isFree(plan, last.x, last.y, last.w, last.d))
          this.act.add(last.x, last.y, last.w, last.d);
      };
      root.addEventListener("pointermove", move);
      root.addEventListener("pointerup", end(true), { once: true });
      root.addEventListener("pointercancel", end(false), { once: true });
    });

    plan.items.forEach((item, i) => {
      const { width: w, depth: d } = item.design;
      const high =
        item.design.heightMode === "units"
          ? `${item.design.heightUnits}`
          : `${Math.round(item.design.height)} mm`;
      const name = `${w}×${d}×${high}`;
      const g = svg(
        "g",
        {
          class: `item${i === chosen ? " chosen" : ""}${wrong.has(i) ? " wrong" : ""}`,
          tabindex: 0,
          role: "button",
          "aria-pressed": String(i === chosen),
          "aria-label": `Bin ${name} at column ${item.x + 1}, row ${item.y + 1}${wrong.has(i) ? ", does not fit here" : ""}`,
          transform: `translate(${item.x * UNIT} ${top(item.y, d)})`,
        },
        svg("rect", { x: 1, y: 1, width: w * UNIT - 2, height: d * UNIT - 2, rx: 4 }),
        svg(
          "text",
          { x: (w * UNIT) / 2, y: (d * UNIT) / 2, "font-size": Math.min(11, w * 11) },
          name,
        ),
      );
      g.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const start = place(e);
        g.setPointerCapture(e.pointerId);
        let to = { x: item.x, y: item.y };
        const move = (m: PointerEvent) => {
          const now = place(m);
          const snap = (at: number, by: number, most: number) =>
            Math.min(most, Math.max(0, at + Math.round(by / step) * step));
          to = {
            x: snap(item.x, now.x - start.x, cols - w),
            y: snap(item.y, now.y - start.y, rows - d),
          };
          g.setAttribute("transform", `translate(${to.x * UNIT} ${top(to.y, d)})`);
          g.classList.toggle("wrong", !isFree(plan, to.x, to.y, w, d, i));
        };
        const end = () => {
          g.removeEventListener("pointermove", move);
          if ((to.x !== item.x || to.y !== item.y) && isFree(plan, to.x, to.y, w, d, i))
            this.act.move(i, to.x, to.y);
          else this.click(i);
        };
        g.addEventListener("pointermove", move);
        g.addEventListener("pointerup", end, { once: true });
        g.addEventListener("pointercancel", end, { once: true });
      });
      g.addEventListener("keydown", (e) => {
        const ways: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, step],
          ArrowDown: [0, -step],
        };
        const way = ways[e.key];
        if (way) {
          const [x, y] = [item.x + way[0], item.y + way[1]];
          if (isFree(plan, x, y, w, d, i)) this.act.move(i, x, y);
        } else if (e.key === "Delete" || e.key === "Backspace") this.act.remove(i);
        else if (e.key === "Enter") this.act.open(i);
        else if (e.key === " ") this.act.choose(i);
        else return;
        e.preventDefault();
      });
      root.append(g);
    });
    const held = this.box.contains(document.activeElement);
    this.box.replaceChildren(root);
    if (held && chosen !== undefined) root.querySelectorAll<SVGElement>(".item")[chosen]?.focus();
    if (plan.items.length === 0) {
      this.box.append(h("p", { class: "hint" }, "Pull over the grid to put a bin there."));
    }
  }
}
