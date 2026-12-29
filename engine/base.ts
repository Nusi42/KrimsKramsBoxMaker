// The underside of a bin: its feet, and the holes for magnets and screws.
import { sideOfAnchor, type Design } from "./fields.ts";
import {
  centred,
  clipRings,
  inset,
  insetAt,
  OVER,
  type Box2,
  type Manifold,
  type Shapes,
  type Vec2,
} from "./shapes.ts";
import {
  BIN_RADIUS,
  FOOT,
  FOOT_HEIGHT,
  GAP,
  HOLE_FROM_EDGE,
  KEPT,
  LAYER,
  PITCH,
  type Ring,
} from "./spec.ts";

/** A stretch of one axis: a grid unit, or the part of one at an end. */
export interface Unit {
  from: number;
  size: number;
  /** A part before the whole units: it is the far end of its cell. */
  first?: true;
}

/** The grid units of `count` along an axis, centred on 0; a part unit comes last or first. */
export function unitsAlong(count: number, pitch: number, partFirst: boolean): Unit[] {
  const whole = Math.floor(count + 1e-9);
  const part = count - whole;
  const sizes: number[] = Array.from({ length: whole }, () => pitch);
  if (part > 1e-9) sizes.splice(partFirst ? 0 : whole, 0, part * pitch);
  let from = (-count * pitch) / 2;
  return sizes.map((size, i) => {
    const unit: Unit = { from, size };
    if (partFirst && i === 0 && part > 1e-9) unit.first = true;
    from += size;
    return unit;
  });
}

/** The place of a cell between the lines of its two units. */
export const unitBox = (x: Unit, y: Unit): Box2 => ({
  x0: x.from,
  x1: x.from + x.size,
  y0: y.from,
  y1: y.from + y.size,
});

/** Units cut into halves or quarters, counted from the edge of the cell; what is left may be less. */
export function subdivide(units: readonly Unit[], pitch: number, parts: number): Unit[] {
  const step = pitch / parts;
  return units.flatMap((u) =>
    Array.from({ length: Math.max(1, Math.ceil(u.size / step - 1e-6)) }, (_, i) => {
      const size = Math.min(step, u.size - i * step);
      return { from: u.first ? u.from + u.size - i * step - size : u.from + i * step, size };
    }),
  );
}

export interface BinUnits {
  x: Unit[];
  y: Unit[];
}

/**
 * How much larger than its grid units the outside of a bin or drawer is: a bin
 * is smaller by the gap, a drawer has bins and that gap between its walls.
 */
export const beyondUnits = (d: Design): number =>
  d.kind === "cabinet" ? 2 * d.drawerWall + GAP : -GAP;

/** The outside of a bin, or of one drawer of a cabinet, from above. */
export const footprint = (d: Design): Box2 =>
  d.customSize
    ? centred(d.outsideWidth, d.outsideDepth)
    : centred(d.width * d.pitch + beyondUnits(d), d.depth * d.pitch + beyondUnits(d));

/** A narrower foot does not print well. */
export const MIN_FOOT = 8;
/** So a narrower stretch of a free size gets none. */
const MIN_STRETCH = MIN_FOOT + GAP;

/** Whole units in a free length, and where the first begins; the rest lies before or after them. */
function unitsIn(d: Design, outside: number, side: -1 | 0 | 1): { units: Unit[]; start: number } {
  const total = outside + GAP;
  const whole = Math.floor(total / d.pitch + 1e-9);
  const rest = total - whole * d.pitch;
  const before = side < 0 ? 0 : side > 0 ? rest : whole === 0 ? 0 : rest / 2;
  const after = rest - before;
  const start = before - total / 2;
  // Halves and quarters of a unit fit into the rest as well.
  const step = d.pitch / Number(d.feet);
  const some = whole > 0 || rest >= step;
  const part = (size: number) =>
    d.restFeet || !some ? size : Math.floor(size / step + 1e-9) * step;
  const [low, high] = [part(before), part(after)];
  const units: Unit[] = [
    { from: start - low, size: low, first: true as const },
    ...Array.from({ length: whole }, (_, i) => ({ from: start + i * d.pitch, size: d.pitch })),
    { from: start + whole * d.pitch, size: high },
  ];
  return { units: units.filter((u) => u.size >= MIN_STRETCH), start };
}

export function unitsOf(d: Design): BinUnits {
  if (!d.customSize)
    return {
      x: unitsAlong(d.width, d.pitch, d.halfAt === "start"),
      y: unitsAlong(d.depth, d.pitch, d.halfAt === "start"),
    };
  const side = sideOfAnchor(d.alignment);
  return {
    x: unitsIn(d, d.outsideWidth, side.x).units,
    y: unitsIn(d, d.outsideDepth, side.y).units,
  };
}

/** What a bin takes up along one axis, in cells of a plate from the one its first whole unit is in. */
export interface Reach {
  /** All of it. */
  from: number;
  to: number;
  /** Its feet, which need cells below them; those of another grid unit fit none, so they count for nothing. */
  low: number;
  high: number;
}

export function reachOf(d: Design): { x: Reach; y: Reach } {
  const own = d.pitch === PITCH;
  const plain = (n: number): Reach => ({
    from: 0,
    to: (n * d.pitch) / PITCH,
    low: 0,
    high: own ? n : 0,
  });
  if (!d.customSize) return { x: plain(d.width), y: plain(d.depth) };
  const side = sideOfAnchor(d.alignment);
  const reach = (outside: number, at: -1 | 0 | 1): Reach => {
    const { units, start } = unitsIn(d, outside, at);
    const half = (outside + GAP) / 2;
    const last = units.at(-1);
    const inCells = (mm: number) => Math.round(((mm - start) / PITCH) * 1e6) / 1e6;
    return {
      from: inCells(-half),
      to: inCells(half),
      low: own ? inCells(units[0]?.from ?? start) : 0,
      high: own ? inCells(last ? last.from + last.size : start) : 0,
    };
  };
  return { x: reach(d.outsideWidth, side.x), y: reach(d.outsideDepth, side.y) };
}

/** The outline of every foot at its widest. */
export function feetOf(d: Design): Box2[] {
  const units = unitsOf(d);
  const parts = Number(d.feet);
  const along = (all: readonly Unit[]) =>
    subdivide(all, d.pitch, parts).filter((u) => !d.customSize || u.size >= MIN_STRETCH);
  const ys = along(units.y);
  return along(units.x).flatMap((x) => ys.map((y) => inset(unitBox(x, y), GAP / 2)));
}

/** The hollow of one foot of a lite base, up to `top`; its shell is `shell` thick on the slopes. */
export function footHollow(s: Shapes, foot: Box2, shell: number, top: number): Manifold {
  const away = shell * Math.SQRT2;
  const rings: Ring[] = clipRings(FOOT, shell, FOOT_HEIGHT).map((r) => ({
    z: r.z,
    inset: r.inset + away,
  }));
  return s.loft(foot, BIN_RADIUS, [...rings, { z: top, inset: insetAt(FOOT, FOOT_HEIGHT) + away }]);
}

/** Whether the design has holes for magnets or screws in its feet. */
export const hasHoles = (d: Design): boolean =>
  d.base === "standard" && (d.magnets !== "none" || d.screws);

/** Whether the design has the thread for a thumbscrew in its feet. */
export const hasThread = (d: Design): boolean =>
  d.base === "standard" && d.thumbscrew && d.feet === "1";

/** Where holes sit along one grid unit, in feet and in plates: a part unit has room for one. */
export function holesAlong(u: Unit, pitch: number): number[] {
  const near = u.from + HOLE_FROM_EDGE;
  const far = u.from + u.size - HOLE_FROM_EDGE;
  if (u.size >= pitch - 1e-6) return [near, far];
  return [u.first ? far : near];
}

/** Half the width of the holes in the feet: the magnet's or the screw's, whichever is wider. */
export const holeRadius = (d: Design): number =>
  Math.max(d.magnets === "none" ? 0 : d.magnetDiameter / 2, d.screws ? d.screwDiameter / 2 : 0);

/** Where a magnet or screw sits: 8 mm from the edges of its grid unit, where a foot has room for it. */
export function holePlaces(d: Design): [number, number][] {
  const units = unitsOf(d);
  let xs = units.x.flatMap((u) => holesAlong(u, d.pitch));
  let ys = units.y.flatMap((u) => holesAlong(u, d.pitch));
  if (d.holesAtCornersOnly) {
    const ends = (a: number[]) => [...new Set([Math.min(...a), Math.max(...a)])];
    xs = ends(xs);
    ys = ends(ys);
  }
  // The bottom of the foot must surround the hole.
  const room = insetAt(FOOT, 0) + holeRadius(d) + KEPT;
  const feet = feetOf(d);
  const fits = ([x, y]: [number, number]) =>
    feet.some((f) => x - f.x0 >= room && f.x1 - x >= room && y - f.y0 >= room && f.y1 - y >= room);
  return xs.flatMap((x) => ys.map((y): [number, number] => [x, y])).filter(fits);
}

/** The floor under a closed or side-loaded magnet: two layers. */
const CLOSED_FLOOR = 2 * LAYER;

/** How high the holes for magnets and screws reach from the bottom of a foot. */
export const holeTop = (d: Design): number =>
  Math.max(
    d.screws ? d.screwDepth : 0,
    d.magnets === "none"
      ? 0
      : d.magnetDepth + (d.magnets === "enclosed" || d.magnets === "side" ? CLOSED_FLOOR : 0),
  );

/** A round hole with ribs that hold a pressed-in magnet. */
function ribbed(s: Shapes, r: number, z0: number, z1: number): Manifold {
  const ribs = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    return s.cylinder(
      Math.cos(a) * (r + 0.25),
      Math.sin(a) * (r + 0.25),
      z0 - 1,
      z1 + 1,
      0.55,
      0.55,
      16,
    );
  });
  return s.cut(s.cylinder(0, 0, z0, z1, r), ribs);
}

/** The hole of a magnet that is put in from below; that of a plate is plain. */
export const magnetHole = (s: Shapes, d: Design): Manifold =>
  hole(
    s,
    {
      ...d,
      magnets: d.kind === "bin" && d.magnets === "press" ? "press" : "glue",
      magnetRelease: false,
      screws: false,
    },
    1,
  );

/** What is cut from one foot for one magnet and screw, around 0, 0. `inward` points to the foot's middle. */
function hole(s: Shapes, d: Design, inward: number): Manifold {
  const r = d.magnetDiameter / 2;
  const depth = d.magnetDepth;
  const cuts: Manifold[] = [];
  switch (d.magnets) {
    case "none":
      break;
    case "glue":
    case "press":
      cuts.push(
        d.magnets === "press" ? ribbed(s, r, -OVER, depth) : s.cylinder(0, 0, -OVER, depth, r),
        // A bevel that leads the magnet in.
        s.cylinder(0, 0, -OVER, 0.4, r + 0.4 + OVER, r),
      );
      if (d.magnetRelease) {
        cuts.push(
          s.slab(
            {
              x0: Math.min(0, inward * (r + 2.5)),
              x1: Math.max(0, inward * (r + 2.5)),
              y0: -1.5,
              y1: 1.5,
            },
            1,
            -OVER,
            depth,
          ),
        );
      }
      break;
    case "enclosed":
      cuts.push(s.cylinder(0, 0, CLOSED_FLOOR, CLOSED_FLOOR + depth, r));
      break;
    case "side":
      cuts.push(
        s.cylinder(0, 0, CLOSED_FLOOR, CLOSED_FLOOR + depth, r),
        s.box(
          { x0: Math.min(0, -inward * 20), x1: Math.max(0, -inward * 20), y0: -r, y1: r },
          CLOSED_FLOOR,
          CLOSED_FLOOR + depth,
        ),
      );
      break;
  }
  if (d.screws) {
    const screw = d.screwDiameter / 2;
    cuts.push(s.cylinder(0, 0, -OVER, d.screwDepth, screw));
    if (d.bridging && (d.magnets === "glue" || d.magnets === "press")) {
      // First a slot as wide as the screw across the whole hole, then a square:
      // every edge the printer lays over air has two ends to rest on.
      const slot = s
        .cylinder(0, 0, depth - OVER, depth + LAYER, r)
        .intersect(s.box({ x0: -r, x1: r, y0: -screw, y1: screw }, 0, depth + 1));
      cuts.push(slot, s.box(centred(2 * screw, 2 * screw), depth, depth + 2 * LAYER));
    }
  }
  return s.union(cuts);
}

/** An internal M15 × 1.5 thread from the bottom up. */
function thread(s: Shapes, height: number): Manifold {
  // A circle whose centre goes round once per pitch is a single-start thread.
  // Only the centre moves, the points stay at their angle, so few are enough.
  const pitch = 1.5;
  const points = 40;
  const steps = Math.ceil((height / pitch) * 12);
  const layers = Array.from({ length: steps + 1 }, (_, i) => {
    const up = (height + OVER) * (i / steps);
    const turn = (up / pitch) * 2 * Math.PI;
    const outline = Array.from({ length: points }, (_, j): Vec2 => {
      const a = (j / points) * 2 * Math.PI;
      return [0.42 * Math.cos(turn) + 7.3 * Math.cos(a), 0.42 * Math.sin(turn) + 7.3 * Math.sin(a)];
    });
    return { outline, z: up - OVER };
  });
  return s.stack(layers);
}

/** Everything cut into the underside; only a standard base has anything there. `floorTop` is the level of the floor inside. */
export function baseCuts(s: Shapes, d: Design, floorTop: number): Manifold[] {
  const cuts: Manifold[] = [];
  if (hasHoles(d)) {
    const byDirection = new Map([-1, 1].map((way) => [way, hole(s, d, way)]));
    const units = unitsOf(d);
    for (const [x, y] of holePlaces(d)) {
      const unit = units.x.find((u) => x > u.from && x < u.from + u.size);
      const inward = unit && x > unit.from + unit.size / 2 ? -1 : 1;
      const cut = byDirection.get(inward);
      if (cut) cuts.push(cut.translate([x, y, 0]));
    }
  }
  if (hasThread(d)) {
    const height = Math.min(floorTop - 0.8, 6);
    if (height > 1) {
      const one = thread(s, height);
      for (const f of feetOf(d)) {
        if (f.x1 - f.x0 < 25 || f.y1 - f.y0 < 25) continue;
        cuts.push(one.translate([(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, 0]));
      }
    }
  }
  return cuts;
}
