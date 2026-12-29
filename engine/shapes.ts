// The few solids everything is made of, on top of the Manifold kernel.
import type { CrossSection, Manifold, ManifoldToplevel, Mat4, Vec2 } from "manifold-3d";
import type { Ring } from "./spec.ts";

export type { CrossSection, Manifold, Vec2 } from "manifold-3d";
export type Kernel = ManifoldToplevel;

/** Straight pieces per quarter of a rounded corner. */
const CORNER_STEPS = 12;
/** The smallest radius of a "sharp" corner, so every ring has the same points. */
const SHARP = 0.02;
/** How far a cut reaches past the surface it opens. */
export const OVER = 0.05;

/** The sides of a box seen from above; the front is towards -y. */
export const SIDES = ["front", "back", "left", "right"] as const;
export type Side = (typeof SIDES)[number];

/** An axis-aligned rectangle. */
export interface Box2 {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export const centred = (w: number, d: number): Box2 => ({
  x0: -w / 2,
  x1: w / 2,
  y0: -d / 2,
  y1: d / 2,
});

/** A rectangle with every side moved inwards, or outwards when `by` is negative. */
export const inset = (b: Box2, by: number): Box2 => ({
  x0: b.x0 + by,
  x1: b.x1 - by,
  y0: b.y0 + by,
  y1: b.y1 - by,
});

export const boxPolygon = (b: Box2): Vec2[] => [
  [b.x0, b.y0],
  [b.x1, b.y0],
  [b.x1, b.y1],
  [b.x0, b.y1],
];

/** The outline of a rectangle with rounded corners, counter-clockwise. */
export function roundedRect(b: Box2, radius: number): Vec2[] {
  const r = Math.max(SHARP, Math.min(radius, (b.x1 - b.x0) / 2 - SHARP, (b.y1 - b.y0) / 2 - SHARP));
  const corners: [number, number][] = [
    [b.x1 - r, b.y1 - r],
    [b.x0 + r, b.y1 - r],
    [b.x0 + r, b.y0 + r],
    [b.x1 - r, b.y0 + r],
  ];
  return corners.flatMap(([cx, cy], q) =>
    Array.from({ length: CORNER_STEPS + 1 }, (_, i): Vec2 => {
      const a = ((q + i / CORNER_STEPS) * Math.PI) / 2;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    }),
  );
}

/** The inset of a profile at height `z`; its ends go on straight. */
export function insetAt(rings: readonly Ring[], z: number): number {
  const first = rings[0];
  const last = rings.at(-1);
  if (!first || !last) throw new Error("a profile without rings");
  if (z <= first.z) return first.inset;
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1];
    const b = rings[i];
    if (a && b && z <= b.z) {
      return b.z === a.z ? b.inset : a.inset + ((b.inset - a.inset) * (z - a.z)) / (b.z - a.z);
    }
  }
  return last.inset;
}

/** The part of a profile between two heights. */
export function clipRings(rings: readonly Ring[], from: number, to: number): Ring[] {
  return [
    { z: from, inset: insetAt(rings, from) },
    ...rings.filter((r) => r.z > from && r.z < to),
    { z: to, inset: insetAt(rings, to) },
  ];
}

/**
 * A ledge against a wall, as distances from it and heights: `thick` at its
 * front, with a slope of 45° below that prints without supports.
 */
export const ledgeProfile = (deep: number, top: number, thick: number): Vec2[] => [
  [-OVER, top],
  [deep, top],
  [deep, top - thick],
  [-OVER, top - thick - deep - OVER],
];

/** The curve of a scoop from the floor up to the wall it ends at, both as for `ledgeProfile`. */
export const scoopArc = (r: number, wall: number, floor: number): Vec2[] =>
  Array.from({ length: 25 }, (_, i): Vec2 => {
    const a = Math.PI * 1.5 - (i / 24) * (Math.PI / 2);
    return [wall + r + r * Math.cos(a), floor + r + r * Math.sin(a)];
  });

export class Shapes {
  readonly k: Kernel;

  constructor(kernel: Kernel) {
    this.k = kernel;
  }

  empty(): Manifold {
    return this.k.Manifold.union([]);
  }

  union(parts: readonly Manifold[]): Manifold {
    return this.k.Manifold.union(parts);
  }

  /** `from` without every one of `cuts`. */
  cut(from: Manifold, cuts: readonly Manifold[]): Manifold {
    return cuts.length === 0 ? from : from.subtract(this.union(cuts));
  }

  /**
   * The same solid at every place. The copies must not touch: they are put
   * into one mesh as they are, which is much faster than joining thousands.
   */
  copies(one: Manifold, places: readonly Vec2[]): Manifold {
    const m = one.getMesh();
    const from = m.vertProperties;
    const width = m.numProp;
    const count = from.length / width;
    const corners = m.triVerts.length;
    const vertices = new Float32Array(count * 3 * places.length);
    const triangles = new Uint32Array(corners * places.length);
    places.forEach(([x, y], n) => {
      for (let i = 0; i < count; i++)
        vertices.set(
          [(from[i * width] ?? 0) + x, (from[i * width + 1] ?? 0) + y, from[i * width + 2] ?? 0],
          (n * count + i) * 3,
        );
      for (let i = 0; i < corners; i++)
        triangles[n * corners + i] = (m.triVerts[i] ?? 0) + n * count;
    });
    const mesh = new this.k.Mesh({ numProp: 3, vertProperties: vertices, triVerts: triangles });
    mesh.merge();
    return new this.k.Manifold(mesh);
  }

  box(b: Box2, z0: number, z1: number): Manifold {
    return this.k.Manifold.cube([b.x1 - b.x0, b.y1 - b.y0, z1 - z0]).translate([b.x0, b.y0, z0]);
  }

  /**
   * A rounded rectangle drawn along a profile: the foot, the socket, the lip
   * and every compartment. One mesh, so the slopes are exact and closed.
   */
  loft(b: Box2, radius: number, rings: readonly Ring[]): Manifold {
    // A ring that repeats the one before it would only make flat triangles.
    const steps = rings.filter(
      (r, i) => r.z !== rings[i - 1]?.z || r.inset !== rings[i - 1]?.inset,
    );
    const outlines = steps.map((ring) => {
      const r = inset(b, ring.inset);
      return r.x1 - r.x0 > 3 * SHARP && r.y1 - r.y0 > 3 * SHARP
        ? roundedRect(r, radius - ring.inset)
        : undefined;
    });
    // A profile that closes on itself ends where it still has an outline.
    const layers = outlines.flatMap((outline, i) => {
      const z = steps[i]?.z;
      return outline && z !== undefined ? [{ outline, z }] : [];
    });
    return this.stack(layers);
  }

  /** Convex outlines with the same number of points, one above the other, joined into one solid. */
  stack(layers: readonly { outline: Vec2[]; z: number }[]): Manifold {
    if (layers.length < 2) return this.empty();
    const n = layers[0]?.outline.length ?? 0;
    const verts = layers.flatMap(({ outline, z }) => outline.flatMap(([x, y]) => [x, y, z]));
    const tris: number[] = [];
    const top = (layers.length - 1) * n;
    for (let j = 1; j < n - 1; j++) tris.push(0, j + 1, j, top, top + j, top + j + 1);
    for (let i = 0; i < layers.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const a = i * n + j;
        const c = i * n + ((j + 1) % n);
        tris.push(a, c, c + n, a, c + n, a + n);
      }
    }
    return new this.k.Manifold(
      new this.k.Mesh64({
        numProp: 3,
        vertProperties: new Float64Array(verts),
        triVerts: new Uint32Array(tris),
      }),
    );
  }

  /** A rounded rectangle pulled straight up. */
  slab(b: Box2, radius: number, z0: number, z1: number): Manifold {
    return this.loft(b, radius, [
      { z: z0, inset: 0 },
      { z: z1, inset: 0 },
    ]);
  }

  cylinder(
    x: number,
    y: number,
    z0: number,
    z1: number,
    r: number,
    rTop = r,
    segments = 48,
  ): Manifold {
    return this.k.Manifold.cylinder(z1 - z0, r, rTop, segments).translate([x, y, z0]);
  }

  /**
   * Turns a solid built against a wall into place. In its own coordinates x
   * runs along the wall, y up and z away from it into the box; `at` is where
   * the wall stands.
   */
  against(side: Side, at: number, solid: Manifold): Manifold {
    const m: Record<Side, Mat4> = {
      front: [1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, at, 0, 1],
      back: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, at, 0, 1],
      left: [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, at, 0, 0, 1],
      right: [0, 1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, at, 0, 0, 1],
    };
    return solid.transform(m[side]);
  }

  /**
   * Puts a solid onto the outside of a wall. In its own coordinates it is seen
   * from there: x to the right, y up and z out of the wall.
   */
  outside(side: Side, at: number, solid: Manifold): Manifold {
    const m: Record<Side, Mat4> = {
      front: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, at, 0, 1],
      back: [-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, at, 0, 1],
      left: [0, -1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, at, 0, 0, 1],
      right: [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, at, 0, 0, 1],
    };
    return solid.transform(m[side]);
  }

  /** A profile (distance from the wall, height) pulled along a wall from `from` to `to`. */
  along(side: Side, at: number, from: number, to: number, profile: Vec2[]): Manifold {
    // Extruded along z, then turned so that the extrusion runs along the wall.
    const bar = new this.k.CrossSection([ccw(profile)])
      .extrude(to - from)
      .transform([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, from, 0, 0, 1]);
    return this.against(side, at, bar);
  }

  section(polygons: Vec2[][]): CrossSection {
    return new this.k.CrossSection(polygons.map(ccw));
  }

  /** A rectangle to draw with. */
  rect(b: Box2): CrossSection {
    return this.section([boxPolygon(b)]);
  }
}

/** Twice the signed area: positive for counter-clockwise. */
export function signedArea(p: readonly Vec2[]): number {
  return p.reduce((sum, [x, y], i) => {
    const [nx, ny] = p[(i + 1) % p.length] ?? [0, 0];
    return sum + x * ny - nx * y;
  }, 0);
}

export function ccw(p: Vec2[]): Vec2[] {
  return signedArea(p) < 0 ? p.toReversed() : p;
}
