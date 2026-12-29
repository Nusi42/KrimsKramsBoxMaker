// Openings for walls and floors: a rectangle is tiled, and every tile is
// shrunk by half a bar. All tiles are convex, so shrinking and cropping are
// the same cut along a straight line. Only numbers in here, no kernel.
import { boxPolygon, ccw, signedArea, type Box2, type Vec2 } from "./shapes.ts";
import type { Design, Pattern } from "./fields.ts";

export interface PatternOptions {
  /** The size of an opening. */
  cell: number;
  /** The bar left between two openings. */
  rib: number;
  /** Cut openings off at the border instead of leaving them out. */
  crop: boolean;
  /** No opening may touch these. */
  avoid?: readonly Box2[];
}

/** What a design says of its openings; walls, floors and cabinet have the same. */
export const optionsOf = (d: Design): PatternOptions => ({
  cell: d.patternCell,
  rib: d.patternRib,
  crop: d.patternCrop,
});

/** An opening smaller than this in mm² prints as a blob. */
const MIN_AREA = 0.8;
/** More tiles than this make neither a wall nor a file anyone can use. */
const MAX_TILES = 6000;

/** The part of a convex polygon on the left of the line through `p` along `dir`. */
function clip(poly: readonly Vec2[], p: Vec2, dir: Vec2): Vec2[] {
  const side = ([x, y]: Vec2) => dir[0] * (y - p[1]) - dir[1] * (x - p[0]);
  return poly.flatMap((a, i) => {
    const b = poly[(i + 1) % poly.length] ?? a;
    const sa = side(a);
    const sb = side(b);
    const out: Vec2[] = sa >= 0 ? [a] : [];
    if (sa > 0 !== sb > 0 && sa !== sb) {
      const t = sa / (sa - sb);
      out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
    return out;
  });
}

/** A convex polygon with every edge moved inwards; empty when nothing is left. */
export function shrink(poly: readonly Vec2[], by: number): Vec2[] {
  const p = ccw([...poly]);
  return p.reduce<Vec2[]>((left, a, i) => {
    const b = p[(i + 1) % p.length] ?? a;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-9 || left.length === 0) return left;
    return clip(left, [a[0] - (dy / len) * by, a[1] + (dx / len) * by], [dx, dy]);
  }, p);
}

const inBox = (poly: readonly Vec2[], b: Box2): Vec2[] => {
  const corners = boxPolygon(b);
  return corners.reduce<Vec2[]>(
    (left, a, i) => {
      const c = corners[(i + 1) % 4] ?? a;
      return clip(left, a, [c[0] - a[0], c[1] - a[1]]);
    },
    [...poly],
  );
};

const touches = (poly: readonly Vec2[], b: Box2): boolean =>
  poly.length > 0 &&
  Math.max(...poly.map((p) => p[0])) > b.x0 &&
  Math.min(...poly.map((p) => p[0])) < b.x1 &&
  Math.max(...poly.map((p) => p[1])) > b.y0 &&
  Math.min(...poly.map((p) => p[1])) < b.y1;

const regular = (n: number, r: number, turn: number): Vec2[] =>
  Array.from({ length: n }, (_, i): Vec2 => {
    const a = turn + (i * 2 * Math.PI) / n;
    return [r * Math.cos(a), r * Math.sin(a)];
  });

/** A tiling: the tiles of one step, and the two steps that repeat them. */
interface Tiling {
  tiles: Vec2[][];
  stepX: number;
  stepY: number;
  /** Every other row is moved sideways by this. */
  shift: number;
}

/** `pitch` is the size of a tile: an opening and one bar. */
function tiling(kind: Exclude<Pattern, "none" | "voronoi">, pitch: number, height: number): Tiling {
  const half = pitch / 2;
  switch (kind) {
    case "honeycomb": {
      // A corner on top: a wall prints it without supports.
      const r = pitch / Math.sqrt(3);
      return { tiles: [regular(6, r, Math.PI / 2)], stepX: pitch, stepY: 1.5 * r, shift: half };
    }
    case "circles":
      return {
        tiles: [regular(32, half, 0)],
        stepX: pitch,
        stepY: (pitch * Math.sqrt(3)) / 2,
        shift: half,
      };
    case "squares":
      return {
        tiles: [regular(4, half * Math.SQRT2, Math.PI / 4)],
        stepX: pitch,
        stepY: pitch,
        shift: 0,
      };
    case "diamonds":
      return {
        tiles: [regular(4, half * Math.SQRT2, 0)],
        stepX: pitch * Math.SQRT2,
        stepY: half * Math.SQRT2,
        shift: half * Math.SQRT2,
      };
    case "bricks":
      return {
        tiles: [boxPolygon({ x0: -pitch, x1: pitch, y0: -half, y1: half })],
        stepX: 2 * pitch,
        stepY: pitch,
        shift: pitch,
      };
    case "slats":
      return {
        tiles: [boxPolygon({ x0: -half, x1: half, y0: -height / 2, y1: height / 2 })],
        stepX: pitch,
        stepY: height,
        shift: 0,
      };
    case "triangles":
    case "star": {
      // Triangles pointing up and down in turn. The star lattice cuts each
      // into three from its middle.
      const side = pitch * Math.sqrt(3);
      const h = side * (Math.sqrt(3) / 2);
      const up: Vec2[] = [
        [-side / 2, -h / 2],
        [side / 2, -h / 2],
        [0, h / 2],
      ];
      const down: Vec2[] = [
        [0, h / 2],
        [side / 2, -h / 2],
        [side, h / 2],
      ];
      const whole = [up, down].map((t) => t.map(([x, y]): Vec2 => [x - side / 4, y]));
      const thirds = whole.flatMap((t) => {
        const middle: Vec2 = [
          t.reduce((s, p) => s + p[0], 0) / 3,
          t.reduce((s, p) => s + p[1], 0) / 3,
        ];
        return t.map((a, i): Vec2[] => [a, t[(i + 1) % 3] ?? a, middle]);
      });
      return { tiles: kind === "star" ? thirds : whole, stepX: side, stepY: h, shift: side / 2 };
    }
  }
}

/** The cells of a jittered grid of points: random to look at, the same every time. */
function voronoi(b: Box2, pitch: number): Vec2[][] {
  let seed = 42;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648 - 0.5;
  };
  const nx = Math.ceil((b.x1 - b.x0) / pitch) + 2;
  const ny = Math.ceil((b.y1 - b.y0) / pitch) + 2;
  if (nx * ny > MAX_TILES) return [];
  const points = Array.from({ length: ny }, (_, j) =>
    Array.from({ length: nx }, (_, i): Vec2 => [
      b.x0 + (i - 0.5 + 0.75 * random()) * pitch,
      b.y0 + (j - 0.5 + 0.75 * random()) * pitch,
    ]),
  );
  const outer = boxPolygon({
    x0: b.x0 - 2 * pitch,
    x1: b.x1 + 2 * pitch,
    y0: b.y0 - 2 * pitch,
    y1: b.y1 + 2 * pitch,
  });
  return points.flatMap((row, j) =>
    row.map((p, i) => {
      // Two rings of neighbours bound a cell whatever the jitter does.
      let cell = outer;
      for (let y = j - 2; y <= j + 2; y++) {
        for (let x = i - 2; x <= i + 2; x++) {
          const q = points[y]?.[x];
          if (!q || q === p) continue;
          const middle: Vec2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          cell = clip(cell, middle, [p[1] - q[1], q[0] - p[0]]);
        }
      }
      return cell;
    }),
  );
}

/** The openings of a pattern in a rectangle, as convex polygons that do not touch. */
export function openings(kind: Pattern, b: Box2, o: PatternOptions): Vec2[][] {
  const width = b.x1 - b.x0;
  const height = b.y1 - b.y0;
  if (kind === "none" || width <= 0 || height <= 0) return [];
  const pitch = o.cell + o.rib;
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  // Openings are shrunk by half a bar, so tiles may stand out by as much.
  const eps = 1e-6;
  const keep = (tile: Vec2[]): Vec2[][] => {
    const opening = shrink(tile, o.rib / 2);
    const cut = inBox(opening, b);
    const whole = Math.abs(signedArea(cut) - signedArea(opening)) < eps * pitch * pitch;
    if (cut.length < 3 || (!whole && !o.crop) || signedArea(cut) / 2 < MIN_AREA) return [];
    return o.avoid?.some((a) => touches(cut, a)) ? [] : [cut];
  };
  if (kind === "voronoi") return voronoi(b, pitch).flatMap(keep);

  const t = tiling(kind, pitch, height + o.rib);
  const nx = Math.ceil(width / t.stepX / 2) + 1;
  const ny = Math.ceil(height / t.stepY / 2) + 1;
  if (4 * nx * ny * t.tiles.length > MAX_TILES) return [];
  const laid = (dx: number, dy: number) => {
    const out: Vec2[][] = [];
    for (let j = -ny; j <= ny; j++) {
      const shift = j % 2 === 0 ? 0 : t.shift;
      for (let i = -nx; i <= nx; i++) {
        for (const tile of t.tiles) {
          out.push(
            ...keep(
              tile.map(([x, y]): Vec2 => [
                x + cx + dx + i * t.stepX + shift,
                y + cy + dy + j * t.stepY,
              ]),
            ),
          );
        }
      }
    }
    return out;
  };
  // A tile in the middle, or a bar: whichever opens more.
  const tries = [0, t.stepX / 2].flatMap((dx) => [0, t.stepY / 2].map((dy) => laid(dx, dy)));
  const area = (polys: Vec2[][]) => polys.reduce((sum, p) => sum + signedArea(p), 0);
  return tries.reduce((best, next) => (area(next) > area(best) + eps ? next : best));
}
