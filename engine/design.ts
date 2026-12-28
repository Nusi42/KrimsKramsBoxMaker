// A design as a value: defaults, the check of anything that comes from
// outside (a link, a file, the browser's storage), and the text of a link.
import { FIELD_KEYS, KINDS, fieldOf, type Design, type Field, type FieldKey } from "./fields.ts";

export type { Design } from "./fields.ts";

export const defaults: Design = Object.freeze({
  kind: "bin",
  ...Object.fromEntries(FIELD_KEYS.map((k) => [k, fieldOf(k).default])),
}) as Design;

/** At most this many entries in a list: enough for every divider and cell there can be. */
const MAX_LIST = 2000;

/** The value a field may hold that is nearest to `raw`; its default when nothing fits. */
function accept(field: Field, raw: unknown): unknown {
  switch (field.type) {
    case "number": {
      const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
      if (typeof n !== "number" || !Number.isFinite(n)) return field.default;
      const within = Math.min(field.max, Math.max(field.min, n));
      // Counts and grid units come in steps; lengths are free.
      return field.unit === "length" ? within : Math.round(within / field.step) * field.step;
    }
    case "bool":
      return typeof raw === "boolean" ? raw : field.default;
    case "choice":
      return field.options.some((o) => o.value === raw) ? raw : field.default;
    case "text":
      return typeof raw === "string" ? raw.slice(0, field.max) : field.default;
    case "lengths":
      if (!Array.isArray(raw)) return field.default;
      return raw
        .filter((n): n is number => typeof n === "number" && n > 0 && Number.isFinite(n))
        .slice(0, MAX_LIST)
        .sort((a, b) => a - b);
    case "set":
      if (!Array.isArray(raw)) return field.default;
      return raw
        .filter((s): s is string => typeof s === "string" && /^[a-z]?\d+\.\d+$/.test(s))
        .slice(0, MAX_LIST);
  }
}

/** A design from anything: unknown keys dropped, every value within its limits. */
export function toDesign(raw: unknown): Design {
  const from = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const kind = KINDS.find((k) => k.value === from.kind)?.value ?? defaults.kind;
  return {
    kind,
    ...Object.fromEntries(
      FIELD_KEYS.map((k) => [k, k in from ? accept(fieldOf(k), from[k]) : fieldOf(k).default]),
    ),
  } as Design;
}

/** Only what differs from the defaults: short links, and files that say what was chosen. */
export function changes(d: Design): Record<string, unknown> {
  const out: Record<string, unknown> = { kind: d.kind };
  for (const key of FIELD_KEYS) {
    if (JSON.stringify(d[key]) !== JSON.stringify(defaults[key])) out[key] = d[key];
  }
  return out;
}

/** The design as the part of a link after `#`, readable: `kind=bin&width=3`. */
export function toHash(d: Design): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(changes(d))) {
    q.set(key, Array.isArray(value) ? value.join(" ") : String(value));
  }
  return q.toString();
}

/** The design of a link; undefined when the link holds none. */
export function fromHash(hash: string): Design | undefined {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  if (!q.has("kind")) return undefined;
  const raw: Record<string, unknown> = { kind: q.get("kind") };
  for (const key of FIELD_KEYS) {
    const text = q.get(key);
    if (text === null) continue;
    raw[key] = fromText(key, text);
  }
  return toDesign(raw);
}

function fromText(key: FieldKey, text: string): unknown {
  switch (fieldOf(key).type) {
    case "bool":
      return text === "true";
    case "lengths":
      return text.split(" ").filter(Boolean).map(Number);
    case "set":
      return text.split(" ").filter(Boolean);
    case "number":
    case "choice":
    case "text":
      return text;
  }
}
