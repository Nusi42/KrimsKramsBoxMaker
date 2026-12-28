// The two drawings in the settings: a bin's dividers and a plate's cells,
// seen from above with the front at the bottom.
import { plateLayout } from "../engine/baseplate.ts";
import { binSize } from "../engine/bin.ts";
import { crosswise, makeGrid, span, upright } from "../engine/compartments.ts";
import type { Design } from "../engine/design.ts";
import { svg, toggles } from "./dom.ts";

const flipped = (names: readonly string[], name: string) =>
  names.includes(name) ? names.filter((n) => n !== name) : [...names, name];

export function drawing(x0: number, y0: number, width: number, height: number): SVGSVGElement {
  const edge = Math.max(width, height) * 0.02;
  return svg("svg", {
    viewBox: `${x0 - edge} ${-y0 - height - edge} ${width + 2 * edge} ${height + 2 * edge}`,
  });
}

export function wallEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const { outer } = binSize(d);
  const inner = {
    x0: outer.x0 + d.wall,
    x1: outer.x1 - d.wall,
    y0: outer.y0 + d.wall,
    y1: outer.y1 - d.wall,
  };
  const g = makeGrid(d, inner);
  const root = drawing(outer.x0, outer.y0, outer.x1 - outer.x0, outer.y1 - outer.y0);
  root.append(
    svg("rect", {
      class: "outline",
      x: outer.x0,
      y: -outer.y1,
      width: outer.x1 - outer.x0,
      height: outer.y1 - outer.y0,
      rx: 3.75,
    }),
  );
  const wall = (
    name: string,
    label: string,
    stands: boolean,
    line: Record<"x1" | "x2" | "y1" | "y2", number>,
  ) => {
    root.append(
      toggles(
        svg(
          "g",
          { class: "wall" },
          svg("line", { class: "grab", ...line }),
          svg("line", { class: "ink", ...line }),
        ),
        label,
        stands,
        () => {
          change(flipped(d.openWalls, name));
        },
      ),
    );
  };
  g.x.lines.forEach((x, i) => {
    for (let r = 0; r < g.rows; r++) {
      const [a, b] = span(g.y, r, r);
      wall(
        `v${i + 1}.${r}`,
        `Divider right of column ${i + 1}, row ${r + 1}`,
        upright(g, i + 1, r),
        { x1: x, x2: x, y1: -a, y2: -b },
      );
    }
  });
  g.y.lines.forEach((y, i) => {
    for (let c = 0; c < g.cols; c++) {
      const [a, b] = span(g.x, c, c);
      wall(
        `h${i + 1}.${c}`,
        `Divider behind row ${i + 1}, column ${c + 1}`,
        crosswise(g, i + 1, c),
        { x1: a, x2: b, y1: -y, y2: -y },
      );
    }
  });
  return root;
}

export function cellEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const { xs, ys, outline } = plateLayout(d);
  const root = drawing(outline.x0, outline.y0, outline.x1 - outline.x0, outline.y1 - outline.y0);
  root.append(
    svg("rect", {
      class: "outline",
      x: outline.x0,
      y: -outline.y1,
      width: outline.x1 - outline.x0,
      height: outline.y1 - outline.y0,
      rx: 4,
    }),
  );
  xs.forEach((x, c) => {
    ys.forEach((y, r) => {
      const name = `${c}.${r}`;
      const cell = svg("rect", {
        class: "cell",
        x: x.from + 1.5,
        y: -(y.from + y.size) + 1.5,
        width: x.size - 3,
        height: y.size - 3,
        rx: 4,
      });
      root.append(
        toggles(cell, `Cell ${c + 1}, row ${r + 1}`, !d.plateCells.includes(name), () => {
          change(flipped(d.plateCells, name));
        }),
      );
    });
  });
  return root;
}
