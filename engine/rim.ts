// Walls clamped onto the raised rims between the cells of a baseplate: they
// stand right on the lines of the grid, and hold the rim from both sides. Caps
// hold their tops together like those of walls with feet.
import { hasFloors, type Design } from "./fields.ts";
import {
  besideWalls,
  capsOf,
  floorLevel,
  nearer,
  round,
  SPLIT,
  STEP,
  topCuts,
  turnWay,
  turnWays,
  type Clamps,
  type FootedPlan,
  type Way,
} from "./footed.ts";
import { centred, insetAt, OVER, type Manifold, type Shapes, type Vec2 } from "./shapes.ts";
import { FOOT_HEIGHT, GAP, PLATE_RADIUS, SOCKET, SOCKET_HEIGHT } from "./spec.ts";
import { onEdge, stepOf, wallPlan, wallTop } from "./walls.ts";

/** The jaws: how thick they are, and from where to where they go straight. */
const JAW = 1.2;
const JAW_FROM = 0.8;
const JAW_TO = 3.2;
/** The jaw outside the plate goes up straight to here. */
const OUTER_TO = SOCKET_HEIGHT + 0.6;

/** A wall along x around 0; one at the edge of the plate has the outside in front of it. */
export interface RimShape {
  cells: number;
  outer: boolean;
  from: number;
  to: number;
  /** The other walls at its left and right end. */
  ends: [Way[], Way[]];
  caps: [boolean, boolean];
}

/**
 * A flat floor lies on the clamps all around: on a ledge this wide beside the wall, so little
 * above the bars that it does not rock on one of them.
 */
const LEDGE = 1.2;
/**
 * What a flat floor leaves free beside a wall: more lets it slide about. The first layer,
 * which is pressed wide, stays further away.
 */
const BESIDE = { gap: 0.05, first: 0.3, up: 0.3 };
/** The rib on a flat floor beside each wall of a cell: it takes up the play that
 * is left. Printed, floors with a press of 0.1 and 0.2 still moved, with 0.3 no more. */
const FLOOR_RIB = { press: 0.3, r: 0.6 };
const LEDGE_TO = FOOT_HEIGHT - 0.05;
const hasLedge = (d: Design) => hasFloors(d) && d.floorStyle === "flat";

const WAYS = [0, 1, 2, 3] as const;

/** Half the width of the rim where it is upright, and of the clamp around it. */
const rim = (d: Design) => insetAt(SOCKET, 1) + d.rimPlay;
const jaw = (d: Design) => rim(d) + JAW;

function half(shape: RimShape): RimShape {
  return {
    ...shape,
    from: round(-shape.to),
    to: round(-shape.from),
    ends: [turnWays(shape.ends[1], 2), turnWays(shape.ends[0], 2)],
    caps: [shape.caps[1], shape.caps[0]],
  };
}

export function rimPlan(d: Design): FootedPlan {
  const plan = wallPlan(d);
  const { step, units, cols, rows, xs, ys } = plan;
  const left = (-cols * step) / 2;
  const front = (-rows * step) / 2;

  // Which ways walls go from each crossing, and which sides of the cells they close.
  const ways = new Map<string, Way[]>();
  const closed = new Set<string>();
  const go = (c: number, r: number, way: Way) => {
    const key = `${c}.${r}`;
    ways.set(key, [...(ways.get(key) ?? []), way]);
  };
  for (const w of plan.stretches) {
    if (!w.stands) continue;
    const [c, r] = w.upright ? [w.line, w.lane] : [w.lane, w.line];
    go(c, r, w.upright ? 1 : 0);
    go(w.upright ? c : c + 1, w.upright ? r + 1 : r, w.upright ? 3 : 2);
    closed.add(`${c}.${r} ${w.upright ? 2 : 3}`);
    closed.add(w.upright ? `${c - 1}.${r} 0` : `${c}.${r - 1} 1`);
  }
  const hasCap = capsOf(plan);

  const walls = plan.walls.map((w) => {
    const last = w.line === (w.upright ? cols : rows);
    const outer = last || w.line === 0;
    // An edge has its outside in front; seen from there, the wall lies along x.
    const quarter: Way = outer ? (w.upright ? (last ? 1 : 3) : last ? 2 : 0) : w.upright ? 1 : 0;
    const flipped = quarter > 1;
    const middle = (w.upright ? front : left) + (w.lane + w.count / 2) * step;
    const end = (lane: number, own: Way): [Way[], boolean] => {
      const [c, r] = w.upright ? [w.line, lane] : [lane, w.line];
      const others = (ways.get(`${c}.${r}`) ?? []).filter((way) => way !== own);
      return [turnWays(others, -quarter), hasCap(xs[c] ?? 0, ys[r] ?? 0)];
    };
    const near = end(w.lane, w.upright ? 1 : 0);
    const far = end(w.lane + w.count, w.upright ? 3 : 2);
    const [a, b] = flipped ? [far, near] : [near, far];
    const [from, to] = [w.from - middle, w.to - middle];
    const shape: RimShape = {
      cells: w.count,
      outer,
      from: round(flipped ? -to : from),
      to: round(flipped ? -from : to),
      ends: [a[0], b[0]],
      caps: [a[1], b[1]],
    };
    const other = half(shape);
    const [key, turnedKey] = [JSON.stringify(shape), JSON.stringify(other)];
    const turned = !outer && turnedKey < key;
    return {
      shape: turned ? other : shape,
      key: turned ? turnedKey : key,
      turn: quarter * 90 + (turned ? 180 : 0),
      x: w.upright ? w.at : middle,
      y: w.upright ? middle : w.at,
      units: w.count * units,
    };
  });

  const clamps = ([c, r]: [number, number]): Clamps => ({
    sides: WAYS.flatMap((way) => {
      if (!closed.has(`${c}.${r} ${way}`)) return [];
      const [x, y] = STEP[way];
      const outer = c + x < 0 || c + x >= cols || r + y < 0 || r + y >= rows;
      return [{ way, outer }];
    }),
    corners: WAYS.filter((way) => {
      // Only the two walls that lead away from the cell meet there.
      const next = turnWay(way, 1);
      const [x, y] = [STEP[way][0] + STEP[next][0], STEP[way][1] + STEP[next][1]];
      const there = ways.get(`${c + (x + 1) / 2}.${r + (y + 1) / 2}`) ?? [];
      return there.length === 2 && there.includes(way) && there.includes(next);
    }),
  });
  return { ...besideWalls(d, plan, () => false, clamps), walls };
}

/** The section of a wall across its line: y is 0 in the middle of the wall, z goes up. */
function profile(d: Design, outer: boolean, top: number): Vec2[] {
  const t = d.panel / 2;
  const ledge = hasLedge(d);
  if (!outer && ledge) {
    const wide = Math.max(jaw(d), t + LEDGE);
    return [
      [-wide, JAW_FROM],
      [wide, JAW_FROM],
      [wide, LEDGE_TO],
      [t, LEDGE_TO],
      [t, top],
      [-t, top],
      [-t, LEDGE_TO],
      [-wide, LEDGE_TO],
    ];
  }
  if (!outer) {
    const wide = Math.max(jaw(d), t);
    const slope = JAW_TO + wide - t;
    return [
      [-wide, JAW_FROM],
      [wide, JAW_FROM],
      [wide, JAW_TO],
      [t, slope],
      [t, top],
      [-t, top],
      [-t, slope],
      [-wide, JAW_TO],
    ];
  }
  const edge = -onEdge(d);
  const inside = Math.max(jaw(d) + edge, ledge ? t + LEDGE : t);
  const outside = edge - clampOutside(d);
  return [
    [outside, JAW_FROM],
    [inside, JAW_FROM],
    ...((ledge
      ? [
          [inside, LEDGE_TO],
          [t, LEDGE_TO],
        ]
      : [
          [inside, JAW_TO],
          [t, JAW_TO + inside - t],
        ]) as Vec2[]),
    [t, top],
    [-t, top],
    [-t, OUTER_TO - t - outside],
    [outside, OUTER_TO],
  ];
}

/** How far the outer walls reach beyond the plate. */
export const clampOutside = (d: Design): number => (d.rimAround ? d.rimPlay + JAW : 0);

/** How far a clamp reaches from the middle of its wall. */
export const clampReach = (d: Design): number =>
  Math.max(jaw(d), onEdge(d) + clampOutside(d), d.panel / 2 + (hasLedge(d) ? LEDGE : 0));

/** Where the wall itself begins above its clamp. */
export const clampTop = (d: Design): number =>
  Math.max(JAW_TO + jaw(d) - d.panel / 2, OUTER_TO + onEdge(d) + clampOutside(d) - d.panel / 2);

/** A section across x, drawn out along x. */
const along = (s: Shapes, section: Vec2[], from: number, to: number) =>
  s.along("front", 0, from, to, section);

/** A wall as it stands on the rim, along x around 0. */
export function rimWall(s: Shapes, d: Design, shape: RimShape): Manifold {
  const { cells, outer, from, to, ends } = shape;
  const step = stepOf(d);
  const top = wallTop(d);
  // A wall that ends alone ends on the crossing; where others are it goes on to them.
  const past = (i: 0 | 1) => (ends[i].length === 0 ? -SPLIT : 2 * jaw(d));
  const whole = along(s, profile(d, outer, top), from - past(0), to + past(1));

  // Below the top of the rim only what fits into the sockets is left.
  const edge = outer ? -onEdge(d) : 0;
  const room = SOCKET.map(({ z, inset }) => ({ z, inset: inset > 0 ? inset + d.rimPlay : 0 }));
  const socket = s.loft(centred(step, step), PLATE_RADIUS, [
    ...room,
    { z: SOCKET_HEIGHT + OVER, inset: 0 },
  ]);
  const sides = outer ? [0.5] : [-0.5, 0.5];
  // Beyond both ends, however long the wall is.
  const far = (cells + 2) * step;
  const free = [
    ...sides.flatMap((side) =>
      Array.from({ length: cells + 2 }, (_, i) =>
        socket.translate([(i - (cells + 1) / 2) * step, edge + side * step, 0]),
      ),
    ),
    s.box({ x0: -far, x1: far, y0: -far, y1: far }, SOCKET_HEIGHT, top + 1),
    ...(outer
      ? [s.box({ x0: -far, x1: far, y0: -far, y1: edge - d.rimPlay }, 0, SOCKET_HEIGHT + OVER)]
      : []),
  ];
  let wall = whole.intersect(s.union(free));

  for (const i of [0, 1] as const) {
    const own: Way = i === 0 ? 0 : 2;
    const [first, ...rest] = ends[i].map((way) => nearer(s, own, way, far));
    if (!first) continue;
    // Only this end: the sector is as wide as the wall is long.
    const sector = rest.reduce((area, next) => area.intersect(next), first);
    wall = wall.intersect(
      sector
        .translate([i === 0 ? from : to, 0])
        .extrude(top + 2)
        .translate([0, 0, -1]),
    );
  }
  return s.cut(wall, topCuts(s, d, { ...shape, across: 0 }));
}

/** The section of what a floor leaves free around a clamp, and how far it reaches at its widest. */
function freeAround(d: Design, outer: boolean): { section: Vec2[]; wide: number } {
  const t = d.panel / 2;
  const gap = hasLedge(d) ? BESIDE.gap : GAP / 2;
  const above = (outer ? onEdge(d) + t : t) + gap;
  if (hasLedge(d)) {
    const up = floorLevel(d) + 1;
    const wide = above - BESIDE.gap + BESIDE.first;
    const from = FOOT_HEIGHT + BESIDE.up;
    return {
      section: [
        [-wide, -1],
        [wide, -1],
        [wide, FOOT_HEIGHT],
        [above, from],
        [above, up],
        [-above, up],
        [-above, from],
        [-wide, FOOT_HEIGHT],
      ],
      wide,
    };
  }
  const wide = Math.max(jaw(d) + gap, above);
  const section: Vec2[] = [
    [-wide, -1],
    [wide, -1],
    [wide, JAW_TO + gap],
    [above, JAW_TO + gap + wide - above],
    [above, floorLevel(d) + 1],
    [-above, floorLevel(d) + 1],
    [-above, JAW_TO + gap + wide - above],
    [-wide, JAW_TO + gap],
  ];
  const clean = section.filter((p, i) => {
    const q = section[(i + 1) % section.length] ?? p;
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6;
  });
  return { section: clean, wide };
}

/** What a floor leaves free beside a wall on this side of a cell around 0, 0. */
export function besideClamp(s: Shapes, d: Design, way: Way, outer: boolean): Manifold {
  const h = stepOf(d) / 2;
  const past = h + (d.panel + GAP) / 2;
  // Drawn along x with the wall at the back, then turned to its side.
  return along(s, freeAround(d, outer).section, -past, past)
    .translate([0, h, 0])
    .rotate([0, 0, (way - 1) * 90]);
}

/** What presses a flat floor against the wall on this side of a cell around 0, 0. */
export function floorRib(s: Shapes, d: Design, way: Way, outer: boolean): Manifold[] {
  if (!hasLedge(d)) return [];
  const { press, r } = FLOOR_RIB;
  const y = stepOf(d) / 2 - (outer ? onEdge(d) : 0) - d.panel / 2 + press - r;
  const [low, high] = [FOOT_HEIGHT, floorLevel(d)];
  // It is thinner at the bottom, to find its way in from above.
  const middle = Math.min(low + r, (low + high) / 2);
  const thin = r - press - BESIDE.first;
  const rib = s.cylinder(0, y, low, middle, thin, r).add(s.cylinder(0, y, middle, high, r));
  return [rib.rotate([0, 0, (way - 1) * 90])];
}

/** What a floor leaves free at the corner of a cell that two walls go around, see `Clamps`. */
export function cornerClamp(s: Shapes, d: Design, way: Way): Manifold {
  const h = stepOf(d) / 2;
  const { section, wide } = freeAround(d, false);
  const bar = along(s, section, -wide, wide);
  // Drawn at the right back corner.
  return bar
    .intersect(bar.rotate([0, 0, 90]))
    .translate([h, h, 0])
    .rotate([0, 0, way * 90]);
}
