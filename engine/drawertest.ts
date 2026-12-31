// A quick print of a drawer plan before the real one: only a few layers of what decides
// whether all of it fits. The outer edge of the baseplate, the outline of every bin with its
// dividers or holes, and a strip as long as the bins are high.
import type { Bed } from "../kit/print/printers.ts";
import { fitsBed } from "../kit/print/plates.ts";
import { buildBaseplate } from "./baseplate.ts";
import { binSize, buildBin } from "./bin.ts";
import type { Extras } from "./decor.ts";
import type { Design } from "./design.ts";
import type { Part } from "./parts.ts";
import {
  centred,
  inset,
  type Box2,
  type CrossSection,
  type Manifold,
  type Shapes,
} from "./shapes.ts";
import { GAP, LAYER } from "./spec.ts";
import { wallPlan } from "./walls.ts";

/** How high the outlines are: enough to be lifted off the bed in one piece. */
const FLAT = 3 * LAYER;
/** How wide the plate's edge is. */
const RIM = 10;
/** At a rounded joint pieces as long as this are as high as the plate, to show its curve. */
const CURVED = 15;
/** The strip for the height. */
const GAUGE = { wide: 12, thick: 6 * LAYER };
/** The outline of a block that has nothing in it. */
const LINE = 1.6;

/** Without what is inside it. */
const filled = (s: Shapes, flat: CrossSection): CrossSection =>
  s.k.CrossSection.union(
    flat
      .toPolygons()
      .map((ring) => new s.k.CrossSection([ring]))
      .filter((ring) => !ring.isEmpty()),
  );

const boundsOf = (flat: CrossSection): Box2 => {
  const { min, max } = flat.bounds();
  return { x0: min[0], y0: min[1], x1: max[0], y1: max[1] };
};

/** In equal pieces that fit on the bed, to be laid against each other. */
function inPieces(
  s: Shapes,
  name: string,
  solid: Manifold,
  along: "x" | "y",
  bed: Bed | undefined,
): Part[] {
  if (solid.isEmpty()) return [];
  const { min, max } = solid.boundingBox();
  const [from, to] = along === "x" ? [min[0], max[0]] : [min[1], max[1]];
  const across = along === "x" ? max[1] - min[1] : max[0] - min[0];
  const fits = (count: number) => !bed || fitsBed((to - from) / count, across, bed);
  let count = 1;
  while (count < 50 && !fits(count)) count++;
  return Array.from({ length: count }, (_, i): Part => {
    const [a, b] = [i, i + 1].map((n) => from + ((to - from) * n) / count) as [number, number];
    const box =
      along === "x"
        ? { x0: a, x1: b, y0: min[1] - 1, y1: max[1] + 1 }
        : { x0: min[0] - 1, x1: max[0] + 1, y0: a, y1: b };
    return {
      name: count === 1 ? name : `${name}-${i + 1}`,
      solid: count === 1 ? solid : solid.intersect(s.box(box, -1, max[2] + 1)),
    };
  }).filter((p) => !p.solid.isEmpty());
}

/** The edge of the plate as four strips; where the drawer is rounded, short pieces of its full height. */
function edge(s: Shapes, plate: Design, bed: Bed | undefined): Part[] {
  const whole = buildBaseplate(s, { ...plate, split: false, stackPlates: false })[0]?.solid;
  if (!whole) return [];
  const below = filled(s, whole.slice(FLAT / 2));
  const inner = below.offset(-RIM, "Miter", 2);
  const high = whole.boundingBox().max[2];
  const ring = inner.isEmpty()
    ? whole
    : whole.subtract(inner.extrude(high + 2).translate([0, 0, -1]));
  const flat = ring.trimByPlane([0, 0, -1], -FLAT);
  const o = boundsOf(whole.project());
  const [cx, cy] = [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2];
  const curved = plate.coveRadius > 0;
  const around = (x: number, y: number): Box2 => {
    const half = (at: number, low: number, high: number) =>
      at === low ? [0, CURVED] : at === high ? [CURVED, 0] : [CURVED / 2, CURVED / 2];
    const [left = 0, right = 0] = half(x, o.x0, o.x1);
    const [front = 0, back = 0] = half(y, o.y0, o.y1);
    return { x0: x - left - 1, x1: x + right + 1, y0: y - front - 1, y1: y + back + 1 };
  };
  const { coveLeft: l, coveRight: r, coveFront: f, coveBack: b } = plate;
  const spots: [there: boolean, x: number, y: number][] = [
    [l || f, o.x0, o.y0],
    [r || f, o.x1, o.y0],
    [l || b, o.x0, o.y1],
    [r || b, o.x1, o.y1],
    [f, cx, o.y0],
    [b, cx, o.y1],
    [l, o.x0, cy],
    [r, o.x1, cy],
  ];
  const tall = curved
    ? spots.flatMap(([there, x, y]) =>
        there ? [ring.intersect(s.box(around(x, y), -1, high + 1))] : [],
      )
    : [];
  const all = s.union([flat, ...tall]);
  if (inner.isEmpty()) return inPieces(s, "edge", all, "x", bed);
  const mid = boundsOf(inner);
  const far = { x0: o.x0 - 1, x1: o.x1 + 1, y0: o.y0 - 1, y1: o.y1 + 1 };
  const cut = (box: Partial<Box2>) => all.intersect(s.box({ ...far, ...box }, -1, high + 1));
  const between = { y0: mid.y0, y1: mid.y1 };
  return [
    ...inPieces(s, "edge-front", cut({ y1: mid.y0 }), "x", bed),
    ...inPieces(s, "edge-back", cut({ y0: mid.y1 }), "x", bed),
    ...inPieces(s, "edge-left", cut({ ...between, x1: cx }), "y", bed),
    ...inPieces(s, "edge-right", cut({ ...between, x0: cx }), "y", bed),
  ];
}

/** A bin as it is cut through: its walls and dividers, or the block with its holes. */
export function outlineOf(s: Shapes, d: Design, extras: Extras = {}): Manifold {
  const open = d.interior === "compartments";
  const plain: Design = {
    ...d,
    wallPattern: "none",
    lid: "none",
    label: "none",
    scoop: false,
    ...(open && { marks: [], elements: [] }),
  };
  const m = binSize(plain);
  // Compartments a little above the floor, below any grip in the walls; a block below its top.
  const from = open
    ? m.floor + d.floorEdge + 0.5
    : Math.max(m.floor, m.roof - d.fillDrop) - LAYER * 5;
  const whole = buildBin(s, plain, extras).parts[0]?.solid;
  let flat = whole?.slice(Math.min(from, m.body - 0.1));
  if (!flat || flat.isEmpty()) return s.empty();
  if (!open && flat.numContour() === 1) flat = flat.subtract(flat.offset(-LINE, "Miter", 2));
  return flat.extrude(FLAT);
}

/** Walls from above: a line for each that stands, and one around their cells that holds them. */
export function linesOf(s: Shapes, d: Design): Manifold {
  const { cols, rows, step, stretches } = wallPlan(d);
  const around = inset(centred(cols * step, rows * step), GAP / 2);
  const half = d.panel / 2;
  const lines = stretches
    .filter((w) => w.stands)
    .map(({ upright, at, from, to }) => {
      const [across, long] = [
        [at - half, at + half],
        [from - half, to + half],
      ];
      const [[x0 = 0, x1 = 0], [y0 = 0, y1 = 0]] = upright ? [across, long] : [long, across];
      return s.rect({ x0, x1, y0, y1 });
    });
  // From the outermost walls to the line around them.
  const { xs, ys } = wallPlan(d);
  const ends = new Set(
    stretches
      .filter((w) => w.stands)
      .flatMap((w) => [w.from, w.to].map((to) => (w.upright ? [w.at, to] : [to, w.at]).join())),
  );
  const spokes = [...ends].flatMap((end) => {
    const [x = 0, y = 0] = end.split(",").map(Number);
    const own = { x0: x - half, x1: x + half, y0: y - half, y1: y + half };
    return [
      ...(x === xs[0] ? [{ ...own, x0: around.x0 }] : []),
      ...(x === xs.at(-1) ? [{ ...own, x1: around.x1 }] : []),
      ...(y === ys[0] ? [{ ...own, y0: around.y0 }] : []),
      ...(y === ys.at(-1) ? [{ ...own, y1: around.y1 }] : []),
    ].map((box) => s.rect(box));
  });
  const ring = s.rect(around).subtract(s.rect(inset(around, LINE)));
  return s.k.CrossSection.union([ring, ...spokes, ...lines]).extrude(FLAT);
}

/** Cut into as few pieces as fit on the bed; what falls apart there is a part of its own. */
function inTiles(s: Shapes, name: string, solid: Manifold, bed: Bed | undefined): Part[] {
  const { min, max } = solid.boundingBox();
  const [wide, deep] = [max[0] - min[0], max[1] - min[1]];
  const counts = Array.from({ length: 20 * 20 }, (_, i) => [1 + (i % 20), 1 + Math.floor(i / 20)])
    .sort(([a = 1, b = 1], [c = 1, e = 1]) => a * b - c * e)
    .find(([a = 1, b = 1]) => !bed || fitsBed(wide / a, deep / b, bed));
  const [nx = 1, ny = 1] = counts ?? [20, 20];
  const pieces =
    nx * ny === 1
      ? [solid]
      : Array.from({ length: nx * ny }, (_, i) => {
          const [c, r] = [i % nx, Math.floor(i / nx)];
          const box = {
            x0: min[0] + (wide * c) / nx,
            x1: min[0] + (wide * (c + 1)) / nx,
            y0: min[1] + (deep * r) / ny,
            y1: min[1] + (deep * (r + 1)) / ny,
          };
          return solid.intersect(s.box(box, -1, FLAT + 1));
        }).flatMap((tile) => tile.decompose());
  return pieces.map((piece, i) => ({
    name: pieces.length === 1 ? name : `${name}-${i + 1}`,
    solid: piece,
  }));
}

/**
 * All of it for a drawer: `bins` in any order, each as often as it is there, and `high` is
 * how far the highest of them reaches up, 0 without any.
 */
export function buildDrawerTest(
  s: Shapes,
  o: {
    plate: Design;
    bins: readonly { design: Design; name: string; count: number; extras: Extras }[];
    high: number;
    bed: Bed | undefined;
  },
): Part[] {
  const strip = s.box({ x0: 0, x1: o.high, y0: 0, y1: GAUGE.wide }, 0, GAUGE.thick);
  return [
    ...edge(s, o.plate, o.bed),
    ...o.bins.flatMap(({ design, name, count, extras }) => {
      if (design.kind === "walls") {
        const lines = linesOf(s, design);
        return Array.from({ length: count }, (_, i) =>
          inTiles(s, count === 1 ? name : `${name}-${i + 1}`, lines, o.bed),
        ).flat();
      }
      const solid = outlineOf(s, design, extras);
      return Array.from({ length: count }, (_, i): Part => ({
        name: count === 1 ? name : `${name}-${i + 1}`,
        solid,
      }));
    }),
    ...(o.high > 0 ? inPieces(s, "height", strip, "x", o.bed) : []),
  ];
}
