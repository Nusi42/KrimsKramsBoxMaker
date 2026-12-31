// What a design is made of: solids with names, laid out side by side.
import type { Bed } from "../kit/print/printers.ts";
import { moveRegions, type Region, type Vec3 } from "./regions.ts";
import type { Manifold } from "./shapes.ts";

export interface Part {
  /** Names the part in the list and in the exported files. */
  name: string;
  solid: Manifold;
  /** Belongs exactly where it is on the part before it, such as the letters on a label. */
  inPlace?: boolean;
  /** The same solid where it belongs when everything is put together. */
  home?: Manifold;
  /** What its places belong to, for the solid as it is and for `home`. */
  regions?: readonly Region[];
  homeRegions?: readonly Region[];
  /** The way the layers grow in `home`, where that is not upwards. */
  homeGrew?: Vec3;
  /** The same for the solid as it is shown. */
  grew?: Vec3;
  /** As `#rrggbb`; without one it is the first filament, or the second when in place. */
  colour?: string;
}

/** Each part with those that lie in place on it. */
export function grouped<T extends { inPlace?: boolean }>(parts: readonly T[]): T[][] {
  const groups: T[][] = [];
  for (const part of parts) {
    if (part.inPlace) groups.at(-1)?.push(part);
    else groups.push([part]);
  }
  return groups;
}

/** Equal ones once, each with how many there are. */
export function counted<T>(
  all: readonly T[],
  keyOf: (one: T) => string,
): { one: T; count: number }[] {
  const found = new Map<string, { one: T; count: number }>();
  for (const one of all) {
    const key = keyOf(one);
    const known = found.get(key);
    if (known) known.count++;
    else found.set(key, { one, count: 1 });
  }
  return [...found.values()];
}

/** Gives names that differ: different things called the same are told apart by a letter. */
export function distinctNames(): (name: string) => string {
  const used = new Map<string, number>();
  return (name) => {
    const nth = (used.get(name) ?? 0) + 1;
    used.set(name, nth);
    return nth === 1 ? name : `${name}-${nth <= 26 ? String.fromCharCode(96 + nth) : nth}`;
  };
}

/** Room between two parts on the bed. */
const SPACING = 8;

/** Whether something of this size has room on the bed, turned by a quarter if need be. */
export const fitsBed = (wide: number, deep: number, { bedWidth, bedDepth }: Bed): boolean =>
  (wide <= bedWidth + 0.01 && deep <= bedDepth + 0.01) ||
  (wide <= bedDepth + 0.01 && deep <= bedWidth + 0.01);

/**
 * The parts next to each other in rows, all standing on z = 0, around 0, 0: about square,
 * or as wide as the bed, if it is known and they all have room on it only like that.
 */
export function layOut(parts: readonly Part[], bed?: Bed): Part[] {
  const sized = grouped(parts).flatMap((group) => {
    const first = group[0];
    if (!first || first.solid.isEmpty()) return [];
    const { min, max } = first.solid.boundingBox();
    return [{ group, min, wide: max[0] - min[0], deep: max[1] - min[1] }];
  });
  // Rows about as wide as everything together is deep.
  const area = sized.reduce((sum, g) => sum + (g.wide + SPACING) * (g.deep + SPACING), 0);
  const widest = Math.max(0, ...sized.map((g) => g.wide));
  const rows = (most: number) => {
    const limit = Math.max(widest, most);
    let x = 0;
    let y = 0;
    let rowDepth = 0;
    const placed = sized.map((g) => {
      if (x > 0 && x + g.wide > limit) {
        x = 0;
        y += rowDepth + SPACING;
        rowDepth = 0;
      }
      const at = { x, y };
      x += g.wide + SPACING;
      rowDepth = Math.max(rowDepth, g.deep);
      return { ...g, at };
    });
    const right = Math.max(0, ...placed.map((g) => g.at.x + g.wide));
    const back = Math.max(0, ...placed.map((g) => g.at.y + g.deep));
    return { placed, right, back };
  };
  const square = rows(Math.sqrt(area) * 1.3);
  const across = bed && rows(bed.bedWidth);
  const onBed = across && across.right <= bed.bedWidth && across.back <= bed.bedDepth;
  const { placed, right, back } =
    onBed && (square.right > bed.bedWidth || square.back > bed.bedDepth) ? across : square;
  return placed.flatMap(({ group, min, at }) => {
    const by: Vec3 = [at.x - min[0] - right / 2, at.y - min[1] - back / 2, -min[2]];
    return group.map((part) => ({
      ...part,
      solid: part.solid.translate([...by]),
      regions: moveRegions(part.regions, by),
    }));
  });
}
