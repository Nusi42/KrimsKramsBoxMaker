// The inside of a bin as a grid of cells: which dividers stand, which cells
// make one compartment, and where a compartment touches a wall. No geometry
// kernel in here, only counting.
import type { Box2, Side } from "./shapes.ts";
import type { Design } from "./fields.ts";

/** Where the cells begin and end along one axis. */
export interface Axis {
  /** The inner faces of the outer walls. */
  from: number;
  to: number;
  /** The middles of the dividers between them, ascending. */
  lines: readonly number[];
  /** The thickness of a divider. */
  thickness: number;
}

export interface Grid {
  x: Axis;
  y: Axis;
  cols: number;
  rows: number;
  /** The dividers taken out: `v<line>.<row>` upright, `h<line>.<column>` crosswise. */
  open: ReadonlySet<string>;
}

/** A block of cells, both ends included. */
export interface CellRect {
  c0: number;
  c1: number;
  r0: number;
  r1: number;
}

/** A stretch of one wall that one compartment touches: cells `from` to `to` of row or column `at`. */
export interface Run {
  at: number;
  from: number;
  to: number;
}

/** The narrowest compartment that is still made. */
const MIN_CELL = 1;

function axis(
  from: number,
  to: number,
  count: number,
  at: readonly number[],
  thickness: number,
): Axis {
  const wanted =
    at.length > 0
      ? at.map((n) => from + n)
      : Array.from(
          { length: count - 1 },
          (_, i) => from + ((i + 1) * (to - from + thickness)) / count - thickness / 2,
        );
  // A divider that leaves no room beside it is dropped.
  const lines: number[] = [];
  for (const line of wanted) {
    const before = lines.at(-1);
    const start = before === undefined ? from : before + thickness / 2;
    if (line - thickness / 2 - start >= MIN_CELL && to - line - thickness / 2 >= MIN_CELL) {
      lines.push(line);
    }
  }
  return { from, to, lines, thickness };
}

export function makeGrid(d: Design, inner: Box2): Grid {
  const x = axis(inner.x0, inner.x1, d.columns, d.columnsAt, d.dividerThickness);
  const y = axis(inner.y0, inner.y1, d.rows, d.rowsAt, d.dividerThickness);
  return { x, y, cols: x.lines.length + 1, rows: y.lines.length + 1, open: new Set(d.openWalls) };
}

/** The room of cells `a` to `b` along an axis. */
export function span(axis: Axis, a: number, b: number): [number, number] {
  const before = axis.lines[a - 1];
  const after = axis.lines[b];
  return [
    before === undefined ? axis.from : before + axis.thickness / 2,
    after === undefined ? axis.to : after - axis.thickness / 2,
  ];
}

export function boxOf(g: Grid, r: CellRect): Box2 {
  const [x0, x1] = span(g.x, r.c0, r.c1);
  const [y0, y1] = span(g.y, r.r0, r.r1);
  return { x0, x1, y0, y1 };
}

/** The name of a divider in `open`: `way` is `v` for an upright one, `h` for a crosswise one. */
const nameOf = (way: "v" | "h", line: number, lane: number) => `${way}${line}.${lane}`;

/** Whether the upright wall left of column `line` stands beside row `row`. */
export const upright = (g: Grid, line: number, row: number): boolean =>
  line <= 0 || line >= g.cols || !g.open.has(nameOf("v", line, row));

/** Whether the crosswise wall in front of row `line` stands at column `col`. */
export const crosswise = (g: Grid, line: number, col: number): boolean =>
  line <= 0 || line >= g.rows || !g.open.has(nameOf("h", line, col));

/** One piece of a divider, between two crossings. */
export interface Divider {
  /** Its name in the design's `openWalls`. */
  name: string;
  /** It runs from the front to the back. */
  upright: boolean;
  /** The columns or rows before it, and the row or column it stands in, from 0. */
  line: number;
  lane: number;
  /** Its middle on the axis it crosses, and its ends on the other. */
  at: number;
  from: number;
  to: number;
  /** It was not taken out. */
  stands: boolean;
}

/** Every piece of every divider, the upright ones first. */
export function dividers(g: Grid): Divider[] {
  const pieces = (way: "v" | "h", across: Axis, along: Axis, lanes: number): Divider[] =>
    across.lines.flatMap((at, i) =>
      Array.from({ length: lanes }, (_, lane) => {
        const [from, to] = span(along, lane, lane);
        const line = i + 1;
        const stands = (way === "v" ? upright : crosswise)(g, line, lane);
        return {
          name: nameOf(way, line, lane),
          upright: way === "v",
          line,
          lane,
          at,
          from,
          to,
          stands,
        };
      }),
    );
  return [...pieces("v", g.x, g.y, g.rows), ...pieces("h", g.y, g.x, g.cols)];
}

/**
 * The largest blocks of cells without a divider in them. Together they cover
 * every compartment, whatever its shape: an L is two blocks that overlap.
 */
export function blocks(g: Grid): CellRect[] {
  const found: CellRect[] = [];
  for (let r0 = 0; r0 < g.rows; r0++) {
    for (let c0 = 0; c0 < g.cols; c0++) {
      let highest = g.rows - 1;
      for (let c1 = c0; c1 < g.cols; c1++) {
        // Column c1 joins only as far up as nothing stands in the way.
        let r1 = r0;
        const joins = (r: number) => c1 === c0 || !upright(g, c1, r);
        if (!joins(r0)) break;
        while (r1 < highest && !crosswise(g, r1 + 1, c1) && joins(r1 + 1)) r1++;
        highest = r1;
        found.push({ c0, c1, r0, r1 });
      }
    }
  }
  const inside = (a: CellRect, b: CellRect) =>
    a !== b && a.c0 >= b.c0 && a.c1 <= b.c1 && a.r0 >= b.r0 && a.r1 <= b.r1;
  return found.filter((a) => !found.some((b) => inside(a, b)));
}

/**
 * The largest block of each compartment by its measures, the compartments read
 * like a page: from the back left, row by row.
 */
export function compartmentBlocks(g: Grid): CellRect[] {
  const group = new Map<string, number>();
  const visit = (c: number, r: number, id: number): void => {
    const key = `${c}.${r}`;
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows || group.has(key)) return;
    group.set(key, id);
    if (!upright(g, c, r)) visit(c - 1, r, id);
    if (!upright(g, c + 1, r)) visit(c + 1, r, id);
    if (!crosswise(g, r, c)) visit(c, r - 1, id);
    if (!crosswise(g, r + 1, c)) visit(c, r + 1, id);
  };
  let count = 0;
  for (let r = g.rows - 1; r >= 0; r--)
    for (let c = 0; c < g.cols; c++) if (!group.has(`${c}.${r}`)) visit(c, r, count++);
  const area = (b: CellRect) => {
    const { x0, x1, y0, y1 } = boxOf(g, b);
    return (x1 - x0) * (y1 - y0);
  };
  const largest: CellRect[] = [];
  for (const b of blocks(g)) {
    const id = group.get(`${b.c0}.${b.r0}`) ?? 0;
    const best = largest[id];
    if (!best || area(b) > area(best) + 1e-6) largest[id] = b;
  }
  return largest;
}

/**
 * The stretches of wall on one side of the compartments, one for each
 * compartment and row, read like a page: the back row first, from the left.
 */
export function runs(g: Grid, side: Side): Run[] {
  const across = side === "front" || side === "back";
  const lanes = across ? g.rows : g.cols;
  const cells = across ? g.cols : g.rows;
  const far = side === "back" || side === "right" ? 1 : 0;
  const stands = (lane: number, cell: number) =>
    across ? crosswise(g, lane + far, cell) : upright(g, lane + far, cell);
  const divided = (lane: number, cell: number) =>
    across ? upright(g, cell, lane) : crosswise(g, cell, lane);
  const out: Run[] = [];
  for (let i = 0; i < lanes; i++) {
    const at = across ? lanes - 1 - i : i;
    let from = -1;
    for (let cell = 0; cell <= cells; cell++) {
      const goesOn = cell < cells && stands(at, cell);
      if (from >= 0 && (!goesOn || divided(at, cell))) {
        out.push({ at, from, to: cell - 1 });
        from = -1;
      }
      if (goesOn && from < 0) from = cell;
    }
  }
  return out;
}
