// Baseplates: a slab with a socket in every cell, cut into pieces that fit
// the printer.
import type { Extras } from "./decor.ts";
import { holesAlong, subdivide, unitBox, unitsAlong, type Unit } from "./base.ts";
import { cornerCuts, hitsCorner } from "./corners.ts";
import { isStacked, type Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import { standingOn } from "./regions.ts";
import {
  centred,
  inset,
  insetAt,
  OVER,
  type Box2,
  type CrossSection,
  type Manifold,
  type Shapes,
  type Side,
  type Vec2,
} from "./shapes.ts";
import { LAYER, PLATE_RADIUS, SOCKET, SOCKET_HEIGHT } from "./spec.ts";
import { RIDGE, towers } from "./towers.ts";

/** Left above a magnet, so it cannot be pulled through. */
const MAGNET_FLOOR = 0.8;
/** The floor of a weighted plate and the pockets in it, for steel or lead. */
const WEIGHT_FLOOR = 6.4;
const WEIGHT_POCKET = { size: 21.4, depth: 4 };
/** How far the lower edge can go in under the outer bars, which are widest there. */
const UNDER_BAR = 1.2;
/** A rim thinner than this does not print. */
export const MIN_RIM = 0.8;
/** What a round corner leaves of the edge, unless that is narrower anyway. */
const MIN_CORNER = 1.2;
/** A border as wide as this has room for the keys, so it can be a strip of its own. */
export const MIN_STRIP = 8;
/** The bow-tie keys. */
const KEY = { half: 6, neck: 1.6, end: 3, height: 2.2, roof: 0.2 };
/** The short key for a seam that crosses no other bar. */
const SHORT_KEY = { half: 1.6, neck: 2.4, end: 4 };

/**
 * The tabs that click into the next piece. They fill the pocket's height and
 * have a bump on their sides, half way up, that snaps into a groove. `reach` is
 * how far they stick out.
 */
const TAB = { reach: 5, neck: 1.4, from: 2, end: 2.6, corner: 0.4 };
/**
 * Tabs are small and print large for their size, so they have this much more play than keys.
 * Printed, 0.05 holds a tab that snaps firmly and 0.1 a little loosely; guides need the 0.1.
 */
const TAB_PLAY = { long: 0.05, short: 0.05, guide: 0.1 };
/** The short tab for a seam that crosses no other bar. Steep sides make up for its play. */
const SHORT_TAB = { reach: 1.3, neck: 2.4, end: 4.2 };
/**
 * How far from the end of a seam there is a guide, a short tab without a bump. It only keeps
 * the seam from opening there: three tabs that snap would all have to be in their places at once.
 */
const FROM_END = 9;
const BUMP = { size: 0.25, at: 1.2, half: 0.3 };
/** Room for a first layer that is pressed wide, and to find the way in. */
const LEAD_IN = 0.3;
/**
 * What each piece leaves free at a seam with tabs. They go down along each other there, and
 * sides that touch jam over the whole length of a plate. The tabs hold the distance.
 */
const SEAM = 0.1;

/** The sockets of all cells, standing on `floor`. */
export function sockets(
  s: Shapes,
  xs: readonly Unit[],
  ys: readonly Unit[],
  floor: number,
  skip?: (c: number, r: number) => boolean,
): Manifold[] {
  const made = new Map<string, Manifold>();
  return xs.flatMap((x, c) =>
    ys.flatMap((y, r) => {
      if (skip?.(c, r)) return [];
      const key = `${x.size} ${y.size}`;
      const one =
        made.get(key) ??
        s.loft(centred(x.size, y.size), PLATE_RADIUS, [
          { z: -OVER, inset: insetAt(SOCKET, 0) },
          ...SOCKET,
          { z: SOCKET_HEIGHT + 1, inset: 0 },
        ]);
      made.set(key, one);
      return [one.translate([x.from + x.size / 2, y.from + y.size / 2, floor])];
    }),
  );
}

export interface PlateLayout {
  xs: Unit[];
  ys: Unit[];
  /** The whole plate, border and edge included. */
  outline: Box2;
  /** The narrowest edge outside the grid. */
  narrowest: number;
}

/** How wide the plate is outside its grid on each side. */
export function plateBorders({
  xs,
  ys,
  outline,
}: Omit<PlateLayout, "narrowest">): Record<Side, number> {
  const end = (units: readonly Unit[]) => (units.at(-1)?.from ?? 0) + (units.at(-1)?.size ?? 0);
  return {
    front: (ys[0]?.from ?? 0) - outline.y0,
    back: outline.y1 - end(ys),
    left: (xs[0]?.from ?? 0) - outline.x0,
    right: outline.x1 - end(xs),
  };
}

const perSide = <T>(of: (side: Side) => T): Record<Side, T> => ({
  front: of("front"),
  back: of("back"),
  left: of("left"),
  right: of("right"),
});
const CAPITAL = { front: "Front", back: "Back", left: "Left", right: "Right" } as const;

/** The width outside the grid on each side: what is asked for, and what the drawer's joint needs. */
const edges = (d: Design) =>
  perSide((side) =>
    Math.max(
      d.edgeEach ? d[`edge${CAPITAL[side]}`] : d.edge,
      d[`cove${CAPITAL[side]}`] ? d.coveRadius - UNDER_BAR : 0,
    ),
  );

/** One axis: its units and where the plate ends. `before` and `after` have to stay free. */
function fitAxis(
  d: Design,
  count: number,
  drawer: number,
  align: Design["borderX"],
  before: number,
  after: number,
): { units: Unit[]; from: number; to: number } {
  const middle = (n: number) => ({ units: unitsAlong(n, d.pitch, false), half: (n * d.pitch) / 2 });
  if (!d.fitDrawer) {
    const { units, half } = middle(count);
    return { units, from: -half - before, to: half + after };
  }
  const step = d.drawerHalf ? 0.5 : 1;
  const room = drawer - 2 * d.drawerGap - before - after;
  const most = Math.max(step, Math.floor(room / d.pitch / step + 1e-9) * step);
  const { units, half } = middle(most);
  const spare = Math.max(0, room - most * d.pitch);
  const first = before + { start: 0, center: spare / 2, end: spare }[align];
  return { units, from: -half - first, to: half + before + spare + after - first };
}

export function plateLayout(d: Design): PlateLayout {
  const edge = edges(d);
  const x = fitAxis(d, d.width, d.drawerWidth, d.borderX, edge.left, edge.right);
  const y = fitAxis(d, d.depth, d.drawerDepth, d.borderY, edge.front, edge.back);
  const outline = { x0: x.from, x1: x.to, y0: y.from, y1: y.to };
  const layout = { xs: x.units, ys: y.units, outline };
  return { ...layout, narrowest: Math.max(0, Math.min(...Object.values(plateBorders(layout)))) };
}

/**
 * How round the corners can be: they leave some edge between them and the
 * socket, and no more than the whole of a small plate is round.
 */
export function cornerOf(d: Design, { narrowest, outline }: PlateLayout): number {
  const left = Math.min(narrowest, MIN_CORNER);
  const most = ((narrowest + PLATE_RADIUS) * Math.SQRT2 - PLATE_RADIUS - left) / (Math.SQRT2 - 1);
  const half = Math.min(outline.x1 - outline.x0, outline.y1 - outline.y0) / 2;
  return Math.min(d.edgeCorner, most, half - 0.1);
}

/** The floor below the sockets. */
export function plateFloor(d: Design): number {
  if (d.plateStyle === "frame") return 0;
  const wanted = d.plateStyle === "weighted" ? Math.max(WEIGHT_FLOOR, d.plateFloor) : d.plateFloor;
  const magnets = d.plateMagnets ? d.magnetDepth : 0;
  // The screw's head goes in below a magnet in the same place.
  const below = {
    none: 0,
    plain: 0,
    countersunk: d.mountDiameter / 2 + 0.6,
    counterbore: d.mountDiameter + 0.8,
  }[d.mountHoles];
  return Math.max(wanted, magnets + Math.max(d.plateMagnets ? MAGNET_FLOOR : 0, below));
}

/**
 * The units of one axis in groups that fit on the bed, as equal as they can be.
 * All but the last stick out by `tab` more.
 */
export function chunks(
  units: readonly Unit[],
  from: number,
  to: number,
  bed: number,
  tab = 0,
): [number, number][] {
  const edge = (i: number) => (i === 0 ? from : i === units.length ? to : (units[i]?.from ?? to));
  for (let count = 1; count < units.length; count++) {
    const cuts = Array.from({ length: count + 1 }, (_, i) =>
      Math.round((i * units.length) / count),
    );
    const fits = cuts
      .slice(1)
      .every((c, i) => edge(c) - edge(cuts[i] ?? 0) + (c < units.length ? tab : 0) <= bed + 1e-6);
    if (fits) return cuts.slice(1).map((c, i) => [cuts[i] ?? 0, c]);
  }
  return units.map((_, i) => [i, i + 1]);
}

/** Where a plate is cut: the units its pieces go from and to, and the borders that are strips. */
export interface Splits {
  cols: [number, number][];
  rows: [number, number][];
  strips: Record<Side, boolean>;
  /** Not every piece fits on the bed. */
  large: boolean;
}

export function plateSplits(d: Design, { xs, ys, outline }: PlateLayout): Splits {
  const none = perSide<boolean>(() => false);
  if (!d.split)
    return { cols: [[0, xs.length]], rows: [[0, ys.length]], strips: none, large: false };
  const tab = clicksIn(d) ? TAB.reach : 0;
  const end = (units: readonly Unit[]) => (units.at(-1)?.from ?? 0) + (units.at(-1)?.size ?? 0);
  const border = {
    left: (xs[0]?.from ?? 0) - outline.x0,
    right: outline.x1 - end(xs),
    front: (ys[0]?.from ?? 0) - outline.y0,
    back: outline.y1 - end(ys),
  };
  // Above a rounded joint a strip has nothing below that could hold a key.
  const strips = perSide(
    (side) =>
      d.borderStrips &&
      border[side] >= MIN_STRIP + (d[`cove${CAPITAL[side]}`] ? d.coveRadius : 0) - 1e-6,
  );
  let large = false;
  const along = (
    units: readonly Unit[],
    axis: "x" | "y",
    from: number,
    to: number,
    bed: number,
  ): [number, number][] => {
    const own = [
      ...new Set(
        d.splitAt
          .filter((name) => name.startsWith(axis))
          .map((name) => Number(name.slice(1)))
          .filter((i) => Number.isInteger(i) && i > 0 && i < units.length),
      ),
    ].sort((a, b) => a - b);
    const groups =
      own.length === 0
        ? chunks(units, from, to, bed, tab)
        : [...own, units.length].map((c, i): [number, number] => [own[i - 1] ?? 0, c]);
    const edge = (i: number) => (i === 0 ? from : i === units.length ? to : (units[i]?.from ?? to));
    large ||= groups.some(
      ([a, b]) => edge(b) - edge(a) + (b < units.length ? tab : 0) > bed + 1e-6,
    );
    return groups;
  };
  const cols = along(
    xs,
    "x",
    strips.left ? (xs[0]?.from ?? 0) : outline.x0,
    strips.right ? end(xs) : outline.x1,
    d.bedWidth,
  );
  const rows = along(
    ys,
    "y",
    strips.front ? (ys[0]?.from ?? 0) : outline.y0,
    strips.back ? end(ys) : outline.y1,
    d.bedDepth,
  );
  return { cols, rows, strips, large };
}

/** The pieces click into each other. In a tower the tabs would hang in the air. */
const clicksIn = (d: Design) => d.split && d.joints && d.joining === "click" && !isStacked(d);

/** The cells, as `column.row`, that a cut corner of the drawer leaves no room for. */
export function closedCells(d: Design, { xs, ys, outline }: PlateLayout): Set<string> {
  const cuts = cornerCuts(d, outline);
  return new Set(
    cuts.length === 0
      ? []
      : xs.flatMap((x, c) =>
          ys.flatMap((y, r) => (hitsCorner(cuts, unitBox(x, y)) ? [`${c}.${r}`] : [])),
        ),
  );
}

/** A bow tie across a seam at x = 0, along x. */
function bowTie(k: { half: number; neck: number; end: number }, grow: number): Vec2[] {
  const h = k.half + grow;
  const n = k.neck / 2 + grow;
  const e = k.end / 2 + grow;
  return [
    [-h, -e],
    [0, -n],
    [h, -e],
    [h, e],
    [0, n],
    [-h, e],
  ];
}

/**
 * An outline of a tab that reaches from a seam at x = 0 into the next piece:
 * wider all around by `grow`, and by `bump` only where the bar can give way.
 */
type Outline = (grow: number, bump: number) => Vec2[];
const TAB_HEAD: Outline = (grow, bump) => {
  const [x0, x1] = [TAB.from - grow, TAB.reach + grow];
  const y = TAB.end / 2 + grow + bump;
  const k = TAB.corner;
  return [
    [x0 + k, -y],
    [x1 - k, -y],
    [x1, k - y],
    [x1, y - k],
    [x1 - k, y],
    [x0 + k, y],
    [x0, y - k],
    [x0, k - y],
  ];
};
const TAB_NECK: Outline = (grow) => {
  const y = TAB.neck / 2 + grow;
  return [
    [-0.5, -y],
    [TAB.from + 1, -y],
    [TAB.from + 1, y],
    [-0.5, y],
  ];
};
/**
 * Its end has the bump: the bar's other side is all that can give way there. As the
 * pocket is longer too, its sides go on at the same slope there.
 */
const SHORT: Outline = (grow, bump) => {
  const { reach, neck, end } = SHORT_TAB;
  const n = neck / 2 + grow;
  const e = end / 2 + grow * (1 + (end - neck) / 2 / reach);
  const x = reach + grow + bump;
  return [
    [-0.5, -n],
    [0, -n],
    [x, -e],
    [x, e],
    [0, n],
    [-0.5, n],
  ];
};
type TabKind = "long" | "short" | "guide";
const OUTLINES: Record<TabKind, Outline[]> = {
  long: [TAB_NECK, TAB_HEAD],
  short: [SHORT],
  guide: [SHORT],
};

/** A tab, or with `play` around it the pocket that takes one up from below. */
function clicking(s: Shapes, kind: TabKind, play?: number): Manifold {
  const { at, half } = BUMP;
  const size = kind === "guide" ? 0 : BUMP.size;
  const g = play === undefined ? 0 : play + TAB_PLAY[kind];
  const top = KEY.height;
  const rings: [z: number, grow: number, bump: number][] = [
    ...(play === undefined
      ? [[0, 0, 0] as [number, number, number]]
      : ([
          [-OVER, g + LEAD_IN, 0],
          [0, g + LEAD_IN, 0],
          [LEAD_IN, g, 0],
        ] as [number, number, number][])),
    [at - half, g, 0],
    [at, g, size],
    [at + half, g, 0],
    ...(play === undefined
      ? ([
          [top - LEAD_IN, 0, 0],
          [top, -LEAD_IN, 0],
        ] as [number, number, number][])
      : [[top + KEY.roof, g, 0] as [number, number, number]]),
  ];
  return s.union(
    OUTLINES[kind].map((outline) =>
      s.stack(rings.map(([z, grow, bump]) => ({ z, outline: outline(grow, bump) }))),
    ),
  );
}

export function buildBaseplate(s: Shapes, d: Design, { halved = [] }: Extras = {}): Part[] {
  const layout = plateLayout(d);
  const { xs, ys, outline } = layout;
  const parts = Number(d.plateGrid);
  const missing = new Set(d.plateCells);
  const closed = closedCells(d, layout);
  const stacked = isStacked(d);
  const floor = plateFloor(d);
  const top = floor + SOCKET_HEIGHT;

  const cells = xs.map((x, c) =>
    ys.map((y, r) => standingOn(`cell:${c}.${r}`, unitBox(x, y), 0, top)),
  );

  // Whatever lies outside the cells belongs to the edge of its side.
  const border = plateBorders(layout);
  const grid = {
    x0: outline.x0 + border.left,
    x1: outline.x1 - border.right,
    y0: outline.y0 + border.front,
    y1: outline.y1 - border.back,
  };
  const sides = {
    front: { ...outline, y1: grid.y0 },
    back: { ...outline, y0: grid.y1 },
    left: { ...outline, x1: grid.x0 },
    right: { ...outline, x0: grid.x1 },
  };
  cells.push(
    Object.entries(sides).map(([side, box]) =>
      standingOn(`edge:${side}`, box, 0, top + d.edgeHeight + 1),
    ),
  );

  // The outline: the whole rectangle without the cells left out.
  const cellBox = (c: number, r: number): Box2 | undefined => {
    const x = xs[c];
    const y = ys[r];
    if (!x || !y) return undefined;
    // A cell at the edge takes its part of the border with it.
    const own = unitBox(x, y);
    return {
      x0: c === 0 ? outline.x0 - 1 : own.x0,
      x1: c === xs.length - 1 ? outline.x1 + 1 : own.x1,
      y0: r === 0 ? outline.y0 - 1 : own.y0,
      y1: r === ys.length - 1 ? outline.y1 + 1 : own.y1,
    };
  };
  const gone = xs.flatMap((_, c) =>
    ys.flatMap((_, r) => {
      const box = missing.has(`${c}.${r}`) ? cellBox(c, r) : undefined;
      return box ? [s.rect(box)] : [];
    }),
  );
  // Rounds the outer corners and leaves the inner ones.
  const corner = cornerOf(d, layout);
  const rounded = (flat: CrossSection, by: number) =>
    by > 0
      ? flat.offset(-by, "Miter", 2).offset(by, "Round", 2, Math.max(48, Math.ceil(by) * 4))
      : flat;
  const corners = cornerCuts(d, outline);
  const inDrawer =
    corners.length > 0 ? s.rect(outline).subtract(s.section(corners)) : s.rect(outline);
  const whole = rounded(inDrawer, corner);
  // Beside a cell left out there is no edge, only the socket: no corner there is rounder than it.
  const shape =
    gone.length > 0
      ? rounded(
          inDrawer.subtract(s.k.CrossSection.union(gone)),
          Math.min(corner, PLATE_RADIUS),
        ).intersect(whole)
      : whole;
  if (shape.isEmpty()) return [];

  const cuts: Manifold[] = [];
  const present = xs.flatMap((x, c) =>
    ys.flatMap((y, r) =>
      missing.has(`${c}.${r}`) || closed.has(`${c}.${r}`) ? [] : [{ x, y, c, r }],
    ),
  );
  const inHalves = new Set(halved);
  for (const { x, y, c, r } of present) {
    const n = inHalves.has(`${c}.${r}`) ? Math.max(2, parts) : parts;
    cuts.push(...sockets(s, subdivide([x], d.pitch, n), subdivide([y], d.pitch, n), floor));
  }

  // The corners of every cell: magnets, and what is left of a skeleton's floor.
  const near = (u: Unit) => holesAlong(u, d.pitch);
  const holes = present.flatMap(({ x, y }) =>
    near(x).flatMap((cx) => near(y).map((cy): Vec2 => [cx, cy])),
  );
  if (d.plateStyle !== "frame") {
    if (d.plateMagnets) {
      const hole = s.cylinder(0, 0, floor - d.magnetDepth, floor + OVER, d.magnetDiameter / 2);
      cuts.push(...holes.map(([x, y]) => hole.translate([x, y, 0])));
    }
    if (d.plateStyle === "skeleton") {
      const pad = Math.max(d.magnetDiameter / 2 + 2, d.mountDiameter + 1.5);
      const disc = s.k.CrossSection.circle(pad, 48);
      for (const { x, y } of present) {
        const hole = s.rect(inset(unitBox(x, y), 4.5));
        const pads = near(x).flatMap((cx) =>
          near(y).flatMap((cy) => {
            // The pad reaches into its corner.
            const sx = Math.sign(cx - (x.from + x.size / 2)) || 1;
            const sy = Math.sign(cy - (y.from + y.size / 2)) || 1;
            const at = disc.translate([cx, cy]);
            return [
              s.k.CrossSection.hull([
                at,
                disc.translate([cx + sx * pad, cy]),
                disc.translate([cx, cy + sy * pad]),
              ]),
            ];
          }),
        );
        const open = hole
          .subtract(s.k.CrossSection.union(pads))
          .offset(-1.5, "Round", 2, 32)
          .offset(1.5, "Round", 2, 32);
        if (!open.isEmpty()) cuts.push(open.extrude(floor + 1).translate([0, 0, -0.5]));
      }
    }
    if (d.plateStyle === "weighted") {
      const half = WEIGHT_POCKET.size / 2;
      for (const { x, y } of present) {
        if (Math.min(x.size, y.size) < WEIGHT_POCKET.size + 6) continue;
        const [cx, cy] = [x.from + x.size / 2, y.from + y.size / 2];
        cuts.push(
          s.box(
            { x0: cx - half, x1: cx + half, y0: cy - half, y1: cy + half },
            -OVER,
            WEIGHT_POCKET.depth,
          ),
        );
      }
    }
  }

  const slab = s.cut(shape.extrude(top), cuts);
  let rim: CrossSection | undefined;
  if (d.edgeHeight > 0 && !stacked) {
    // As round at the corners as the bins inside it, so that it goes around round corners too.
    const cells = s.k.CrossSection.union(present.map(({ x, y }) => s.rect(unitBox(x, y))))
      .offset(-PLATE_RADIUS, "Miter", 2)
      .offset(PLATE_RADIUS, "Round", 2, 48);
    rim = shape
      .subtract(cells)
      .offset(-MIN_RIM / 2 + 0.01, "Miter", 2)
      .offset(MIN_RIM / 2 - 0.01, "Miter", 2);
  }
  const high = top + (rim && !rim.isEmpty() ? d.edgeHeight : 0);
  const square =
    rim && high > top ? slab.add(rim.extrude(high - top + 0.5).translate([0, 0, top - 0.5])) : slab;
  const raised = s.cut(square, coveOf(s, d, whole, high));
  const click = clicksIn(d);
  const { cols, rows, strips } = plateSplits(d, layout);
  /** Where a unit begins, or the last one ends. */
  const start = (units: readonly Unit[], i: number) =>
    units[i]?.from ?? (units.at(-1)?.from ?? 0) + (units.at(-1)?.size ?? 0);
  /** The seams along one axis, by the unit after them, strips included. */
  const seams = (
    groups: readonly [number, number][],
    units: readonly Unit[],
    before: boolean,
    after: boolean,
  ) =>
    [
      ...(before ? [0] : []),
      ...groups.slice(1).map(([i]) => i),
      ...(after ? [units.length] : []),
    ].map((i): [number, number] => [i, start(units, i)]);

  // Pockets under the seams: where a seam crosses a bar there is room for a long key.
  const pockets: Manifold[] = [];
  const loose = (k: typeof KEY | typeof SHORT_KEY) => s.section([bowTie(k, 0)]).extrude(KEY.height);
  /** The keys where they belong, in the pockets. */
  const homes: Record<"long" | "short", Manifold[]> = { long: [], short: [] };
  /** Where a long one lies: where two seams cross there are two pockets, but room for one key. */
  const filled = new Set<string>();
  const longOnes: [number, number][] = [];
  /** How far from the middle of a long one a short one across its end may lie. */
  const APART = KEY.half + SHORT_KEY.end / 2 + 2 * d.jointClearance + 0.8;
  /** The tabs, by where they start: inside the piece they belong to. */
  const tabs: { x: number; y: number; solid: Manifold }[] = [];
  if (d.split && d.joints) {
    const here = (c: number, r: number) =>
      c >= 0 &&
      r >= 0 &&
      c < xs.length &&
      r < ys.length &&
      !missing.has(`${c}.${r}`) &&
      !closed.has(`${c}.${r}`);
    /** Both sides of a seam are there; beside the grid that is its border. */
    const both = (i: number, count: number, cell: (i: number) => boolean) =>
      (i === 0 || cell(i - 1)) && (i === count || cell(i));
    /** Where there is plate all the way down to its lower edge. */
    const down = s
      .rect({
        x0: outline.x0 + (d.coveLeft ? d.coveRadius : 0),
        x1: outline.x1 - (d.coveRight ? d.coveRadius : 0),
        y0: outline.y0 + (d.coveFront ? d.coveRadius : 0),
        y1: outline.y1 - (d.coveBack ? d.coveRadius : 0),
      })
      .intersect(shape);
    /** Whether a short tab across a seam has plate all around it. */
    const holds = (seam: number, along: number, turn: boolean) => {
      const [x, y] = turn ? [along, seam] : [seam, along];
      const [w, h] = turn ? [3.2, 2.5] : [2.5, 3.2];
      const around = s.rect({ x0: x - w, x1: x + w, y0: y - h, y1: y + h });
      return around.subtract(down).area() < 1e-6;
    };
    const pocket = (kind: TabKind) =>
      click
        ? clicking(s, kind, d.jointClearance).trimByPlane([1, 0, 0], 0)
        : s
            .section([bowTie(kind === "long" ? KEY : SHORT_KEY, d.jointClearance)])
            .extrude(KEY.height + KEY.roof + OVER)
            .translate([0, 0, -OVER]);
    const place = (
      units: readonly Unit[],
      seams: [number, number][],
      /** Between which of the units the pieces on one side of the seam lie. */
      pieces: readonly [number, number][],
      turn: boolean,
      at: (seam: number, i: number) => boolean,
    ) => {
      for (const [seam, where] of seams) {
        /** Returns whether it holds the pieces together across this seam. */
        const put = (kind: TabKind, along: number): boolean => {
          const there = (solid: Manifold) =>
            turn
              ? solid.rotate([0, 0, 90]).translate([along, where, 0])
              : solid.translate([where, along, 0]);
          pockets.push(there(pocket(kind)));
          if (!click) {
            const spot = [along, where].map((v) => v.toFixed(2));
            const at = (turn ? spot : spot.toReversed()).join();
            if (kind === "guide" || filled.has(at)) return false;
            filled.add(at);
            if (kind === "long") longOnes.push(turn ? [along, where] : [where, along]);
            homes[kind].push(there(loose(kind === "long" ? KEY : SHORT_KEY)));
            return true;
          }
          const [x, y] = turn ? [along, where - 0.1] : [where - 0.1, along];
          tabs.push({ x, y, solid: there(clicking(s, kind)) });
          return true;
        };
        const held = new Set<number>();
        for (let i = 1; i < units.length; i++) {
          if (!at(seam, i - 1) || !at(seam, i)) continue;
          if (put("long", units[i]?.from ?? 0)) held.add(i);
        }
        if (click) {
          // One tab alone lets the pieces twist around it, so there is a guide near both ends.
          const inner = Math.min(FROM_END, d.pitch / parts / 2);
          units.forEach((u, i) => {
            if (!at(seam, i)) return;
            const [first, last] = [i === 0 || !at(seam, i - 1), !at(seam, i + 1)];
            const [low, middle, high] = [
              u.from + inner,
              u.from + u.size / 2,
              u.from + u.size - inner,
            ];
            // A cell without neighbours has no bar with a long tab: this one holds it.
            const snap =
              first && last ? [middle, low, high].find((n) => holds(where, n, turn)) : undefined;
            if (snap !== undefined) put("short", snap);
            // Too close together, one in the middle does for both.
            const places =
              u.size < 2 * inner + 6
                ? first || last
                  ? [[middle]]
                  : []
                : [...(first ? [[low, middle]] : []), ...(last ? [[high, middle]] : [])];
            const found = places.flatMap((all) => all.find((n) => holds(where, n, turn)) ?? []);
            for (const along of new Set(found)) if (along !== snap) put("guide", along);
          });
          continue;
        }
        // Cells beside each other that no long one holds across the seam get a short one each.
        for (const [first, end] of pieces)
          for (let from = first; from < end; from++) {
            if (!at(seam, from)) continue;
            let to = from + 1;
            while (to < end && at(seam, to)) to++;
            if (![...held].some((i) => i >= from && i <= to))
              for (const u of units.slice(from, to)) {
                const along = u.from + u.size / 2;
                const [x, y] = turn ? [along, where] : [where, along];
                // In half a cell of a small grid it would run into the key at the crossing.
                if (!longOnes.some((one) => Math.hypot(one[0] - x, one[1] - y) < APART))
                  put("short", along);
              }
            from = to;
          }
      }
    };
    place(ys, seams(cols, xs, strips.left, strips.right), rows, false, (c, r) =>
      both(c, xs.length, (i) => here(i, r)),
    );
    place(xs, seams(rows, ys, strips.front, strips.back), cols, true, (r, c) =>
      both(r, ys.length, (i) => here(c, i)),
    );
  }
  const plate = s.cut(raised, pockets);

  // A piece at the edge takes the border there with it, unless that is a strip.
  const left = strips.left ? start(xs, 0) : outline.x0 - 1;
  const right = strips.right ? start(xs, xs.length) : outline.x1 + 1;
  const front = strips.front ? start(ys, 0) : outline.y0 - 1;
  const back = strips.back ? start(ys, ys.length) : outline.y1 + 1;
  const across = cols.map(([c0, c1]) => ({
    x0: c0 === 0 ? left : start(xs, c0),
    x1: c1 === xs.length ? right : start(xs, c1),
  }));
  const deep = rows.map(([r0, r1]) => ({
    y0: r0 === 0 ? front : start(ys, r0),
    y1: r1 === ys.length ? back : start(ys, r1),
  }));
  const boxes: { name: string; box: Box2 }[] = deep.flatMap((y, j) =>
    across.map((x, i) => ({ name: `baseplate-${j + 1}-${i + 1}`, box: { ...x, ...y } })),
  );
  /** The strips at the sides go around the corners, those at the front and back lie between them. */
  const strip = (side: Side, i: number, box: Box2) =>
    strips[side] ? [{ name: `border-${side}-${i + 1}`, box }] : [];
  deep.forEach((y, j) => {
    const own = {
      y0: j === 0 ? outline.y0 - 1 : y.y0,
      y1: j === deep.length - 1 ? outline.y1 + 1 : y.y1,
    };
    boxes.push(
      ...strip("left", j, { x0: outline.x0 - 1, x1: left, ...own }),
      ...strip("right", j, { x0: right, x1: outline.x1 + 1, ...own }),
    );
  });
  across.forEach((x, i) => {
    boxes.push(
      ...strip("front", i, { ...x, y0: outline.y0 - 1, y1: front }),
      ...strip("back", i, { ...x, y0: back, y1: outline.y1 + 1 }),
    );
  });
  const one = boxes.length === 1;
  /** Room for one piece between the others, with more of it for the first layer. */
  const apart = (box: Box2) =>
    s
      .box(inset(box, SEAM), LEAD_IN, high + 1)
      .add(s.box(inset(box, SEAM + LEAD_IN), -1, LEAD_IN + OVER));
  const pieces = boxes.flatMap(({ name, box }): Part[] => {
    let solid = one ? plate : plate.intersect(click ? apart(box) : s.box(box, -1, high + 1));
    if (solid.isEmpty()) return [];
    const mounts = mountHoles(
      s,
      d,
      floor,
      holes.filter(([x, y]) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1),
    );
    const own = tabs.filter(({ x, y }) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1);
    solid = s.union([s.cut(solid, mounts), ...own.map((tab) => tab.solid)]);
    const regions = cells.flat();
    return one
      ? [{ name: "baseplate", solid, regions }]
      : [{ name, solid, regions, home: solid, homeRegions: regions }];
  });
  const key = (kind: "long" | "short", name: string, count: number): Part[] =>
    Array.from({ length: count }, (_, i) => {
      const home = homes[kind][i];
      return {
        name: `${name}-${i + 1}`,
        solid: loose(kind === "long" ? KEY : SHORT_KEY),
        ...(home && { home }),
      };
    });
  if (click) return pieces;
  const sets = stacked ? d.stackSets : 1;
  return [
    ...(stacked
      ? towers(
          s,
          d,
          pieces.map((p) => p.solid),
          top,
          // To look at, one set lies side by side as in the drawer.
        ).map((tower, i) =>
          i === 0
            ? {
                ...tower,
                home: s.union(pieces.map((p) => p.solid)).trimByPlane([0, 0, -1], RIDGE - top),
                homeRegions: cells.flat(),
              }
            : tower,
        )
      : pieces),
    ...key("long", "key", homes.long.length * sets),
    ...key("short", "short-key", homes.short.length * sets),
  ];
}

/**
 * What a rounded joint between the drawer's floor and its sides takes away from
 * the plate, from its lower edge up to `high`. Where cells are left out there is
 * no side of the drawer, so only the plate's outline counts.
 */
function coveOf(s: Shapes, d: Design, plate: CrossSection, high: number): Manifold[] {
  const radius = d.coveRadius;
  const cuts: Manifold[] = [];
  if (!(d.coveFront || d.coveBack || d.coveLeft || d.coveRight)) return cuts;
  const outside = plate.offset(1, "Miter", 2);
  // On a side without a joint, the outline goes on far enough that none reaches the plate.
  const far = radius + 10;
  const shift = (before: boolean, after: boolean) => [
    0,
    ...(before ? [] : [-far]),
    ...(after ? [] : [far]),
  ];
  const outline = s.k.CrossSection.hull(
    shift(d.coveLeft, d.coveRight).flatMap((x) =>
      shift(d.coveFront, d.coveBack).map((y) => plate.translate([x, y])),
    ),
  );
  for (let i = 0; i * LAYER < Math.min(radius, high) - 0.01; i++) {
    const z = i * LAYER;
    // As far in as the joint reaches at the layer's lower side, so that it never touches.
    const reach = radius - Math.sqrt(radius ** 2 - (radius - z) ** 2);
    if (reach < 0.01) break;
    const cut = outside.subtract(outline.offset(-reach, "Round", 2, 48));
    // Each step reaches down through the ones below it, which cut away more.
    cuts.push(cut.extrude(Math.min(LAYER, radius - z) + OVER).translate([0, 0, z - OVER]));
  }
  return cuts;
}

/** Screw holes at the four outermost corners of a piece. */
function mountHoles(s: Shapes, d: Design, floor: number, corners: readonly Vec2[]): Manifold[] {
  if (d.mountHoles === "none" || d.plateStyle === "frame" || corners.length === 0) return [];
  const corner = (sx: number, sy: number) =>
    corners.reduce((best, p) => (p[0] * sx + p[1] * sy > best[0] * sx + best[1] * sy ? p : best));
  const places = new Map(
    [-1, 1].flatMap((sx) => [-1, 1].map((sy) => corner(sx, sy))).map((p) => [p.join(), p]),
  );
  const r = d.mountDiameter / 2;
  // A magnet in the same place lies above the screw's head.
  const head = floor - (d.plateMagnets ? d.magnetDepth : 0);
  const cuts = [
    s.cylinder(0, 0, -OVER, floor + OVER, r),
    // The first layer is pressed wide, which would make the hole too narrow there.
    s.cylinder(0, 0, -OVER, LEAD_IN, r + LEAD_IN + OVER, r),
  ];
  if (d.mountHoles === "countersunk")
    cuts.push(s.cylinder(0, 0, head - r, head + OVER, r, 2 * r + OVER));
  if (d.mountHoles === "counterbore")
    cuts.push(s.cylinder(0, 0, Math.max(0.6, head - 2 * r), head + OVER, 1.9 * r));
  const one = s.union(cuts);
  return [...places.values()].map(([x, y]) => one.translate([x, y, 0]));
}

/** The units of a drawer that are free for the grid. */
export const drawerUnits = (d: Design): { cols: number; rows: number } => {
  const { xs, ys } = plateLayout(d);
  const sum = (units: readonly Unit[]) => units.reduce((n, u) => n + u.size, 0) / d.pitch;
  return { cols: sum(xs), rows: sum(ys) };
};
