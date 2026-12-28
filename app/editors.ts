// The two drawings in the settings: a bin's dividers and a plate's cells,
// seen from above with the front at the bottom.
import { plateLayout } from "../engine/baseplate.ts";
import { binSize, gridOf } from "../engine/bin.ts";
import { dividers, type Divider } from "../engine/compartments.ts";
import type { Design } from "../engine/design.ts";
import type { Box2 } from "../engine/shapes.ts";
import { BIN_RADIUS, PLATE_RADIUS } from "../engine/spec.ts";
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

/** Where a divider's line begins and ends in a drawing. */
export const lineOf = ({ upright, at, from, to }: Divider) =>
  upright ? { x1: at, x2: at, y1: -from, y2: -to } : { x1: from, x2: to, y1: -at, y2: -at };

export function wallEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const root = drawing(binSize(d).outer, BIN_RADIUS);
  for (const divider of dividers(gridOf(d))) {
    const { name, upright, line, lane, stands } = divider;
    const ends = lineOf(divider);
    root.append(
      toggles(
        svg(
          "g",
          { class: "wall" },
          svg("line", { class: "grab", ...ends }),
          svg("line", { class: "ink", ...ends }),
        ),
        upright
          ? `Divider right of column ${line}, row ${lane + 1}`
          : `Divider behind row ${line}, column ${lane + 1}`,
        stands,
        () => {
          change(flipped(d.openWalls, name));
        },
      ),
    );
  }
  return root;
}

export function cellEditor(d: Design, change: (names: string[]) => void): SVGSVGElement {
  const { xs, ys, outline } = plateLayout(d);
  const root = drawing(outline, PLATE_RADIUS);
  xs.forEach((x, c) => {
    ys.forEach((y, r) => {
      const name = `${c}.${r}`;
      const cell = svg("rect", {
        class: "cell",
        x: x.from + 1.5,
        y: -(y.from + y.size) + 1.5,
        width: x.size - 3,
        height: y.size - 3,
        rx: PLATE_RADIUS,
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
