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
/** The arms that snap in: how thick, how far under the lip, and the shortest one. */
const ARM = { thick: 1, under: 0.6, tip: 0.4, step: 6, least: 10, most: 60, bend: 0.9 };
/** Around a magnet. */
const AROUND = 1.2;
/** The hinge: its knuckles, and the hole for a pin of 1.75 mm filament. */
const HINGE = { r: 2.2, lid: 1, bin: 0.95, long: 12, least: 5 };

/** A flat lid the right way up, its foot from z = 0. */
function flatLid(s: Shapes, d: Design): Manifold {
  const outer = footprint(d);
  const inner = inset(outer, insetAt(FOOT, 0) + RIM);
  return s
    .loft(outer, BIN_RADIUS, FOOT)
    .add(s.slab(outer, BIN_RADIUS, FOOT_HEIGHT, FOOT_HEIGHT + d.lidThickness))
    .subtract(s.slab(inner, 1, -OVER, FOOT_HEIGHT));
}

/** Upside down: the smooth top lies on the bed and nothing hangs over. */
const asPart = (lid: Manifold): Part => ({ name: "lid", solid: lid.rotate([180, 0, 0]) });

export function dropInLid(s: Shapes, d: Design): Part {
  if (d.lid !== "stackable") return asPart(flatLid(s, d));
  const outer = footprint(d);
  const plate = FOOT_HEIGHT + d.lidThickness;
  const units = unitsOf(d);
  const top = s.slab(outer, BIN_RADIUS, FOOT_HEIGHT, plate + SOCKET_HEIGHT);
  const foot = s.loft(outer, BIN_RADIUS, FOOT);
  return { name: "lid", solid: s.cut(foot.add(top), sockets(s, units.x, units.y, plate)) };
}

/** What a lid changes on its bin, and the lid. */
export interface Held {
  bin: Manifold;
  lid: Part;
  note?: string;
}

/** Arms on the lid that snap under the lip, wherever the bin leaves them room. */
export function clickLid(s: Shapes, d: Design, m: BinSize, bin: Manifold): Held {
  const play = d.lidClearance;
  const under = Math.min(ARM.under, m.rim - d.wall - 0.2);
  const face = m.rim + play;
  const z = -LIP_SUPPORT - under - play;
  const end = z - ARM.tip - under - play - 0.4;
  const profile: Vec2[] = [
    [face + ARM.thick, FOOT_HEIGHT + OVER],
    [face, FOOT_HEIGHT + OVER],
    [face, -LIP_SUPPORT],
    [m.rim - under, z],
    [m.rim - under, z - ARM.tip],
    [face + 0.4, end],
    [face + ARM.thick, end],
  ];
  const back = face + ARM.thick + ARM.bend;
  const arms: Manifold[] = [];
  const slots: Manifold[] = [];
  for (const side of under > 0.25 ? SIDES : []) {
    const across = side === "front" || side === "back";
    const [low, high] = across ? [m.outer.x0, m.outer.x1] : [m.outer.y0, m.outer.y1];
    const at = { front: m.outer.y0, back: m.outer.y1, left: m.outer.x0, right: m.outer.x1 }[side];
    const count = Math.floor(Math.min(ARM.most, (high - low) * 0.6) / ARM.step);
    const first = (low + high - count * ARM.step) / 2;
    /** Where the bin has nothing in the way of an arm and of its bending. */
    const free = Array.from({ length: count }, (_, i) => {
      const from = first + i * ARM.step;
      const room = s.along(side, at, from, from + ARM.step, [
        [face, m.body + end - 0.3],
        [back, m.body + end - 0.3],
        [back, m.body - OVER],
        [face, m.body - OVER],
      ]);
      return room.intersect(bin).volume() < 0.01;
    });
    for (let i = 0; i < count; i++) {
      if (!free[i]) continue;
      let to = i;
      while (free[to]) to++;
      const [a, b] = [first + i * ARM.step + 0.5, first + to * ARM.step - 0.5];
      i = to;
      if (b - a < ARM.least) continue;
      arms.push(s.along(side, at, a, b, profile));
      slots.push(
        s.along(side, at, a - 0.8, b + 0.8, [
          [-1, -1],
          [back, -1],
          [back, FOOT_HEIGHT],
          [-1, FOOT_HEIGHT],
        ]),
      );
    }
  }
  const lid = asPart(s.union([s.cut(flatLid(s, d), slots), ...arms]));
  return {
    bin,
    lid,
    ...(arms.length === 0 && {
      note: "The lid does not click: nothing is free below a stacking lip for its arms. It only lies in the lip.",
    }),
  };
}

/** A magnet in each corner of the bin and of the lid. */
export function magnetLid(s: Shapes, d: Design, m: BinSize, bin: Manifold): Held {
  const r = d.magnetDiameter / 2;
  const around = r + AROUND;
  const from = insetAt(FOOT, 0) + 0.8 + r;
  const { x0, x1, y0, y1 } = m.outer;
  const flat = flatLid(s, d);
  if (Math.min(x1 - x0, y1 - y0) < 2 * (from + around) + 1)
    return { bin, lid: asPart(flat), note: "The bin is too small for magnets in its corners." };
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
  const foot = s.loft(m.outer, BIN_RADIUS, FOOT);
  return {
    bin: s.cut(bin.add(s.union(posts ?? []).intersect(inside)), holes ?? []),
    lid: asPart(s.cut(flat.add(s.union(lidPosts ?? []).intersect(foot)), lidHoles ?? [])),
  };
}

/** A lid that swings up at the back, on a pin of filament. */
export function hingedLid(s: Shapes, d: Design, m: BinSize, bin: Manifold): Held {
  const { r } = HINGE;
  const play = Math.max(0.1, d.lidClearance);
  const top = m.body + FOOT_HEIGHT + d.lidThickness;
  const axis = top - r;
  const [from, to] = [m.outer.x0 + BIN_RADIUS + 1, m.outer.x1 - BIN_RADIUS - 1];
  const count = Math.max(3, 2 * Math.floor((to - from) / HINGE.long / 2) + 1);
  const long = (to - from) / count;
  const flat = flatLid(s, d).translate([0, 0, m.body]);
  if (long < HINGE.least)
    return {
      bin,
      lid: asPart(flat),
      note: "The bin is too narrow for a hinge.",
    };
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
  return {
    bin: s.cut(bin, offBin).add(s.union(onBin)).subtract(hole(HINGE.bin)),
    lid: asPart(s.cut(flat, offLid).add(s.union(onLid)).subtract(hole(HINGE.lid))),
  };
}
