// The edges of a baseplate, entered around a small plan of it from above: what is asked
// for on each side, what comes of it, and how many units have room between them.
import { drawerUnits, plateBorders, plateLayout } from "../engine/baseplate.ts";
import type { Design } from "../engine/design.ts";
import { fieldOf, type FieldKey } from "../engine/fields.ts";
import { roughLength } from "../kit/print/lengths.ts";
import { h, redraw, svg } from "./dom.ts";
import { icon } from "./icons.ts";
import { Inputs } from "./inputs.ts";
import { t } from "./lang.ts";
import { explained, type Row } from "./rows.ts";

export const EDGE_KEYS = [
  "edgeEach",
  "edge",
  "edgeFront",
  "edgeBack",
  "edgeLeft",
  "edgeRight",
] as const satisfies readonly FieldKey[];
const SIDES = [
  ["back", "edgeBack", "top"],
  ["left", "edgeLeft", "left"],
  ["right", "edgeRight", "right"],
  ["front", "edgeFront", "bottom"],
] as const;

/** The plate from above, to scale, in a drawing as large as the drawer. */
function planOf(d: Design): SVGSVGElement {
  const layout = plateLayout(d);
  const { xs, ys, outline: o } = layout;
  const [wide, deep] = [o.x1 - o.x0, o.y1 - o.y0];
  const gap = d.fitDrawer ? d.drawerGap : 0;
  const line = Math.max(wide, deep) * 0.012;
  const out = gap + line;
  const { cols, rows } = drawerUnits(d);
  const border = plateBorders(layout);
  // One that is hardly there still shows where it is.
  const least = line * 1.5;
  const strip = {
    back: { x: o.x0, y: -o.y1, width: wide, height: Math.max(least, border.back) },
    front: {
      x: o.x0,
      y: -o.y0 - Math.max(least, border.front),
      width: wide,
      height: Math.max(least, border.front),
    },
    left: { x: o.x0, y: -o.y1, width: Math.max(least, border.left), height: deep },
    right: {
      x: o.x1 - Math.max(least, border.right),
      y: -o.y1,
      width: Math.max(least, border.right),
      height: deep,
    },
  };
  const bar = d.pitch * 0.07;
  return svg(
    "svg",
    {
      viewBox: `${o.x0 - out} ${-o.y1 - out} ${wide + 2 * out} ${deep + 2 * out}`,
      "aria-hidden": "true",
    },
    svg("rect", {
      class: d.fitDrawer ? "drawer" : "drawer none",
      x: o.x0 - gap,
      y: -o.y1 - gap,
      width: wide + 2 * gap,
      height: deep + 2 * gap,
    }),
    svg("rect", { class: "plate", x: o.x0, y: -o.y1, width: wide, height: deep }),
    ...SIDES.map(([side]) => svg("rect", { class: `strip ${side}`, ...strip[side] })),
    ...xs.flatMap((x) =>
      ys.map((y) =>
        svg("rect", {
          class: "socket",
          x: x.from + bar,
          y: -y.from - y.size + bar,
          width: x.size - 2 * bar,
          height: y.size - 2 * bar,
        }),
      ),
    ),
    svg(
      "text",
      { x: (o.x0 + o.x1) / 2, y: -(o.y0 + o.y1) / 2, "font-size": Math.max(wide, deep) * 0.1 },
      `${cols} × ${rows}`,
    ),
  );
}

export function edgesRow(set: (values: Partial<Design>, name: string) => void): Row<FieldKey> {
  const field = fieldOf("edge");
  let linked = true;
  const inputs = new Inputs((key, value) => {
    const to = linked ? "edge" : key;
    set({ [to]: value }, to);
  });
  const sides = SIDES.map(([side, key, at]) => {
    const own = fieldOf(key);
    if (own.type !== "number") throw new Error(`${key} is no length`);
    const id = `field-${key}`;
    const { control, fill } = inputs.make(key, own, id);
    const got = h("output", { id: `${id}-got`, for: id });
    const input = control.querySelector("input");
    input?.setAttribute("aria-label", t(own.label));
    input?.setAttribute("title", t(own.label));
    input?.setAttribute("aria-describedby", `${id}-got`);
    const sign = h("span", { class: "sign", "aria-hidden": "true" });
    const box = h(
      "div",
      { class: `side ${at}`, "data-side": side },
      h("span", {}, sign, control),
      got,
    );
    return { side, fill, got, sign, box };
  });
  const plan = h("div", { class: "plan-of-edges drawn" });
  const link = h("button", {
    type: "button",
    id: "field-edgeEach",
    class: "link",
    "aria-label": "The same on all sides",
    title: "The same on all sides",
  });
  link.addEventListener("click", () => {
    set({ edgeEach: linked }, "");
  });
  const { button, more } = explained(field.label, field.help ?? "", "field-edge-help");
  const around = h(
    "div",
    { class: "edges", role: "group", "aria-label": field.label },
    ...sides.map((s) => s.box),
    plan,
    link,
  );
  // The side that is being entered is lit in the plan.
  const light = (e: FocusEvent, on: boolean) => {
    const side = (e.target as Element).closest<HTMLElement>("[data-side]")?.dataset.side;
    if (on && side !== undefined) around.dataset.lit = side;
    else delete around.dataset.lit;
  };
  around.addEventListener("focusin", (e) => {
    light(e, true);
  });
  around.addEventListener("focusout", (e) => {
    light(e, false);
  });
  return {
    element: h(
      "div",
      { class: "row wide edges-row", "data-key": "edge" },
      h("div", { class: "name" }, h("span", {}, field.label), button),
      around,
      more,
    ),
    show: (v) => {
      const d = v.of as unknown as Design;
      linked = !d.edgeEach;
      const { edge } = d;
      const all = { edgeFront: edge, edgeBack: edge, edgeLeft: edge, edgeRight: edge };
      const shown = linked ? { ...v, of: { ...v.of, ...all } } : v;
      const border = plateBorders(plateLayout(d));
      for (const { side, fill, got, sign } of sides) {
        fill(shown);
        sign.textContent = d.fitDrawer ? "≥" : "+";
        got.textContent = roughLength(border[side], v.unit).replace(/ .*/, "");
      }
      link.setAttribute("aria-pressed", String(linked));
      link.replaceChildren(icon(linked ? "linked" : "unlinked"));
      redraw(plan, planOf(d));
    },
  };
}
