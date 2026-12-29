// The drawings in the settings: dividers, cells, walls and floors to click,
// seen from above with the front at the bottom, and surfaces to put things on.
import { cornerCuts } from "../engine/corners.ts";
import { closedCells, plateLayout, plateSplits } from "../engine/baseplate.ts";
import { footprint } from "../engine/base.ts";
import { gridOf } from "../engine/bin.ts";
import { cabinetSize, drawerDesign } from "../engine/cabinet.ts";
import { dividers, type Divider } from "../engine/compartments.ts";
import type { Design } from "../engine/design.ts";
import { centred, type Box2, type Vec2 } from "../engine/shapes.ts";
import { BIN_RADIUS, PLATE_RADIUS } from "../engine/spec.ts";
import { footedPieces, footedPlan, middleOf } from "../engine/footed.ts";
import { byThemselves } from "../engine/fields.ts";
import { pieces, wallPlan } from "../engine/walls.ts";
import { svg, toggles } from "./dom.ts";

const flipped = (names: readonly string[], name: string) =>
  names.includes(name) ? names.filter((n) => n !== name) : [...names, name];

/** A drawing of a rectangle, with room for its outline. */
export function drawing(b: Box2, radius = 0): SVGSVGElement {
  const [width, height] = [b.x1 - b.x0, b.y1 - b.y0];
  const edge = Math.max(width, height) * 0.02;
  return svg(
    "svg",
    { viewBox: `${b.x0 - edge} ${-b.y1 - edge} ${width + 2 * edge} ${height + 2 * edge}` },
    svg("rect", { class: "outline", x: b.x0, y: -b.y1, width, height, rx: radius }),
  );
}

/** Where a click means this line: a rectangle, because a bare line has no width of its own. */
const grab = ({ x1, x2, y1, y2 }: ReturnType<typeof lineOf>, wide: number) => {
  const [w, h] = [Math.abs(x2 - x1), Math.abs(y2 - y1)];
  return svg("rect", {
    class: "grab",
    x: Math.min(x1, x2) - (w === 0 ? wide / 2 : 0),
    y: Math.min(y1, y2) - (h === 0 ? wide / 2 : 0),
    width: w || wide,
    height: h || wide,
  });
};

/** Where a divider's line begins and ends in a drawing. */
export const lineOf = ({
  upright,
  at,
  from,
  to,
}: Pick<Divider, "upright" | "at" | "from" | "to">) =>
  upright ? { x1: at, x2: at, y1: -from, y2: -to } : { x1: from, x2: to, y1: -at, y2: -at };

/** The bin whose inside a design has: a drawer of a cabinet is made like one. */
export const insideOf = (d: Design): Design => (d.kind === "cabinet" ? drawerDesign(d) : d);

/** The bin from above with the dividers that stand. */
export function floorDrawing(d: Design): SVGSVGElement {
  const root = drawing(footprint(d), BIN_RADIUS);
  if (d.interior !== "compartments") return root;
  for (const divider of dividers(gridOf(d)))
    if (divider.stands) root.append(svg("line", { class: "divider", ...lineOf(divider) }));
  return root;
}

export function wallEditor(of: Design, change: (names: string[]) => void): SVGSVGElement {
  const d = insideOf(of);
  const root = drawing(footprint(d), BIN_RADIUS);
  for (const divider of dividers(gridOf(d))) {
    const { name, upright, line, lane, stands } = divider;
    const ends = lineOf(divider);
    root.append(
      toggles(
        svg("g", { class: "wall" }, grab(ends, 10), svg("line", { class: "ink", ...ends })),
        upright
          ? `Divider right of column ${line}, row ${lane + 1}`
          : `Divider behind row ${line}, column ${lane + 1}`,
        stands,
        () => {
          change(flipped(d.openWalls, name));
        },
        name,
      ),
    );
  }
  return root;
}

/** The cells of a baseplate that walls take. */
function gridDrawing(d: Design): { root: SVGSVGElement; thin: number } {
  const plan = wallPlan(d);
  const { cols, rows, step } = plan;
  const middle = middleOf(plan);
  const root = drawing(centred(cols * step, rows * step), PLATE_RADIUS);
  root.classList.add("joined");
  // So that a line is as wide on the page whatever the size.
  const thin = (Math.max(cols, rows) * step) / 84;
  root.style.setProperty("--thin", String(thin));
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) root.append(cellAt("socket", ...middle(c, r), step));
  return { root, thin };
}
const cellAt = (name: string, x: number, y: number, step: number) =>
  svg("rect", {
    class: name,
    x: x - step / 2 + 1,
    y: -y - step / 2 + 1,
    width: step - 2,
    height: step - 2,
    rx: PLATE_RADIUS,
  });

/** The cells between walls on feet, each with or without a floor. */
export function floorsEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const { root } = gridDrawing(d);
  const { free, step } = footedPlan(d);
  for (const { name, x, y, filled } of free) {
    const [c = 0, r = 0] = name.split(".").map(Number);
    root.append(
      toggles(
        cellAt("cell", x, y, step),
        `Floor in column ${c + 1}, row ${r + 1}`,
        filled,
        () => {
          change(flipped(d.floorsOut, name));
        },
        name,
      ),
    );
  }
  for (const s of wallPlan(d).stretches)
    if (s.stands) root.append(svg("line", { class: "ink", ...lineOf(s) }));
  return root;
}

/** The walls between joints, with the cells of the baseplate below them. */
export function joinedEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const { step, stretches, joints } = wallPlan(d);
  const { root, thin } = gridDrawing(d);
  for (const s of stretches) {
    // Ends short of the joints, so that each click has one wall it can mean.
    const ends = lineOf({ ...s, from: s.from + step * 0.12, to: s.to - step * 0.12 });
    root.append(
      toggles(
        svg(
          "g",
          { class: "wall" },
          grab(ends, thin * 14),
          svg("line", { class: "ink", ...(s.stands ? lineOf(s) : ends) }),
        ),
        s.label,
        s.stands,
        () => {
          change(flipped(d.wallsTurned, s.name));
        },
        s.name,
      ),
    );
  }
  for (const { kind, x, y } of joints)
    root.append(svg("circle", { class: `joint ${kind}`, cx: x, cy: -y, r: step * 0.09 }));
  return root;
}

/** One side of a cabinet from outside, or its top. */
export function cabinetDrawing(d: Design, on: string): SVGSVGElement {
  const { width, depth, height } = cabinetSize(d);
  if (on === "cabinet-top") return drawing(centred(width, depth));
  return drawing({ x0: -depth / 2, x1: depth / 2, y0: 0, y1: height });
}

/** What there is to print, in words. */
export function pieceList(d: Design): string {
  const wall = (length: number, n: number) =>
    `${n} × wall of ${length} ${length === 1 ? "unit" : "units"}`;
  if (byThemselves(d)) {
    const { caps, walls, floors } = footedPieces(d);
    const lengths = new Map<number, number>();
    for (const w of walls) lengths.set(w.units, (lengths.get(w.units) ?? 0) + w.count);
    const tiles = floors.reduce((sum, f) => sum + f.count, 0);
    return [
      ...[...lengths].map(([length, n]) => wall(length, n)),
      ...caps.map(([kind, n]) => `${n} × ${kind} cap`),
      ...(tiles > 0 ? [`${tiles} × floor`] : []),
    ].join(", ");
  }
  const { joints, walls } = pieces(d);
  return [
    ...joints.map(([kind, n]) => `${n} × ${kind} joint`),
    ...walls.map(([length, n]) => wall(length, n)),
  ].join(", ");
}

/** What a drawer has not at its corners, drawn over its outline. */
const missingCorners = (loops: readonly Vec2[][]) =>
  loops.map((loop) =>
    svg("polygon", { class: "missing", points: loop.map(([x, y]) => `${x},${-y}`).join(" ") }),
  );

/** The grid's lines, each to split along or not. */
export function splitsEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const layout = plateLayout(d);
  const { xs, ys, outline } = layout;
  const { cols, rows } = plateSplits(d, layout);
  const root = drawing(outline, PLATE_RADIUS);
  root.append(...missingCorners(cornerCuts(d, outline)));
  const lines = (
    axis: "x" | "y",
    units: typeof xs,
    groups: readonly [number, number][],
    from: number,
    to: number,
  ) => {
    const now = groups.slice(1).map(([i]) => i);
    units.slice(1).forEach((u, n) => {
      const i = n + 1;
      const ends = lineOf({ upright: axis === "x", at: u.from, from, to });
      root.append(
        toggles(
          svg("g", { class: "wall" }, grab(ends, 14), svg("line", { class: "ink", ...ends })),
          axis === "x" ? `Split right of column ${i}` : `Split behind row ${i}`,
          now.includes(i),
          () => {
            // What the program chose along this axis is what the first click changes.
            const others = d.splitAt.filter((name) => !name.startsWith(axis));
            const next = now.includes(i) ? now.filter((k) => k !== i) : [...now, i];
            change([...others, ...next.map((k) => `${axis}${k}`)]);
          },
          `${axis}${i}`,
        ),
      );
    });
  };
  lines("x", xs, cols, outline.y0, outline.y1);
  lines("y", ys, rows, outline.x0, outline.x1);
  return root;
}

export function cellEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const layout = plateLayout(d);
  const { xs, ys, outline } = layout;
  const closed = closedCells(d, layout);
  const root = drawing(outline, PLATE_RADIUS);
  root.append(...missingCorners(cornerCuts(d, outline)));
  xs.forEach((x, c) => {
    ys.forEach((y, r) => {
      const name = `${c}.${r}`;
      if (closed.has(name)) return;
      const cell = svg("rect", {
        class: "cell",
        x: x.from + 1.5,
        y: -(y.from + y.size) + 1.5,
        width: x.size - 3,
        height: y.size - 3,
        rx: PLATE_RADIUS,
      });
      root.append(
        toggles(
          cell,
          `Cell ${c + 1}, row ${r + 1}`,
          !d.plateCells.includes(name),
          () => {
            change(flipped(d.plateCells, name));
          },
          name,
        ),
      );
    });
  });
  return root;
}
