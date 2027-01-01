// The filaments a design brings, those it begins with, and in which of them something new is.
import { usualFilaments, standsOutFrom } from "../kit/print/colour.ts";
import { filamentsOf, type Design } from "../engine/design.ts";

/** What the group "Filaments in the printer" says. */
export type Filaments = Pick<
  Design,
  "material" | "filaments" | "filamentNames" | "filamentFinishes" | "filamentSpools"
>;
export const filamentsIn = (d: Filaments): Filaments => ({
  ...{ material: d.material, filaments: d.filaments, filamentNames: d.filamentNames },
  ...{ filamentFinishes: d.filamentFinishes, filamentSpools: d.filamentSpools },
});
/** The list of a first visit, for a dark or a light page. */
export const usualList = (dark: boolean): Omit<Filaments, "material"> => ({
  ...{ filaments: usualFilaments(dark), filamentNames: [], filamentFinishes: [] },
  filamentSpools: [],
});
/** Whether nobody has touched this list, not even a name. */
export const isUsual = (d: Filaments, dark: boolean): boolean => {
  const { material: _, ...list } = filamentsIn(d);
  return JSON.stringify(list) === JSON.stringify(usualList(dark));
};
export const sameFilaments = (a: Filaments, b: Filaments): boolean =>
  JSON.stringify(filamentsIn(a)) === JSON.stringify(filamentsIn(b));

/** The filaments there are to choose from; only one where somebody has just one. */
export const toChoose = (d: Design): ReturnType<typeof filamentsOf> =>
  d.filaments.length === 1 ? filamentsOf(d).slice(0, 1) : filamentsOf(d);

/**
 * How a new text, picture or label begins: raised, so that it is seen in any filament, and in one
 * of its own where the printer changes them by itself. The number counts from 1.
 */
export function beginsIn(
  d: Design,
  several: boolean,
): { style: "raised" | "part"; filament: number } {
  const all = toChoose(d);
  if (!several || all.length < 2) return { style: "raised", filament: 0 };
  const spools = all.map((f) => ({ ...f, metres: 1 }));
  const body = all[0]?.cycle.length ? [...all[0].cycle] : [all[0]?.colour ?? ""];
  return { style: "part", filament: standsOutFrom(spools, body) + 1 };
}

/** The whole design in one filament. What was flush is engraved, so that it is still seen. */
export function inOneFilament(d: Design): Design {
  const cut = {
    engraved: "engraved",
    inlay: "engraved",
    raised: "raised",
    part: "raised",
  } as const;
  return {
    ...d,
    labelStyle: d.labelStyle === "plate" ? "plate" : cut[d.labelStyle],
    marks: d.marks.map((m) => ({
      ...{ ...m, style: cut[m.style] },
      convert: m.kind === "picture" && m.convert === "colours" ? "shape" : m.convert,
    })),
  };
}

/** For the style of a drawing of it: `--part` is what it is printed in, if that is known. */
export const inPart = (d: Design | undefined): string | undefined =>
  d?.filaments[0] === undefined ? undefined : `--part: ${d.filaments[0]}`;
