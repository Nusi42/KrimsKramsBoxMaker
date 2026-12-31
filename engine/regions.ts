// Which setting a place on a part belongs to: boxes with a name, made while
// the part is built, so that a click on it can lead to what changes it.
import type { Region, Vec3 } from "../kit/view/pick.ts";
import type { Box2 } from "./shapes.ts";

export type { Region, Vec3 };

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

/** The same for a solid that was turned by a quarter, anticlockwise from above. */
export const turnRegions = (all: readonly Region[] = []): Region[] => {
  const turn = ([x, y, z]: Vec3): Vec3 => [-y, x, z];
  return all.map(({ name, middle, half: [a, b, c] }) => ({
    name,
    middle: turn(middle),
    half: [turn(a), turn(b), turn(c)],
  }));
};

/** The same for a solid that was laid on its back: turned by -90° around x. */
export const layRegionsBack = (all: readonly Region[] = []): Region[] => {
  const back = ([x, y, z]: Vec3): Vec3 => [x, z, -y];
  return all.map(({ name, middle, half: [a, b, c] }) => ({
    name,
    middle: back(middle),
    half: [back(a), back(b), back(c)],
  }));
};
