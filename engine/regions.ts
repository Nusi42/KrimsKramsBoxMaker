// Which setting a place on a part belongs to: boxes with a name, made while
// the part is built, so that a click on it can lead to what changes it.
import type { Box2 } from "./shapes.ts";

export type Vec3 = readonly [number, number, number];

/** A box, turned or not. Of several around a place, the first one means it. */
export interface Region {
  /** What it is, and which one of its kind after a colon: `mark:0`, `divider:v1.0`, `lip`. */
  name: string;
  middle: Vec3;
  /** From the middle to its sides, at right angles to each other. */
  half: readonly [Vec3, Vec3, Vec3];
}

/** Rounding must not put a face outside its own box. */
const LOOSE = 0.02;

export function boxAround(name: string, min: Vec3, max: Vec3): Region {
  const half = (a: 0 | 1 | 2) => (max[a] - min[a]) / 2 + LOOSE;
  return {
    name,
    middle: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    half: [
      [half(0), 0, 0],
      [0, half(1), 0],
      [0, 0, half(2)],
    ],
  };
}

export const standingOn = (name: string, b: Box2, z0: number, z1: number): Region =>
  boxAround(name, [b.x0, b.y0, z0], [b.x1, b.y1, z1]);

export const moveRegions = (all: readonly Region[] = [], by: Vec3): Region[] =>
  all.map((r) => ({
    ...r,
    middle: [r.middle[0] + by[0], r.middle[1] + by[1], r.middle[2] + by[2]],
  }));

/** The same for a solid that was laid on its back: turned by -90° around x. */
export const layRegionsBack = (all: readonly Region[] = []): Region[] => {
  const back = ([x, y, z]: Vec3): Vec3 => [x, z, -y];
  return all.map(({ name, middle, half: [a, b, c] }) => ({
    name,
    middle: back(middle),
    half: [back(a), back(b), back(c)],
  }));
};

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Rounded corners reach this far out of the boxes, in mm. */
const NEAR = 4;

/** What a place belongs to: the first box around it, or else the nearest one beside it. */
export function regionAt(all: readonly Region[], p: Vec3): Region | undefined {
  let best: Region | undefined;
  let least = NEAR;
  for (const region of all) {
    const { middle, half } = region;
    const from: Vec3 = [p[0] - middle[0], p[1] - middle[1], p[2] - middle[2]];
    const outside = half.map((h) => {
      const long = Math.sqrt(dot(h, h));
      return Math.max(0, Math.abs(dot(from, h)) / long - long);
    });
    const away = Math.hypot(...outside);
    if (away === 0) return region;
    if (away < least) [best, least] = [region, away];
  }
  return best;
}
