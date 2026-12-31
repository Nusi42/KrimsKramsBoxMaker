// Walls that stand on a baseplate by themselves, the caps that hold them
// together at the top, and the floors between them. Where walls meet in a cell
// they share its foot, so every piece can be put in and taken out by itself.
import { byThemselves, hasFloors, onRim, type Design } from "./fields.ts";
import { counted, distinctNames } from "./parts.ts";
import { openings, optionsOf } from "./patterns.ts";
import { besideClamp, floorRib, cornerClamp, rimPlan, rimWall, type RimShape } from "./rim.ts";
import {
  centred,
  inset,
  insetAt,
  OVER,
  type Box2,
  type CrossSection,
  type Manifold,
  type Shapes,
  type Vec2,
} from "./shapes.ts";
import { BIN_RADIUS, FOOT, FOOT_HEIGHT, GAP } from "./spec.ts";
import {
  armOf,
  ARMS,
  beside,
  kindsOf,
  slotRibs,
  spareSteps,
  stepOf,
  stepsIn,
  wallFrom,
  wallPlan,
  wallTop,
  type Joint,
  type WallPlan,
} from "./walls.ts";

/** Two pieces that share a cell leave twice this between them. */
export const SPLIT = 0.1;
/** A cap reaches this far down, and is this thick above the walls. */
const CAP = 8;
const CAP_ROOF = 1.2;

/** How far walls reach up, with what holds them together. */
export const capTop = (d: Design): number => wallTop(d) + (byThemselves(d) ? CAP_ROOF : 0);

/** Right, back, left, front: a quarter turn adds one. */
export type Way = 0 | 1 | 2 | 3;
export const turnWay = (w: Way, by: number): Way => ((((w + by) % 4) + 4) % 4) as Way;
/** The same for several, in their order again. */
export const turnWays = (ways: readonly Way[], by: number): Way[] =>
  ways.map((w) => turnWay(w, by)).sort((a, b) => a - b);
export const STEP: Record<Way, Vec2> = { 0: [1, 0], 1: [0, 1], 2: [-1, 0], 3: [0, -1] };

/** Another wall in the same cell; `first` means that one goes through and this one gives way. */
interface Other {
  way: Way;
  first: boolean;
  /** How much of the cell's side it keeps for itself where it goes through. */
  strip: number;
}
/** What a wall has of one cell: the parts towards these sides, less those of the others. */
interface Share {
  ways: Way[];
  others: Other[];
  strip: number;
}
/** A wall along x around 0; `across` is where it stands in its cells. */
export interface FootedShape {
  cells: Share[];
  across: number;
  from: number;
  to: number;
  /** Whether a cap sits on its left and right end. */
  caps: [boolean, boolean];
}

export interface Placed<T> {
  shape: T;
  /** Equal pieces have equal names, however they stand. */
  key: string;
  turn: number;
  x: number;
  y: number;
}
/** Where clamps on the rim reach into a cell. */
export interface Clamps {
  /** The sides a wall stands on. */
  sides: { way: Way; outer: boolean }[];
  /**
   * The corners that two walls meeting there go around, although neither stands
   * on a side of the cell: each between the way it is named after and the next.
   */
  corners: Way[];
}
const NO_CLAMPS: Clamps = { sides: [], corners: [] };
export interface FloorShape {
  /** Column and row of each cell, from 0. */
  cells: [number, number][];
  /** What each cell leaves free. */
  clamps: Clamps[];
  cols: number;
  rows: number;
}
export interface FootedPlan {
  step: number;
  units: number;
  walls: (Placed<FootedShape | RimShape> & { units: number })[];
  caps: { kind: Joint; x: number; y: number; turn: number }[];
  floors: Placed<FloorShape>[];
  /** Cells no wall stands in, where a floor can be. */
  free: { name: string; x: number; y: number; filled: boolean }[];
}

/** So that equal pieces have equal numbers. */
export const round = (n: number) => Math.round(n * 1e4) / 1e4 + 0;

function half(shape: FootedShape): FootedShape {
  return {
    cells: shape.cells
      .map((c) => ({
        ...c,
        ways: turnWays(c.ways, 2),
        others: c.others.map((o) => ({ ...o, way: turnWay(o.way, 2) })),
      }))
      .toReversed(),
    across: round(-shape.across),
    from: round(-shape.to),
    to: round(-shape.from),
    caps: [shape.caps[1], shape.caps[0]],
  };
}
const keyOf = (shape: FootedShape) =>
  JSON.stringify({
    ...shape,
    cells: shape.cells.map((c) => ({
      ...c,
      others: c.others.toSorted((a, b) => a.way - b.way),
    })),
  });

/** The middle of a cell by its column and row. */
export const middleOf =
  ({ step, cols, rows }: WallPlan) =>
  (c: number, r: number): Vec2 => [(c + 0.5 - cols / 2) * step, (r + 0.5 - rows / 2) * step];

/** Whether something holds the ends of walls together at a place. */
export function capsOf({ joints }: WallPlan): (x: number, y: number) => boolean {
  const name = (x: number, y: number) => `${round(x)} ${round(y)}`;
  const all = new Set(joints.map((j) => name(j.x, j.y)));
  return (x, y) => all.has(name(x, y));
}

/** What there is besides the walls: the caps on them, and the cells they leave with their floors. */
export function besideWalls(
  d: Design,
  plan: WallPlan,
  taken: (cell: string) => boolean,
  clamps?: (cell: [number, number]) => Clamps,
): Omit<FootedPlan, "walls"> {
  const { step, units, cols, rows } = plan;
  const middle = middleOf(plan);
  const out = new Set(d.floorsOut);
  const free = Array.from({ length: cols * rows }, (_, i) => {
    const cell: [number, number] = [i % cols, Math.floor(i / cols)];
    const [x, y] = middle(...cell);
    const name = cell.join(".");
    return { cell, name, x, y, filled: hasFloors(d) && !out.has(name) };
  }).filter((f) => !taken(f.name));
  return {
    step,
    units,
    caps: plan.joints.filter((j) => j.kind !== "end"),
    floors: floorsOf(
      free.filter((f) => f.filled).map((f) => f.cell),
      stepsIn(d, d.floorLargest),
      (c, r) => middle(c - 0.5, r - 0.5),
      clamps,
    ),
    free: free.map(({ name, x, y, filled }) => ({ name, x, y, filled })),
  };
}

export function footedPlan(d: Design): FootedPlan {
  if (onRim(d)) return rimPlan(d);
  const plan = wallPlan(d);
  const { step, units, cols, rows } = plan;
  const middle = middleOf(plan);
  const lines = d.wallsAt === "lines";

  interface Claim {
    wall: number;
    way: Way;
    outer: boolean;
    upright: boolean;
    strip: number;
  }
  const claims = new Map<string, Claim[]>();
  const owned = plan.walls.map((w, wall) => {
    const along = Array.from({ length: w.count + (lines ? 0 : 1) }, (_, i) => w.lane + i);
    const last = w.line === (w.upright ? cols : rows);
    const outer = w.line === 0 || last;
    const side = lines && last ? w.line - 1 : w.line;
    return along.map((lane, i): [number, number] => {
      const cell: [number, number] = w.upright ? [side, lane] : [lane, side];
      const name = cell.join(".");
      const list = claims.get(name) ?? [];
      claims.set(name, list);
      const add = (way: Way) => {
        const near = w.upright ? 0 : 1;
        const edge = middle(...cell)[near] - (step / 2) * (last ? -1 : 1);
        const strip = lines ? round(Math.abs(w.at - edge) + d.panel / 2) : 0;
        list.push({ wall, way, outer, upright: w.upright, strip });
      };
      if (lines) add(w.upright ? (last ? 0 : 2) : last ? 1 : 3);
      else {
        if (i > 0) add(w.upright ? 3 : 2);
        if (i < along.length - 1) add(w.upright ? 1 : 0);
      }
      return cell;
    });
  });
  /** Whether a goes through where the two cross. */
  const before = (a: Claim, b: Claim) =>
    lines && (a.outer === b.outer ? a.upright && !b.upright : a.outer);

  const hasCap = capsOf(plan);
  const walls = plan.walls.map((w, wall) => {
    const cells = owned[wall] ?? [];
    const first = middle(...(cells[0] ?? [0, 0]));
    const final = middle(...(cells.at(-1) ?? [0, 0]));
    const at: Vec2 = [(first[0] + final[0]) / 2, (first[1] + final[1]) / 2];
    // An upright wall is described lying along x: turned back by a quarter.
    const by = w.upright ? -1 : 0;
    const [mid, own] = w.upright ? [at[1], at[0]] : at;
    const capped = (n: number) => (w.upright ? hasCap(w.at, n) : hasCap(n, w.at));
    const shape: FootedShape = {
      cells: cells.map((cell) => {
        const all = claims.get(cell.join(".")) ?? [];
        const mine = all.filter((c) => c.wall === wall);
        return {
          ways: turnWays(
            mine.map((c) => c.way),
            by,
          ),
          strip: mine[0]?.strip ?? 0,
          others: all
            .filter((c) => c.wall !== wall)
            .map((c) => ({
              way: turnWay(c.way, by),
              first: mine.some((m) => before(c, m)),
              strip: c.strip,
            })),
        };
      }),
      across: round(w.upright ? own - w.at : w.at - own),
      from: round(w.from - mid),
      to: round(w.to - mid),
      caps: [capped(w.from), capped(w.to)],
    };
    const other = half(shape);
    const [a, b] = [keyOf(shape), keyOf(other)];
    const turned = b < a;
    return {
      shape: turned ? other : shape,
      key: turned ? b : a,
      turn: (w.upright ? 90 : 0) + (turned ? 180 : 0),
      x: at[0],
      y: at[1],
      units: w.count * units,
    };
  });

  return { ...besideWalls(d, plan, (cell) => claims.has(cell)), walls };
}

/** Neighbouring cells as one tile, none larger than `most` cells each way. */
export function floorsOf(
  cells: readonly [number, number][],
  most: number,
  corner: (c: number, r: number) => Vec2,
  /** Where walls stand on the sides of a cell, no floor goes on. */
  clamps: (cell: [number, number]) => Clamps = () => NO_CLAMPS,
): Placed<FloorShape>[] {
  const open = new Map(cells.map((c) => [c.join("."), c]));
  const areas: [number, number][][] = [];
  const area = (from: [number, number], joins: (c: [number, number]) => boolean) => {
    const found: [number, number][] = [];
    const queue = [from];
    open.delete(from.join("."));
    for (let next = queue.pop(); next; next = queue.pop()) {
      found.push(next);
      const shut = clamps(next).sides.map((side) => side.way);
      for (const way of [0, 1, 2, 3] as const) {
        if (shut.includes(way)) continue;
        const [x, y] = STEP[way];
        const near = open.get(`${next[0] + x}.${next[1] + y}`);
        if (!near || !joins(near)) continue;
        open.delete(near.join("."));
        queue.push(near);
      }
    }
    return found;
  };
  for (const cell of cells) if (open.has(cell.join("."))) areas.push(area(cell, () => true));
  return areas
    .flatMap((all) => {
      // Counted from the area's own corner, so that equal areas give equal tiles.
      const c0 = Math.min(...all.map(([c]) => c));
      const r0 = Math.min(...all.map(([, r]) => r));
      const block = ([c, r]: [number, number]) =>
        `${Math.floor((c - c0) / most)}.${Math.floor((r - r0) / most)}`;
      for (const c of all) open.set(c.join("."), c);
      return all.flatMap((c) =>
        open.has(c.join(".")) ? [area(c, (n) => block(n) === block(c))] : [],
      );
    })
    .map((tile) => {
      const c0 = Math.min(...tile.map(([c]) => c));
      const r0 = Math.min(...tile.map(([, r]) => r));
      const cols = Math.max(...tile.map(([c]) => c)) - c0 + 1;
      const rows = Math.max(...tile.map(([, r]) => r)) - r0 + 1;
      let shape: FloorShape = {
        cells: tile.map(([c, r]) => [c - c0, r - r0]),
        clamps: tile.map(clamps),
        cols,
        rows,
      };
      const [x, y] = corner(c0 + cols / 2, r0 + rows / 2);
      const turns = [0, 90, 180, 270].map((turn) => {
        const sorted = shape.cells
          .map((cell, i) => ({ cell, clamps: shape.clamps[i] ?? NO_CLAMPS }))
          .toSorted(({ cell: [a, b] }, { cell: [c, e] }) => b - e || a - c);
        const now = {
          shape: {
            ...shape,
            cells: sorted.map((one) => one.cell),
            clamps: sorted.map((one) => ({
              sides: one.clamps.sides.toSorted((a, b) => a.way - b.way),
              corners: one.clamps.corners,
            })),
          },
          key: "",
          turn,
        };
        now.key = JSON.stringify([now.shape.cells, now.shape.clamps]);
        // A quarter turn clockwise, so that turning back by `turn` puts it in place.
        const high = shape.cols;
        shape = {
          cells: shape.cells.map(([c, r]) => [r, high - 1 - c]),
          clamps: shape.clamps.map(({ sides, corners }) => ({
            sides: sides.map((side) => ({ ...side, way: turnWay(side.way, -1) })),
            corners: turnWays(corners, -1),
          })),
          cols: shape.rows,
          rows: shape.cols,
        };
        return now;
      });
      const best = turns.reduce((a, b) => (b.key < a.key ? b : a));
      return { ...best, x, y };
    });
}

/** The level of the floors: the top of the feet and what lies on them. */
export const floorLevel = (d: Design): number => FOOT_HEIGHT + d.wallFloor;

/** How deep the slot of a cap is; low walls get a lower one, so that it ends above feet and clamps. */
const slotOf = (d: Design) => Math.min(CAP - CAP_ROOF, (wallTop(d) - wallFrom(d)) * 0.6);

/** Where the way u is nearer than the way v. */
export function nearer(s: Shapes, u: Way, v: Way, far: number): CrossSection {
  const n: Vec2 = [STEP[u][0] - STEP[v][0], STEP[u][1] - STEP[v][1]];
  const a = (Math.atan2(n[1], n[0]) * 180) / Math.PI;
  return s.rect({ x0: SPLIT, x1: far, y0: -far, y1: far }).rotate(a);
}

/** The part of a cell a wall has, around the middle of the cell. */
function shareOf(s: Shapes, step: number, share: Share): CrossSection {
  const h = step / 2;
  const whole = s.rect(centred(step, step));
  const strip = (way: Way, width: number) =>
    s.rect({ x0: h - width, x1: h + 1, y0: -h - 1, y1: h + 1 }).rotate(way * 90);
  let part = s.k.CrossSection.union(
    share.ways.map((u) => {
      const sector = share.others.reduce(
        (area, o) => area.intersect(nearer(s, u, o.way, 3 * step)),
        whole,
      );
      return share.strip > 0 ? sector.add(strip(u, share.strip)) : sector;
    }),
  );
  for (const o of share.others)
    if (o.first) part = part.subtract(strip(o.way, o.strip + 2 * SPLIT));
  return part.intersect(whole);
}

/** A wall on its own feet, along x around 0. */
export function footedWall(s: Shapes, d: Design, shape: FootedShape): Manifold {
  const step = stepOf(d);
  const n = shape.cells.length;
  const parts = shape.cells.map((share, i) =>
    shareOf(s, step, share).translate([(i - (n - 1) / 2) * step, 0]),
  );
  const area = s.k.CrossSection.union(parts);
  const outline = centred(n * step - GAP, step - GAP);
  const level = floorLevel(d);
  const top = wallTop(d);
  const t = d.panel / 2;
  const upright: Box2 = {
    x0: shape.from - t,
    x1: shape.to + t,
    y0: shape.across - t,
    y1: shape.across + t,
  };
  const solids = [
    s.slab(outline, BIN_RADIUS, FOOT_HEIGHT - OVER, level),
    s.box(
      {
        ...upright,
        x0: Math.max(upright.x0, outline.x0),
        x1: Math.min(upright.x1, outline.x1),
      },
      level - OVER,
      top,
    ),
    ...shape.cells.map((_, i) => {
      const x = (i - (n - 1) / 2) * step;
      const foot = centred(step - GAP, step - GAP);
      return s.loft({ ...foot, x0: foot.x0 + x, x1: foot.x1 + x }, BIN_RADIUS, FOOT);
    }),
  ];
  let wall = s.union(solids);
  if (shape.cells.some((c) => c.others.length > 0))
    wall = wall.intersect(area.extrude(top + 2).translate([0, 0, -1]));
  return s.cut(wall, topCuts(s, d, shape));
}

/** What a wall leaves free for its caps, and the openings of its pattern. */
export function topCuts(
  s: Shapes,
  d: Design,
  shape: Pick<FootedShape, "across" | "from" | "to" | "caps">,
): Manifold[] {
  const top = wallTop(d);
  const t = d.panel / 2;
  const { reach } = armOf(d);
  const cuts: Manifold[] = [];
  const over = { y0: shape.across - t - 1, y1: shape.across + t + 1 };
  // A wall may go on beyond its ends.
  const ends = { x0: shape.from - 4 * reach, x1: shape.to + 4 * reach };
  const held = reach + d.wallPlay + SPLIT;
  if (shape.caps[0])
    cuts.push(s.box({ ...over, x0: ends.x0, x1: shape.from + held }, top - CAP_ROOF, top + 1));
  if (shape.caps[1])
    cuts.push(s.box({ ...over, x0: shape.to - held, x1: ends.x1 }, top - CAP_ROOF, top + 1));
  const holes = openings(
    d.wallPattern,
    {
      x0: shape.from + held + d.patternBorder,
      x1: shape.to - held - d.patternBorder,
      y0: wallFrom(d) + d.patternBorder,
      y1: top - d.patternBorder,
    },
    optionsOf(d),
  );
  if (holes.length > 0)
    cuts.push(s.against("front", over.y0, s.section(holes).extrude(d.panel + 2)));
  return cuts;
}

/** A wall in the way the design has them stand. */
export const standingWall = (s: Shapes, d: Design, shape: FootedShape | RimShape): Manifold =>
  "ends" in shape ? rimWall(s, d, shape) : footedWall(s, d, shape);

/** A cap around 0, 0, at the height it sits: it holds the tops of walls together. */
export function capSolid(s: Shapes, d: Design, kind: Joint): Manifold {
  const { slot, half: wide, reach } = armOf(d);
  const top = wallTop(d);
  const roof = top - CAP_ROOF;
  const low = roof - slotOf(d);
  const arms = (b: Box2, z0: number, z1: number) =>
    ARMS[kind].map((q) => s.box(b, z0, z1).rotate([0, 0, q * 90]));
  const cap = s.cut(
    s.union(arms({ x0: -wide, x1: reach, y0: -wide, y1: wide }, low, top)),
    arms({ x0: -slot, x1: reach + 1, y0: -slot, y1: slot }, low - 1, roof),
  );
  const ribs = slotRibs(s, d, [slot, reach], [low, roof + OVER], "bottom");
  return s.union([cap, ...ARMS[kind].map((q) => ribs.rotate([0, 0, q * 90]))]);
}

/** A floor around 0, 0, on feet or as a plate that lies on the baseplate. */
export function floorSolid(
  s: Shapes,
  d: Design,
  { cells, clamps, cols, rows }: FloorShape,
): Manifold {
  const step = stepOf(d);
  const boxes = cells.map(([c, r]): Box2 => {
    const [x, y] = [(c - cols / 2) * step, (r - rows / 2) * step];
    return { x0: x, x1: x + step, y0: y, y1: y + step };
  });
  const flat = d.floorStyle === "flat";
  const low = flat ? FOOT_HEIGHT : 0;
  const outline = s.k.CrossSection.union(boxes.map((b) => s.rect(b)))
    .offset(-GAP / 2 - BIN_RADIUS, "Miter")
    .offset(BIN_RADIUS, "Round", 2, 48);
  const plate = outline.extrude(d.wallFloor).translate([0, 0, FOOT_HEIGHT]);
  const whole = flat
    ? plate
    : s.union([
        outline.extrude(OVER).translate([0, 0, FOOT_HEIGHT - OVER]),
        plate,
        ...boxes.map((b) => s.loft(inset(b, GAP / 2), BIN_RADIUS, FOOT)),
      ]);
  const cut = s.cut(
    whole,
    boxes.flatMap((b, i) => {
      const { sides, corners } = clamps[i] ?? NO_CLAMPS;
      return [
        ...sides.map(({ way, outer }) => besideClamp(s, d, way, outer)),
        ...corners.map((way) => cornerClamp(s, d, way)),
      ].map((free) => free.translate([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0]));
    }),
  );
  const ribs = boxes.flatMap((b, i) =>
    (clamps[i] ?? NO_CLAMPS).sides
      .flatMap(({ way, outer }) => floorRib(s, d, way, outer))
      .map((rib) => rib.translate([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, 0])),
  );
  const solid = ribs.length > 0 ? s.union([cut, ...ribs]) : cut;
  if (d.floorPattern === "none") return solid;
  const o = optionsOf(d);
  const holes = boxes.flatMap((b) => {
    const found = openings(d.floorPattern, inset(b, GAP / 2 + insetAt(FOOT, 0) + 1), o);
    return found.length === 0
      ? []
      : [
          s
            .section(found)
            .extrude(floorLevel(d) + 2)
            .translate([0, 0, low - 1]),
        ];
  });
  return s.cut(solid, holes);
}

export interface FootedPieces {
  caps: [Joint, number][];
  walls: {
    shape: FootedShape | RimShape;
    key: string;
    units: number;
    name: string;
    count: number;
  }[];
  floors: { shape: FloorShape; key: string; name: string; count: number }[];
}

/** Every different piece once, with how many of it are needed. */
export function footedPieces(d: Design): FootedPieces {
  const plan = footedPlan(d);
  const keyOf = (p: { key: string }) => p.key;
  /** Pieces of one size can have different feet. */
  const named = distinctNames();
  const walls = counted([...plan.walls, ...spareWalls(d, plan)], keyOf).toSorted(
    (a, b) => a.one.units - b.one.units,
  );
  return {
    caps: kindsOf(d, plan.caps),
    walls: walls.map(({ one, count }) => ({
      shape: one.shape,
      key: one.key,
      units: one.units,
      name: named(`wall-${one.units}-units`),
      count,
    })),
    floors: counted(plan.floors, keyOf).map(({ one, count }) => {
      const { cells, cols, rows } = one.shape;
      const full = cells.length === cols * rows;
      const u = plan.units;
      const size = full ? `${cols * u}x${rows * u}` : `${cells.length}-cells`;
      return { shape: one.shape, key: one.key, name: named(`floor-${size}`), count };
    }),
  };
}

/** Walls to spare stand alone, with whole feet and nothing at their ends. */
function spareWalls(d: Design, { step, units }: FootedPlan): FootedPlan["walls"] {
  const count = spareSteps(d);
  if (onRim(d)) {
    const end = (count * step) / 2;
    // Room at both ends for whatever it meets there.
    const alone: RimShape = {
      cells: count,
      outer: false,
      from: -end,
      to: end,
      ends: [
        [1, 2, 3],
        [0, 1, 3],
      ],
      caps: [true, true],
    };
    const one = { shape: alone, key: JSON.stringify(alone), turn: 0, x: 0, y: 0 };
    return Array.from({ length: d.spareWalls }, () => ({ ...one, units: count * units }));
  }
  const lines = d.wallsAt === "lines";
  const cells = count + (lines ? 0 : 1);
  const long = (count * step) / 2 - (lines ? beside(d, false) : 0);
  const shape: FootedShape = {
    cells: Array.from({ length: cells }, () => ({ ways: [0], others: [], strip: 0 })),
    across: lines ? round(beside(d, false) - step / 2) : 0,
    from: -long,
    to: long,
    caps: [true, true],
  };
  const one = { shape, key: keyOf(shape), turn: 0, x: 0, y: 0, units: count * units };
  return Array.from({ length: d.spareWalls }, () => one);
}
