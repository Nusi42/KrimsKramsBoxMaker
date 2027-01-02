// Where a design names filaments: what becomes of them is the kit's (kit/work/filaments.ts).
import { usualFilaments } from "../kit/print/colour.ts";
import { AS_OBJECT, newIn, type Filament, type Holder, type Use } from "../kit/work/filaments.ts";
import { defaults, filamentOf, filamentsOf, PLAIN, type Design } from "../engine/design.ts";
import { applies } from "../engine/fields.ts";
import type { Mark } from "../engine/marks.ts";
import { BODY_COLOUR } from "../engine/spec.ts";

/** What the group "Filaments in the printer" says. */
export type Filaments = Pick<
  Design,
  "material" | "filaments" | "filamentNames" | "filamentFinishes" | "filamentSpools"
>;
export const filamentsIn = (d: Filaments): Filaments => ({
  ...{ material: d.material, filaments: d.filaments, filamentNames: d.filamentNames },
  ...{ filamentFinishes: d.filamentFinishes, filamentSpools: d.filamentSpools },
});

/** One of this colour, for a design that has `before` already. */
export const made = (colour: string, before = 1): Filament => ({
  // What is there keeps the colour it is shown in while the list is empty.
  ...{ name: "", colour: before === 0 ? BODY_COLOUR : colour, finish: "matt", ...PLAIN },
});
/** The list to begin with, for a dark or a light page. */
export const usualList = (dark: boolean): readonly Filament[] =>
  usualFilaments(dark).map((colour) => made(colour));

/**
 * Whether a setting is as the page begins with, where the engine's defaults say something else;
 * undefined for all others. A design that came without material and filaments changes none.
 */
export const USUAL_MATERIAL = "petg";
export const isUsual = (key: string, d: Design): boolean | undefined =>
  d.filaments.length === 0 && d.material === defaults.material
    ? undefined
    : key === "material"
      ? d.material === USUAL_MATERIAL
      : key === "filaments"
        ? [true, false].some((dark) => {
            const usual = usualList(dark).map((f) => f.colour);
            return JSON.stringify(usual) === JSON.stringify(d.filaments);
          })
        : undefined;

const listOf = (d: Design): Filament[] =>
  d.filaments.map((colour, i) => ({
    ...{ name: d.filamentNames[i] ?? "", colour },
    ...{ finish: d.filamentFinishes[i] ?? "matt", ...(d.filamentSpools[i] ?? PLAIN) },
  }));
/** The same as the four settings of a design, which are beside each other there. */
export const asSettings = (list: readonly Filament[]): Omit<Filaments, "material"> => {
  /** As `toDesign` has it: without what says nothing at the end. */
  const short = <T>(all: readonly T[], says: (one: T) => boolean) =>
    all.slice(0, all.findLastIndex(says) + 1);
  return {
    filaments: list.map((f) => f.colour),
    filamentNames: short(
      list.map((f) => f.name),
      (name) => name !== "",
    ),
    filamentFinishes: short(
      list.map((f) => f.finish),
      (finish) => finish !== "matt",
    ),
    filamentSpools: short(
      list.map(({ cycle, metres }) => ({ cycle, metres })),
      ({ cycle }) => cycle.length > 1,
    ),
  };
};

/** How something looks that is no part of its own any more, so that it is still seen. */
const CUT = { engraved: "engraved", inlay: "engraved", raised: "raised", part: "raised" } as const;
const isOwn = (style: string) => style === "inlay" || style === "part";
const isSplit = (m: Mark) => m.kind === "picture" && m.convert === "colours";

/** Whether something in this look and filament is no part of its own but one with the object. */
const isOneWith = (style: string, filament: number) =>
  !isOwn(style) || (style === "part" && filament === 1);
/** Whether two designs are printed alike: the number of what is no part of its own means nothing. */
export const samePrint = (a: Design, b: Design): boolean => {
  const label = (d: Design): Partial<Record<"labelStyle" | "labelFilament", unknown>> => {
    const { labelStyle: style, labelFilament: filament } = d;
    if (!applies("labelStyle", d)) return { labelStyle: "", labelFilament: 0 };
    // A plate has its text in one filament with it, where there is no other.
    if (style === "plate") return { labelFilament: d.filaments.length < 2 ? 1 : filament };
    return isOneWith(style, filament) ? { labelStyle: CUT[style], labelFilament: 0 } : {};
  };
  const mark = (m: Mark, d: Design): Mark =>
    isOneWith(m.style, filamentOf(m, d) + 1) && !isSplit(m)
      ? { ...m, style: CUT[m.style], filament: 0, colour: "" }
      : m;
  const told = (d: Design) =>
    JSON.stringify({ ...d, ...label(d), marks: d.marks.map((m) => mark(m, d)) });
  return told(a) === told(b);
};

type To = (use: Use) => Use;
/** The place of a use afterwards, and whether its look stays; undefined where nothing changed. */
function asked(to: To, at: number, style: string): { at: number; own: boolean } | undefined {
  const flush = style === "inlay";
  const after = to({ at, flush });
  if (after.at === at && (after.flush ?? false) === flush) return undefined;
  const place = after.at === AS_OBJECT ? 0 : after.at;
  return { at: place, own: place > 0 };
}
function markIn(m: Mark, d: Design, to: To): Mark {
  // The usual number of what is no part of its own means nothing.
  if (!isOwn(m.style) && !isSplit(m) && m.filament === 0 && m.colour === "") return m;
  const at = filamentOf(m, d);
  // A colour of its own that is in no list, or those of a picture.
  if (at < 0) return m;
  // What a picture in several colours is made of is chosen anew.
  const after = asked(to, at, isSplit(m) ? "" : m.style);
  if (!after) return m;
  const style = after.own || isSplit(m) ? m.style : CUT[m.style];
  return { ...m, filament: after.at + 1, colour: "", style };
}
function labelIn(d: Design, to: To): Partial<Design> {
  // Also of a label that is not shown now.
  if (!isOwn(d.labelStyle) && d.labelStyle !== "plate" && d.labelFilament === 0) return {};
  const after = asked(to, (d.labelFilament || 2) - 1, d.labelStyle);
  if (!after) return {};
  const { labelStyle } = d;
  return {
    labelFilament: after.at + 1,
    labelStyle: after.own || labelStyle === "plate" ? labelStyle : CUT[labelStyle],
  };
}
const inOneColour = (m: Mark): Mark =>
  isOwn(m.style) || isSplit(m)
    ? { ...m, style: CUT[m.style], convert: isSplit(m) ? "shape" : m.convert }
    : m;

/** The bin is always in the first filament. */
export const HOLDER: Holder<Design, Filament> = {
  list: listOf,
  put: (d, list, to) => {
    to({ at: 0, object: true });
    const changed = JSON.stringify(list) !== JSON.stringify(listOf(d));
    const marks = d.marks.map((m) => markIn(m, d, to));
    // One colour is no longer a picture in several.
    const single = list.length < 2 && d.filaments.length > 1;
    return {
      ...d,
      ...labelIn(d, to),
      ...(changed && asSettings(list)),
      marks: single ? marks.map((m) => (isSplit(m) ? inOneColour(m) : m)) : marks,
    };
  },
  one: (d) => ({
    ...d,
    marks: d.marks.map(inOneColour),
    ...(d.labelStyle === "plate" ? {} : { labelStyle: CUT[d.labelStyle] }),
  }),
};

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
  // Without a list there are still two colours.
  const at = d.filaments.length === 0 && several ? 1 : newIn(HOLDER, d, { several });
  return at === AS_OBJECT ? { style: "raised", filament: 0 } : { style: "part", filament: at + 1 };
}

/** For the style of a drawing of it: `--part` is what it is printed in, if that is known. */
export const inPart = (d: Design | undefined): string | undefined =>
  d?.filaments[0] === undefined ? undefined : `--part: ${d.filaments[0]}`;
