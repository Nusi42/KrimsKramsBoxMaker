// What a design is made of: solids with names, laid out side by side.
import type { Bed } from "../kit/print/printers.ts";
import * as plates from "../kit/print/plates.ts";
import { moveRegions, turnRegions, type Region, type Vec3 } from "./regions.ts";
import type { Manifold } from "./shapes.ts";

/** A print bed where it is shown. */
export type BedPlace = ReturnType<typeof plates.bedsOf>[number];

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
  /** The number of its filament, where one was chosen. */
  filament?: number;
  /** Its place in the list of all parts, once that is known. */
  number?: number;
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

/** Where the plates lie that hold the parts, and the parts there. */
export interface LaidOut {
  parts: (Part & { plate: number })[];
  /** None as long as the user's print bed is not known. */
  beds: BedPlace[];
}

/** The user's print bed; with `oneFilament` each filament gets one of its own. */
export type PrintBed = Bed & { oneFilament?: boolean };

/**
 * The parts next to each other, all standing on z = 0: on as few of the user's print beds
 * as it takes, or as long as those are not known about square around 0, 0.
 */
export function layOut(parts: readonly Part[], bed?: PrintBed): LaidOut {
  const groups = grouped(parts).flatMap((group) => {
    const first = group[0];
    return first && !first.solid.isEmpty() ? [{ group, box: first.solid.boundingBox() }] : [];
  });
  const layout = plates.layOut(
    groups.map(({ group, box: { min, max } }) => ({
      ...{ low: [min[0], min[1]], high: [max[0], max[1]] },
      ...(bed?.oneFilament && { sort: plates.sortOf(group.map((p) => p.filament ?? 1)) }),
    })),
    bed,
  );
  const beds = plates.bedsOf(layout);
  const out = layout.items
    .toSorted((a, b) => a.thing - b.thing)
    .flatMap((item) => {
      const [found, on] = [groups[item.thing], beds[item.plate]];
      if (!found || !on) return [];
      const { group, box } = found;
      const [x = 0, y = 0] = plates.stand(item, on).slice(12);
      const by: Vec3 = [x, y, -box.min[2]];
      return group.map((part) => ({
        ...part,
        plate: item.plate,
        solid: (item.turned ? part.solid.rotate([0, 0, 90]) : part.solid).translate([...by]),
        regions: moveRegions(item.turned ? turnRegions(part.regions) : part.regions, by),
      }));
    });
  return { parts: out, beds: bed ? beds : [] };
}
