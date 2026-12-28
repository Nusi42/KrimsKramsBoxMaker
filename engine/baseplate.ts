// Baseplates: a slab with a socket in every cell, cut into pieces that fit
// the printer.
import { subdivide, unitsAlong, type Unit } from "./base.ts";
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import {
  centred,
  OVER,
  type Box2,
  type CrossSection,
  type Manifold,
  type Shapes,
  type Side,
  type Vec2,
} from "./shapes.ts";
import { HOLE_FROM_EDGE, PLATE_RADIUS, SOCKET, SOCKET_HEIGHT } from "./spec.ts";

/** Left above a magnet, so it cannot be pulled through. */
const MAGNET_FLOOR = 0.8;
/** The floor of a weighted plate and the pockets in it, for steel or lead. */
const WEIGHT_FLOOR = 6.4;
const WEIGHT_POCKET = { size: 21.4, depth: 4 };
/** Straight pieces of a curved side. */
const ARC = 64;
/** The steps of a rounded lower edge are layers of a print. */
const LAYER = 0.2;
/** A rim thinner than this does not print. */
const MIN_RIM = 0.8;
/** What a round corner leaves of the edge, unless that is narrower anyway. */
const MIN_CORNER = 1.2;
/** The bow-tie keys. */
const KEY = { half: 6, neck: 1.6, end: 3, height: 2.2, roof: 0.2 };
/** The short key for a seam that crosses no other bar. */
const SHORT_KEY = { half: 1.6, neck: 2.4, end: 4 };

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
          { z: -OVER, inset: SOCKET[0]?.inset ?? 0 },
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
  /** The straight lines between the plate's corners, border and edge included. */
  outline: Box2;
  /** All of it, with the sides that curve outwards. */
  reach: Box2;
  /** The real outline before its corners are rounded. */
  path: Vec2[];
  /** The narrowest edge outside the grid, curves considered. */
  narrowest: number;
}

const perSide = (of: (side: Side) => number): Record<Side, number> => ({
  front: of("front"),
  back: of("back"),
  left: of("left"),
  right: of("right"),
});
const CAPITAL = { front: "Front", back: "Back", left: "Left", right: "Right" } as const;

/** The extra width on each side, and how far the middle of each side lies out. */
const edges = (d: Design) => perSide((side) => (d.edgeEach ? d[`edge${CAPITAL[side]}`] : d.edge));
const curves = (d: Design) => perSide((side) => (d.curved ? d[`curve${CAPITAL[side]}`] : 0));

/** Points of an arc over a side of this length: along it from its middle, and outwards. */
function arc(length: number, bulge: number): Vec2[] {
  if (bulge === 0)
    return [
      [-length / 2, 0],
      [length / 2, 0],
    ];
  const high = Math.abs(bulge);
  const radius = (length * length) / 8 / high + high / 2;
  return Array.from({ length: ARC + 1 }, (_, i): Vec2 => {
    const x = (i / ARC - 0.5) * length;
    const y = i === 0 || i === ARC ? 0 : Math.sqrt(radius * radius - x * x) - (radius - high);
    return [x, Math.sign(bulge) * y];
  });
}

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
  const room = drawer - before - after;
  const most = Math.max(step, Math.floor(room / d.pitch / step + 1e-9) * step);
  const { units, half } = middle(most);
  const spare = Math.max(0, room - most * d.pitch);
  const first = before + { start: 0, center: spare / 2, end: spare }[align];
  return { units, from: -half - first, to: half + before + spare + after - first };
}

export function plateLayout(d: Design): PlateLayout {
  const edge = edges(d);
  // A side that bulges inwards pushes the grid away; none bulges by more than a
  // quarter of its length, or it would be no side any more.
  const size = (count: number, drawer: number) => (d.fitDrawer ? drawer : count * d.pitch);
  const [wide, deep] = [size(d.width, d.drawerWidth), size(d.depth, d.drawerDepth)];
  const wanted = curves(d);
  const bulge = perSide((side) => {
    const most = (side === "front" || side === "back" ? wide : deep) / 4;
    return Math.min(most, Math.max(-most, wanted[side]));
  });
  const free = perSide((side) => edge[side] + Math.max(0, -bulge[side]));
  const x = fitAxis(d, d.width, d.drawerWidth, d.borderX, free.left, free.right);
  const y = fitAxis(d, d.depth, d.drawerDepth, d.borderY, free.front, free.back);
  const o = { x0: x.from, x1: x.to, y0: y.from, y1: y.to };
  const out = (side: Side) => Math.max(0, bulge[side]);
  const [cx, cy] = [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2];
  const [w, h] = [o.x1 - o.x0, o.y1 - o.y0];
  // Anticlockwise from the front left; each side leaves its last point to the next.
  const path = [
    ...arc(w, bulge.front)
      .map(([a, b]): Vec2 => [cx + a, o.y0 - b])
      .slice(0, -1),
    ...arc(h, bulge.right)
      .map(([a, b]): Vec2 => [o.x1 + b, cy + a])
      .slice(0, -1),
    ...arc(w, bulge.back)
      .map(([a, b]): Vec2 => [cx - a, o.y1 + b])
      .slice(0, -1),
    ...arc(h, bulge.left)
      .map(([a, b]): Vec2 => [o.x0 - b, cy - a])
      .slice(0, -1),
  ];
  const grid = (units: readonly Unit[]) => (units.at(-1)?.from ?? 0) + (units.at(-1)?.size ?? 0);
  const inward = (side: Side) => Math.max(0, -bulge[side]);
  return {
    xs: x.units,
    ys: y.units,
    outline: o,
    reach: {
      x0: o.x0 - out("left"),
      x1: o.x1 + out("right"),
      y0: o.y0 - out("front"),
      y1: o.y1 + out("back"),
    },
    path,
    narrowest: Math.max(
      0,
      Math.min(
        (x.units[0]?.from ?? 0) - o.x0 - inward("left"),
        o.x1 - grid(x.units) - inward("right"),
        (y.units[0]?.from ?? 0) - o.y0 - inward("front"),
        o.y1 - grid(y.units) - inward("back"),
      ),
    ),
  };
}

/** How round the corners can be and still leave some edge between them and the socket. */
export function cornerOf(d: Design, narrowest: number): number {
  const left = Math.min(narrowest, MIN_CORNER);
  const most = ((narrowest + PLATE_RADIUS) * Math.SQRT2 - PLATE_RADIUS - left) / (Math.SQRT2 - 1);
  return Math.min(d.edgeCorner, most);
}
/** How far the plate can be rounded below: the bars are widest there. */
export const bevelOf = (d: Design, narrowest: number): number =>
  Math.min(d.edgeBevel, narrowest + 1.2, plateFloor(d) + SOCKET_HEIGHT);

/** The floor below the sockets. */
export function plateFloor(d: Design): number {
  if (d.plateStyle === "frame") return 0;
  const wanted = d.plateStyle === "weighted" ? Math.max(WEIGHT_FLOOR, d.plateFloor) : d.plateFloor;
  const magnets = d.plateMagnets ? d.magnetDepth + MAGNET_FLOOR : 0;
  const screws = {
    none: 0,
    plain: 0,
    countersunk: d.mountDiameter / 2 + 0.6,
    counterbore: d.mountDiameter + 0.8,
  }[d.mountHoles];
  return Math.max(wanted, magnets, screws);
}

/** The units of one axis in groups that fit on the bed, as equal as they can be. */
export function chunks(
  units: readonly Unit[],
  from: number,
  to: number,
  bed: number,
): [number, number][] {
  const edge = (i: number) => (i === 0 ? from : i === units.length ? to : (units[i]?.from ?? to));
  for (let count = 1; count < units.length; count++) {
    const cuts = Array.from({ length: count + 1 }, (_, i) =>
      Math.round((i * units.length) / count),
    );
    const fits = cuts.slice(1).every((c, i) => edge(c) - edge(cuts[i] ?? 0) <= bed + 1e-6);
    if (fits) return cuts.slice(1).map((c, i) => [cuts[i] ?? 0, c]);
  }
  return units.map((_, i) => [i, i + 1]);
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

export function buildBaseplate(s: Shapes, d: Design): Part[] {
  const { xs, ys, reach, path, narrowest } = plateLayout(d);
  const parts = Number(d.plateGrid);
  const missing = new Set(d.plateCells);
  const floor = plateFloor(d);
  const top = floor + SOCKET_HEIGHT;

  // The outline: the whole rectangle without the cells left out.
  const cellBox = (c: number, r: number): Box2 | undefined => {
    const x = xs[c];
    const y = ys[r];
    if (!x || !y) return undefined;
    // A cell at the edge takes its part of the border with it.
    return {
      x0: c === 0 ? reach.x0 - 1 : x.from,
      x1: c === xs.length - 1 ? reach.x1 + 1 : x.from + x.size,
      y0: r === 0 ? reach.y0 - 1 : y.from,
      y1: r === ys.length - 1 ? reach.y1 + 1 : y.from + y.size,
    };
  };
  const rect = (b: Box2): CrossSection =>
    s.k.CrossSection.square([b.x1 - b.x0, b.y1 - b.y0]).translate([b.x0, b.y0]);
  const gone = xs.flatMap((_, c) =>
    ys.flatMap((_, r) => {
      const box = missing.has(`${c}.${r}`) ? cellBox(c, r) : undefined;
      return box ? [rect(box)] : [];
    }),
  );
  let shape = s.section([path]);
  if (gone.length > 0) shape = shape.subtract(s.k.CrossSection.union(gone));
  if (shape.isEmpty()) return [];
  // Rounds the outer corners and leaves the inner ones.
  const corner = cornerOf(d, narrowest);
  if (corner > 0) {
    const segments = Math.max(48, Math.ceil(corner) * 4);
    shape = shape.offset(-corner, "Miter", 2).offset(corner, "Round", 2, segments);
  }
  if (shape.isEmpty()) return [];

  const cuts: Manifold[] = [];
  const bevel = bevelOf(d, narrowest);
  for (let z = 0; z < bevel - 0.01; z += LAYER) {
    const inset = bevel - Math.sqrt(bevel ** 2 - (bevel - z) ** 2);
    const cut = shape.offset(1, "Miter", 2).subtract(shape.offset(-inset, "Round", 2, 48));
    // Each step reaches down through the ones below it, which cut away more.
    cuts.push(cut.extrude(Math.min(LAYER, bevel - z) + OVER).translate([0, 0, z - OVER]));
  }
  const present = xs.flatMap((x, c) =>
    ys.flatMap((y, r) => (missing.has(`${c}.${r}`) ? [] : [{ x, y, c, r }])),
  );
  for (const { x, y } of present) {
    cuts.push(...sockets(s, subdivide([x], d.pitch, parts), subdivide([y], d.pitch, parts), floor));
  }

  // The corners of every cell: magnets, and what is left of a skeleton's floor.
  const near = (u: Unit) =>
    u.size >= d.pitch - 1e-6
      ? [u.from + HOLE_FROM_EDGE, u.from + u.size - HOLE_FROM_EDGE]
      : [u.from + HOLE_FROM_EDGE];
  const corners = present.flatMap(({ x, y }) =>
    near(x).flatMap((cx) => near(y).map((cy): Vec2 => [cx, cy])),
  );
  if (d.plateStyle !== "frame") {
    if (d.plateMagnets) {
      const hole = s.cylinder(0, 0, floor - d.magnetDepth, floor + OVER, d.magnetDiameter / 2);
      cuts.push(...corners.map(([x, y]) => hole.translate([x, y, 0])));
    }
    if (d.plateStyle === "skeleton") {
      const pad = Math.max(d.magnetDiameter / 2 + 2, d.mountDiameter + 1.5);
      const disc = s.k.CrossSection.circle(pad, 48);
      for (const { x, y } of present) {
        const hole = rect({
          x0: x.from + 4.5,
          x1: x.from + x.size - 4.5,
          y0: y.from + 4.5,
          y1: y.from + y.size - 4.5,
        });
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
  if (d.edgeHeight > 0) {
    // As round at the corners as the bins inside it, so that it goes around round corners too.
    const cells = s.k.CrossSection.union(
      present.map(({ x, y }) =>
        rect({ x0: x.from, x1: x.from + x.size, y0: y.from, y1: y.from + y.size }),
      ),
    )
      .offset(-PLATE_RADIUS, "Miter", 2)
      .offset(PLATE_RADIUS, "Round", 2, 48);
    rim = shape
      .subtract(cells)
      .offset(-MIN_RIM / 2 + 0.01, "Miter", 2)
      .offset(MIN_RIM / 2 - 0.01, "Miter", 2);
  }
  const high = top + (rim && !rim.isEmpty() ? d.edgeHeight : 0);
  const whole =
    rim && high > top ? slab.add(rim.extrude(high - top + 0.5).translate([0, 0, top - 0.5])) : slab;
  const cols = d.split
    ? chunks(xs, reach.x0, reach.x1, d.bedWidth)
    : [[0, xs.length] as [number, number]];
  const rows = d.split
    ? chunks(ys, reach.y0, reach.y1, d.bedDepth)
    : [[0, ys.length] as [number, number]];
  const seamsX = cols.slice(1).map(([c]) => xs[c]?.from ?? 0);
  const seamsY = rows.slice(1).map(([r]) => ys[r]?.from ?? 0);

  // Pockets under the seams: where a seam crosses a bar there is room for a long key.
  const pockets: Manifold[] = [];
  let long = 0;
  let short = 0;
  if (d.split && d.joints) {
    const here = (c: number, r: number) =>
      c >= 0 && r >= 0 && c < xs.length && r < ys.length && !missing.has(`${c}.${r}`);
    const pocket = (k: typeof SHORT_KEY) =>
      s
        .section([bowTie(k, d.jointClearance)])
        .extrude(KEY.height + KEY.roof + OVER)
        .translate([0, 0, -OVER]);
    const place = (
      units: readonly Unit[],
      seams: [number, number][],
      turn: boolean,
      at: (seam: number, i: number) => boolean,
    ) => {
      for (const [seam, where] of seams) {
        const put = (k: typeof SHORT_KEY, along: number) => {
          const solid = pocket(k);
          pockets.push(
            turn
              ? solid.rotate([0, 0, 90]).translate([along, where, 0])
              : solid.translate([where, along, 0]),
          );
        };
        let any = false;
        for (let i = 1; i < units.length; i++) {
          if (!at(seam, i - 1) || !at(seam, i)) continue;
          put(KEY, units[i]?.from ?? 0);
          any = true;
          long++;
        }
        if (any) continue;
        units.forEach((u, i) => {
          if (!at(seam, i)) return;
          put(SHORT_KEY, u.from + u.size / 2);
          short++;
        });
      }
    };
    place(
      ys,
      cols.slice(1).map(([c], i): [number, number] => [c, seamsX[i] ?? 0]),
      false,
      (c, r) => here(c - 1, r) && here(c, r),
    );
    place(
      xs,
      rows.slice(1).map(([r], i): [number, number] => [r, seamsY[i] ?? 0]),
      true,
      (r, c) => here(c, r - 1) && here(c, r),
    );
  }
  const plate = s.cut(whole, pockets);

  const pieces = rows.flatMap(([r0, r1], j) =>
    cols.flatMap(([c0, c1], i): Part[] => {
      const box: Box2 = {
        x0: c0 === 0 ? reach.x0 - 1 : (xs[c0]?.from ?? 0),
        x1: c1 === xs.length ? reach.x1 + 1 : (xs[c1]?.from ?? 0),
        y0: r0 === 0 ? reach.y0 - 1 : (ys[r0]?.from ?? 0),
        y1: r1 === ys.length ? reach.y1 + 1 : (ys[r1]?.from ?? 0),
      };
      const one = cols.length * rows.length === 1;
      let solid = one ? plate : plate.intersect(s.box(box, -1, high + 1));
      if (solid.isEmpty()) return [];
      const mounts = mountHoles(
        s,
        d,
        floor,
        corners.filter(([x, y]) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1),
      );
      solid = s.cut(solid, mounts);
      return [{ name: one ? "baseplate" : `baseplate-${j + 1}-${i + 1}`, solid }];
    }),
  );
  const key = (k: typeof SHORT_KEY, name: string, count: number): Part[] =>
    Array.from({ length: count }, (_, i) => ({
      name: `${name}-${i + 1}`,
      solid: s.section([bowTie(k, 0)]).extrude(KEY.height),
    }));
  return [...pieces, ...key(KEY, "key", long), ...key(SHORT_KEY, "short-key", short)];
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
  const cuts = [s.cylinder(0, 0, -OVER, floor + OVER, r)];
  if (d.mountHoles === "countersunk")
    cuts.push(s.cylinder(0, 0, head - r, head + OVER, r, 2 * r + OVER));
  if (d.mountHoles === "counterbore")
    cuts.push(s.cylinder(0, 0, Math.max(0.6, head - 2 * r), head + OVER, 1.9 * r));
  const one = s.union(cuts);
  return [...places.values()].map(([x, y]) => one.translate([x, y, 0]));
}
