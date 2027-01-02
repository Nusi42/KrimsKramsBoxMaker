// A design as a value: defaults, the check of anything that comes from
// outside (a link, a file, the browser's storage), and the text of a link.
import { isKeptPicture } from "../kit/print/picture.ts";
import { SPOOL_LIMITS } from "../kit/print/colour.ts";
import { MARK_KEYS, markChanges, markField, type Mark } from "./marks.ts";
import { ELEMENT_KEYS, elementChanges, elementField, type Element } from "./elements.ts";
import {
  defaultsOf,
  FIELD_KEYS,
  KINDS,
  fieldOf,
  type Design,
  type Field,
  type FieldKey,
  type Turns,
} from "./fields.ts";
import { BODY_COLOUR, SECOND_COLOUR } from "./spec.ts";
import { isChanging } from "../kit/print/spool.ts";
import { STEPS } from "./steps.ts";
import { isFormat } from "../kit/work/saved.ts";
import { colourIn, coloursIn, cycleIn, finishIn, metresIn, nameIn } from "../kit/work/filaments.ts";
import { numberIn, oneOf, record, textIn, yes } from "../kit/work/read.ts";

export type { Design } from "./fields.ts";

/**
 * The number of the format that files, links and the stored work are written
 * in. It goes up when what is already written would mean something else; a new
 * setting alone does not raise it. See docs/design-file.md.
 */
export const FORMAT = STEPS.length + 1;

export const defaults: Design = Object.freeze({
  kind: "bin",
  ...defaultsOf(FIELD_KEYS, fieldOf),
}) as Design;

/** At most this many entries in a list: enough for every divider and cell there can be. */
const MAX_LIST = 2000;
const MAX_MARKS = 200;
/** A filament of one colour; the length counts once it has more. */
export const PLAIN: Turns = { cycle: [], metres: 5 };
/** How our files say filaments: colours in small letters only, names without spaces around them. */
const FORM = { capitals: false, trimmed: true } as const;
/** A picture is kept as the page made it: small, and never an address elsewhere. */
const MAX_PICTURE = 3_000_000;

/** The value a field may hold that is nearest to `raw`; its default when nothing fits. */
function accept(field: Field, raw: unknown): unknown {
  switch (field.type) {
    case "number": {
      const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
      const within = numberIn(n, [field.min, field.max], field.default);
      // Counts and grid units come in steps; lengths and some others are free.
      return field.unit === "length" || field.free
        ? within
        : Math.round(within / field.step) * field.step;
    }
    case "bool":
      return yes(raw, field.default);
    case "choice":
      return oneOf<unknown>(
        field.options.map((o) => o.value),
        raw,
        field.default,
      );
    case "text":
      return textIn(raw, field.max, field.default);
    case "lengths":
      if (!Array.isArray(raw)) return field.default;
      return raw
        .filter((n): n is number => typeof n === "number" && n > 0 && Number.isFinite(n))
        .slice(0, MAX_LIST)
        .sort((a, b) => a - b);
    case "set":
      if (!Array.isArray(raw)) return field.default;
      return raw
        .filter((s): s is string => typeof s === "string" && /^(?:[a-z]?\d+\.\d+|[xy]\d+)$/.test(s))
        .slice(0, MAX_LIST);
    case "colour":
      return colourIn(raw, FORM) ?? field.default;
    case "colours":
      return Array.isArray(raw) ? coloursIn(raw, FORM).slice(0, SPOOL_LIMITS.most) : field.default;
    case "names": {
      if (!Array.isArray(raw)) return field.default;
      const names = raw.slice(0, SPOOL_LIMITS.most).map((n) => nameIn(n, FORM));
      while (names.at(-1) === "") names.pop();
      return names;
    }
    case "finishes": {
      if (!Array.isArray(raw)) return field.default;
      const all = raw.slice(0, SPOOL_LIMITS.most).map((f) => finishIn(f));
      while (all.at(-1) === "matt") all.pop();
      return all;
    }
    case "spools": {
      if (!Array.isArray(raw)) return field.default;
      const all = raw.slice(0, SPOOL_LIMITS.most).map(toTurns);
      while (all.length > 0 && !isChanging(all.at(-1))) all.pop();
      return all;
    }
    case "filament":
      return typeof raw === "number" &&
        Number.isInteger(raw) &&
        raw >= 0 &&
        raw <= SPOOL_LIMITS.most
        ? raw
        : field.default;
    case "picture":
      return isKeptPicture(raw, MAX_PICTURE) ? raw : field.default;
    case "marks":
      return Array.isArray(raw) ? raw.slice(0, MAX_MARKS).map(toMark) : field.default;
    case "elements":
      return Array.isArray(raw) ? raw.slice(0, MAX_MARKS).map(toElement) : field.default;
  }
}

/** The filaments there are to choose from: a part and what is set off on it have one in any case. */
export const filamentsOf = (
  d: Design,
): { name: string; colour: string; cycle: readonly string[] }[] =>
  Array.from({ length: Math.max(2, d.filaments.length) }, (_, i) => ({
    name: d.filamentNames[i] ?? "",
    colour: d.filaments[i] ?? (i === 0 ? BODY_COLOUR : SECOND_COLOUR),
    cycle: d.filamentSpools[i]?.cycle ?? [],
  }));

/** The number of the filament of a mark, as `filamentsOf` counts from 0; -1 for a colour of its own. */
export function filamentOf(m: Mark, d: Design): number {
  if (m.filament > 0) return m.filament <= filamentsOf(d).length ? m.filament - 1 : 1;
  return m.colour === "" ? 1 : filamentsOf(d).findIndex((f) => f.colour === m.colour);
}

/** What a spool has that changes its colour, from anything. */
function toTurns(raw: unknown): Turns {
  const { cycle, metres } = record(raw);
  const colours = cycleIn(cycle, FORM);
  // A spool of one colour has no length that counts.
  return colours.length === 0 ? PLAIN : { cycle: colours, metres: metresIn(metres, PLAIN.metres) };
}

/** The values of one table from anything: unknown keys dropped, each within its limits. */
function acceptAll<K extends string>(
  raw: unknown,
  keys: readonly K[],
  fieldOf: (key: K) => Field,
): Record<string, unknown> {
  const from = record(raw);
  return Object.fromEntries(
    keys.map((k) => {
      const field = fieldOf(k);
      return [k, k in from ? accept(field, from[k]) : field.default];
    }),
  );
}

/** A text or picture from anything. */
export const toMark = (raw: unknown): Mark => acceptAll(raw, MARK_KEYS, markField) as Mark;

/** A wall, ledge or scoop from anything. */
export const toElement = (raw: unknown): Element =>
  acceptAll(raw, ELEMENT_KEYS, elementField) as Element;

/** A design from anything. */
export function toDesign(raw: unknown): Design {
  const { kind } = record(raw);
  return {
    kind: KINDS.find((k) => k.value === kind)?.value ?? defaults.kind,
    ...acceptAll(raw, FIELD_KEYS, fieldOf),
  } as Design;
}

/** Whether a value came through `accept` as it was; a link has its numbers as text. */
const kept = (field: Field, raw: unknown, to: unknown): boolean =>
  field.type === "number"
    ? Math.abs(Number(raw) - Number(to)) < 1e-6
    : JSON.stringify(raw) === JSON.stringify(to);

function lostOf<K extends string>(
  raw: unknown,
  keys: readonly K[],
  field: (key: K) => Field,
): string[] {
  return Object.entries(record(raw)).flatMap(([name, value]) => {
    const key = keys.find((k) => k === name);
    if (key === undefined) return [name.slice(0, 40)];
    const f = field(key);
    if (f.type !== "marks" && f.type !== "elements")
      return kept(f, value, accept(f, value)) ? [] : [f.label];
    if (!Array.isArray(value)) return [f.label];
    const each =
      f.type === "marks"
        ? (one: unknown) => lostOf(one, MARK_KEYS, markField)
        : (one: unknown) => lostOf(one, ELEMENT_KEYS, elementField);
    return [...(value.length > MAX_MARKS ? [f.label] : []), ...value.flatMap(each)];
  });
}

/**
 * What `toDesign` cannot take over as it is: settings and choices this version
 * does not know, by their key, and values out of their limits, by their label.
 */
export function lostIn(raw: unknown): string[] {
  const { kind, ...rest } = record(raw);
  const known = kind === undefined || KINDS.some((k) => k.value === kind);
  return [
    ...new Set([
      ...(known ? [] : [(typeof kind === "string" ? kind : "kind").slice(0, 40)]),
      ...lostOf(rest, FIELD_KEYS, fieldOf),
    ]),
  ];
}

/** Only what differs from the defaults: short links, and files that say what was chosen. */
export function changes(d: Design): Record<string, unknown> {
  const out: Record<string, unknown> = { kind: d.kind };
  for (const key of FIELD_KEYS) {
    if (JSON.stringify(d[key]) === JSON.stringify(defaults[key])) continue;
    out[key] =
      key === "marks"
        ? d.marks.map(markChanges)
        : key === "elements"
          ? d.elements.map(elementChanges)
          : d[key];
  }
  return out;
}

/**
 * The design as the part of a link after `#`, readable: `kind=bin&width=3`.
 * Pictures are left out: they are far too long for a link.
 */
export function toHash(d: Design): string {
  const q = new URLSearchParams();
  const marks = d.marks.filter((m) => m.kind !== "picture");
  for (const [key, value] of Object.entries(changes({ ...d, marks }))) {
    if (["marks", "elements", "filamentNames", "filamentSpools"].includes(key))
      q.set(key, JSON.stringify(value));
    else q.set(key, Array.isArray(value) ? value.join(" ") : String(value));
  }
  return q.toString();
}

/** The entries of a link, not checked yet; undefined when it holds no design. */
function rawHash(hash: string): Record<string, unknown> | undefined {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  if (!q.has("kind")) return undefined;
  return Object.fromEntries(
    [...q].map(([name, text]) => {
      const key = FIELD_KEYS.find((k) => k === name);
      return [name, key === undefined ? text : fromText(key, text)];
    }),
  );
}

/**
 * The design of a link with what is lost, see `lostIn`; undefined when the link
 * holds none. A link without a `format` is of the first one; later ones have to
 * name theirs. Throws, in words for the user, when a newer format wrote it or
 * the format is none.
 */
export function openHash(hash: string): { design: Design; lost: string[] } | undefined {
  const raw = rawHash(hash);
  if (!raw) return undefined;
  const { format: named = "1", ...rest } = raw;
  const format = Number(named);
  if (!isFormat(format)) throw new Error("This link holds no design of this program.");
  if (format > FORMAT) throw new Error("This link needs a newer version of this program.");
  const now = STEPS.slice(format - 1).reduce((raw, step) => step(raw), rest);
  return { design: toDesign(now), lost: lostIn(now) };
}

function fromText(key: FieldKey, text: string): unknown {
  switch (fieldOf(key).type) {
    case "bool":
      return text === "true";
    case "lengths":
      return text.split(" ").filter(Boolean).map(Number);
    case "set":
    case "colours":
    case "finishes":
      return text.split(" ").filter(Boolean);
    case "marks":
    case "elements":
    case "names":
    case "spools":
      try {
        return JSON.parse(text);
      } catch {
        return undefined;
      }
    case "filament":
      return Number(text);
    case "number":
    case "choice":
    case "text":
    case "picture":
    case "colour":
      return text;
  }
}
