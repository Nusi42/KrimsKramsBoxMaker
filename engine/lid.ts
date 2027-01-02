// The lids that sit in the stacking lip like the foot of a bin: loose, with
// arms that snap under the lip, with magnets, or on a hinge.
import type { BinSize } from "./bin.ts";
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import { sockets } from "./baseplate.ts";
import { footprint, unitsOf } from "./base.ts";
import { inset, insetAt, OVER, SIDES, type Manifold, type Shapes, type Vec2 } from "./shapes.ts";
import { BIN_RADIUS, FOOT, FOOT_HEIGHT, LIP_SUPPORT, SOCKET_HEIGHT } from "./spec.ts";

/** The rim around the hollow under a flat lid. */
const RIM = 1.6;
/**
 * The springs that snap in. Each lies along an edge of the lid, held at both
 * ends, so that it bends along its layers; an upright arm broke between them.
 * `long` between its ends, `free` from the plate above it; the hook in its
 * middle is `hook` wide and reaches `under` the lip. `aside` is how far the hook
 * may be from the middle, `two` the length of an edge that gets two of them.
 */
const SPRING = {
  thick: 1.2,
  long: 29,
  free: 0.6,
  hook: 8,
  under: 0.6,
  tip: 0.4,
  bend: 1,
  aside: 7,
  two: 120,
};
/** Around a magnet. */
const AROUND = 1.2;
/**
 * The hinge: its knuckles, and the holes for a pin of 1.75 mm filament. The
 * lid's hold it; in the bin's it turns. 0.95 was too narrow there in print.
 */
const HINGE = { r: 2.2, lid: 1, bin: 1.05, long: 12, least: 5 };

/** A flat lid the right way up, its foot from z = 0. */
function flatLid(s: Shapes, d: Design): Manifold {
  const outer = footprint(d);
  const inner = inset(outer, insetAt(FOOT, 0) + RIM);
  return s
    .loft(outer, BIN_RADIUS, FOOT)
    .add(s.slab(outer, BIN_RADIUS, FOOT_HEIGHT, FOOT_HEIGHT + d.lidThickness))
    .subtract(s.slab(inner, 1, -OVER, FOOT_HEIGHT));
}

/**
 * Upside down: the smooth top lies on the bed and nothing hangs over. Shut, the lid is
 * `up` higher than it was made.
 */
const asPart = (lid: Manifold, up: number): Part => ({
  name: "lid",
  solid: lid.rotate([180, 0, 0]),
  home: lid.translate([0, 0, up]),
  homeGrew: [0, 0, -1],
});

/**
 * How high a loose lid lies. A lip carries it at the height of the body. Without one its foot
 * goes into the opening until its slope meets the wall, or its edge what stands in the bin:
 * `bins` are that and all that is in it.
 */
function restOf(
  s: Shapes,
  d: Design,
  m: BinSize,
  bins: readonly Manifold[],
  lid: Manifold,
): number {
  if (d.lip !== "none") return m.body;
  // The highest place of the foot that is still as narrow as the opening.
  let low = 0;
  for (let i = 1; i < FOOT.length; i++) {
    const [a, b] = [FOOT[i - 1], FOOT[i]];
    if (!a || !b || a.inset < m.rim) break;
    low = b.inset >= m.rim ? b.z : a.z + ((b.z - a.z) * (a.inset - m.rim)) / (a.inset - b.inset);
  }
  let [free, met] = [m.body, m.body - low + 0.02];
  // Only the top of the bin: it may have thousands of openings below.
  const from = met - 1;
  const top = s.union(bins.map((b) => b.trimByPlane([0, 0, 1], from)));
  const isFree = (z: number) => lid.translate([0, 0, z]).intersect(top).volume() < 0.1;
  if (isFree(met)) return met;
  while (free - met > 0.05) {
    const z = (free + met) / 2;
    if (isFree(z)) free = z;
    else met = z;
  }
  return free;
}

export function dropInLid(
  s: Shapes,
  d: Design,
  m: BinSize,
  bin: Manifold,
  within: readonly Manifold[],
): Part {
  if (d.lid !== "stackable") {
    const flat = flatLid(s, d);
    return asPart(flat, restOf(s, d, m, [bin, ...within], flat));
  }
  const outer = footprint(d);
  const plate = FOOT_HEIGHT + d.lidThickness;
  const units = unitsOf(d);
  const top = s.slab(outer, BIN_RADIUS, FOOT_HEIGHT, plate + SOCKET_HEIGHT);
  const foot = s.loft(outer, BIN_RADIUS, FOOT);
  const solid = s.cut(foot.add(top), sockets(s, units.x, units.y, plate));
  return {
    name: "lid",
    solid,
    home: solid.translate([0, 0, restOf(s, d, m, [bin, ...within], solid)]),
  };
}

/** What a lid changes on its bin, and the lid. */
export interface Held {
  bin: Manifold;
  lid: Part;
  /** What it adds to the bin; some of it takes up room inside. */
  added?: Manifold;
  note?: string;
}

/** Springs on the lid that snap under the lip, wherever the bin leaves room for a hook. */
export function clickLid(
  s: Shapes,
  d: Design,
  m: BinSize,
  bin: Manifold,
  within: readonly Manifold[],
): Held {
  const play = d.lidClearance;
  const under = Math.min(SPRING.under, m.rim - d.wall - 0.2);
  const face = m.rim + play;
  const inner = face + SPRING.thick;
  const back = inner + SPRING.bend;
  const z = -LIP_SUPPORT - under - play;
  const end = z - SPRING.tip - under - play - 0.4;
  const high = FOOT_HEIGHT - SPRING.free;
  const box = (near: number, far: number, z0: number, z1: number): Vec2[] => [
    [near, z0],
    [far, z0],
    [far, z1],
    [near, z1],
  ];
  const hook: Vec2[] = [
    [inner, OVER],
    [face, OVER],
    [face, -LIP_SUPPORT],
    [m.rim - under, z],
    [m.rim - under, z - SPRING.tip],
    [face + 0.4, end],
    [inner, end],
  ];
  const springs: Manifold[] = [];
  const slots: Manifold[] = [];
  for (const side of under > 0.25 ? SIDES : []) {
    const across = side === "front" || side === "back";
    const [low, top] = across ? [m.outer.x0, m.outer.x1] : [m.outer.y0, m.outer.y1];
    const at = { front: m.outer.y0, back: m.outer.y1, left: m.outer.x0, right: m.outer.x1 }[side];
    const count = top - low > SPRING.two ? 2 : 1;
    const each = (top - low) / count;
    for (let i = 0; i < count; i++) {
      const middle = low + (i + 0.5) * each;
      const [a, b] = [middle - SPRING.long / 2, middle + SPRING.long / 2];
      /** Whether the bin has nothing in the way of a hook there and of its bending. */
      const free = (by: number) => {
        const [from, to] = [middle + by - SPRING.hook / 2, middle + by + SPRING.hook / 2];
        const room = s.along(
          side,
          at,
          from - 0.3,
          to + 0.3,
          box(face, back, m.body + end - 0.3, m.body - OVER),
        );
        return room.intersect(bin).volume() < 0.01;
      };
      // The middle bends best; a divider there moves the hook aside.
      const by = Array.from({ length: 2 * SPRING.aside + 1 }, (_, k) =>
        k % 2 === 0 ? -k / 2 : (k + 1) / 2,
      ).find(free);
      if (by === undefined) continue;
      slots.push(s.along(side, at, a, b, box(-1, back, -1, FOOT_HEIGHT)));
      springs.push(
        s.along(side, at, a - 1, b + 1, box(face, inner, 0, high)),
        s.along(side, at, middle + by - SPRING.hook / 2, middle + by + SPRING.hook / 2, hook),
      );
    }
  }
  const solid = s.union([s.cut(flatLid(s, d), slots), ...springs]);
  const lid = asPart(solid, restOf(s, d, m, [bin, ...within], solid));
  return {
    bin,
    lid,
    ...(springs.length === 0 && {
      note: "The lid does not click: nothing is free below a stacking lip for its arms. It only lies in the lip.",
    }),
  };
}

/** A magnet in each corner of the bin and of the lid. */
export function magnetLid(
  s: Shapes,
  d: Design,
  m: BinSize,
  bin: Manifold,
  within: readonly Manifold[],
): Held {
  const r = d.magnetDiameter / 2;
  const around = r + AROUND;
  const from = insetAt(FOOT, 0) + 0.8 + r;
  const { x0, x1, y0, y1 } = m.outer;
  const flat = flatLid(s, d);
  if (Math.min(x1 - x0, y1 - y0) < 2 * (from + around) + 1)
    return {
      bin,
      lid: asPart(flat, restOf(s, d, m, [bin, ...within], flat)),
      note: "The bin is too small for magnets in its corners.",
    };
  const top = m.body - 0.1;
  const deep = Math.min(d.magnetDepth, top - m.floor - 1);
  const inLid = Math.min(d.magnetDepth, FOOT_HEIGHT + d.lidThickness - 0.6);
  const [posts, holes, lidPosts, lidHoles]: Manifold[][] = [[], [], [], []];
  for (const [x, sx] of [
    [x0, 1],
    [x1, -1],
  ] as const)
    for (const [y, sy] of [
      [y0, 1],
      [y1, -1],
    ] as const) {
      const [cx, cy] = [x + sx * from, y + sy * from];
      const corner = (by: number, z0: number, z1: number) =>
        s.box(
          {
            x0: Math.min(x, x + sx * by),
            x1: Math.max(x, x + sx * by),
            y0: Math.min(y, y + sy * by),
            y1: Math.max(y, y + sy * by),
          },
          z0,
          z1,
        );
      const low = top - deep - 1;
      // A slope below it that prints without supports.
      posts?.push(
        s.k.Manifold.hull([
          s.cylinder(cx, cy, low, top, around),
          corner(from, low, top),
          corner(1, low - from - around, top),
        ]),
      );
      holes?.push(s.cylinder(cx, cy, top - deep, top + 1, r));
      lidPosts?.push(s.cylinder(cx, cy, 0, FOOT_HEIGHT + OVER, around));
      lidHoles?.push(s.cylinder(cx, cy, -OVER, inLid, r));
    }
  const inside = s.slab(m.outer, BIN_RADIUS, m.floor - OVER, top);
  const added = s.union(posts ?? []).intersect(inside);
  const foot = s.loft(m.outer, BIN_RADIUS, FOOT);
  return {
    bin: s.cut(bin.add(added), holes ?? []),
    added,
    lid: asPart(s.cut(flat.add(s.union(lidPosts ?? []).intersect(foot)), lidHoles ?? []), m.body),
  };
}

/** A lid that swings up at the back, on a pin of filament. */
export function hingedLid(
  s: Shapes,
  d: Design,
  m: BinSize,
  bin: Manifold,
  within: readonly Manifold[],
): Held {
  const { r } = HINGE;
  const play = Math.max(0.1, d.lidClearance);
  const top = m.body + FOOT_HEIGHT + d.lidThickness;
  const axis = top - r;
  const [from, to] = [m.outer.x0 + BIN_RADIUS + 1, m.outer.x1 - BIN_RADIUS - 1];
  const count = Math.max(3, 2 * Math.floor((to - from) / HINGE.long / 2) + 1);
  const long = (to - from) / count;
  const loose = flatLid(s, d);
  if (long < HINGE.least)
    return {
      bin,
      lid: asPart(loose, restOf(s, d, m, [bin, ...within], loose)),
      note: "The bin is too narrow for a hinge.",
    };
  const flat = loose.translate([0, 0, m.body]);
  // Seen from the side: how far from the outside of the back wall, and how high.
  const along = (a: number, b: number, profile: Vec2[]) =>
    s.along("back", m.outer.y1, a, b, profile);
  const box = (a: number, b: number, near: number, far: number, z0: number, z1: number) =>
    along(a, b, [
      [near, z0],
      [far, z0],
      [far, z1],
      [near, z1],
    ]);
  const round = (a: number, b: number, radius: number) =>
    along(
      a,
      b,
      Array.from({ length: 48 }, (_, i): Vec2 => {
        const t = (i * Math.PI) / 24;
        return [r + radius * Math.cos(t), axis + radius * Math.sin(t)];
      }),
    );
  const onBin: Manifold[] = [];
  const offBin: Manifold[] = [];
  const onLid: Manifold[] = [];
  // Nothing of the lid but the knuckles is behind the axis: it would swing into the bin.
  const offLid = [box(m.outer.x0 - 1, m.outer.x1 + 1, -1, r, m.body - 1, top + 1)];
  for (let i = 0; i < count; i++) {
    const [a, b] = [from + i * long, from + (i + 1) * long];
    if (i % 2 === 0) {
      onBin.push(
        round(a, b, r),
        along(a, b, [
          [0, m.body + 0.5 - 2 * r],
          [2 * r, m.body + 0.5],
          [2 * r, axis],
          [0, axis],
        ]),
      );
      offLid.push(box(a - play, b + play, -1, 2 * r + play, m.body - 1, top + 1));
    } else {
      const [c, e] = [a + play, b - play];
      onLid.push(round(c, e, r), box(c, e, r, 2 * r + 3, axis - r, top));
      offBin.push(box(a, b, -1, 2 * r + play, axis - r - play, top + 1));
    }
  }
  // Open at the right end only, so that the pin cannot leave at the left.
  const hole = (radius: number) => round(from + 1, m.outer.x1 + 1, radius);
  const added = s.union(onBin);
  return {
    bin: s.cut(bin, offBin).add(added).subtract(hole(HINGE.bin)),
    added,
    lid: asPart(s.cut(flat, offLid).add(s.union(onLid)).subtract(hole(HINGE.lid)), 0),
  };
}
