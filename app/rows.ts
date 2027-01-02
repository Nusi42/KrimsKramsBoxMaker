// How the settings of a table lie on the page: one row for each, with its
// explanation behind a button, or one drawing for the same thing on every side.
import { materialHelp } from "../kit/ui/rows.ts";
import type { Field, FieldKey } from "../engine/fields.ts";
import type { ElementKey } from "../engine/elements.ts";
import type { MarkKey } from "../engine/marks.ts";
import * as kit from "../kit/ui/controls.ts";
import { h } from "./dom.ts";
import { t } from "./lang.ts";
import type { Control, Values } from "./inputs.ts";
import { HELD, heldBy } from "./layout.ts";
import { GRID_KEYS } from "./plan-model.ts";
import type { Design } from "../engine/design.ts";
import { formatLength } from "../kit/print/lengths.ts";
import { isLimited, usedInstead } from "../engine/used.ts";

type AnyKey = FieldKey | MarkKey | ElementKey;
type Place =
  | "top"
  | "left"
  | "right"
  | "bottom"
  | "middle"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right";

/** What is said of the grid of feet or clamps in the drawer plan. */
export const GRID_HELP =
  "Automatic takes the full grid where it fits and the half grid where it is needed. Choose a finer one for what you want to move later.";

/** Explanations that stay in sight: without them nobody would know what to do. */
const SHOWN = new Set<AnyKey>([
  "openWalls",
  "wallsTurned",
  "plateCells",
  "splitAt",
  "floorsOut",
  "labelText",
  "text",
  "holeColumns",
  "patternDepth",
]);

/** Settings that share a row, laid out like the bin from above with its front at the bottom. */
const SIDES: Partial<Record<AnyKey, [row: string, at: Place]>> = {
  patternFront: ["On these walls", "bottom"],
  patternBack: ["On these walls", "top"],
  patternLeft: ["On these walls", "left"],
  patternRight: ["On these walls", "right"],
  patternDividers: ["On these walls", "middle"],
  cutFront: ["Finger cutouts", "bottom"],
  cutBack: ["Finger cutouts", "top"],
  cutLeft: ["Finger cutouts", "left"],
  cutRight: ["Finger cutouts", "right"],
  cutDividers: ["Finger cutouts", "middle"],
  gripFront: ["Handle holes", "bottom"],
  gripBack: ["Handle holes", "top"],
  gripLeft: ["Handle holes", "left"],
  gripRight: ["Handle holes", "right"],
  coveFront: ["Sides with the joint", "bottom"],
  coveBack: ["Sides with the joint", "top"],
  coveLeft: ["Sides with the joint", "left"],
  coveRight: ["Sides with the joint", "right"],
  cornerBackLeft: ["At these corners", "top-left"],
  cornerBackRight: ["At these corners", "top-right"],
  cornerFrontLeft: ["At these corners", "bottom-left"],
  cornerFrontRight: ["At these corners", "bottom-right"],
  cropLeft: ["Cut off (%)", "left"],
  cropRight: ["Cut off (%)", "right"],
  cropTop: ["Cut off (%)", "top"],
  cropBottom: ["Cut off (%)", "bottom"],
};
/** What is written on their bars; the short ones have no room for it. */
const WORDS: Partial<Record<Place, string>> = { top: "back", bottom: "front", middle: "dividers" };

const WIDE = new Set<Field["type"]>(["colours", "set", "text"]);
/** What is no single control has no `label` element, only its name. */
const MANY = new Set<Field["type"]>(["colours", "set"]);

export interface Row<K> {
  element: HTMLElement;
  /** Shows what applies, with its value, and hides itself when nothing does. */
  show: (v: Values, applies: (key: K) => boolean) => void;
}

/** A button that opens an explanation below its row. */
export function explained(name: string, text: string, id: string) {
  const { mark, more } = kit.explained(t(text), id, t("Help: {0}", t(name)));
  return { button: mark, more };
}

function single<K extends AnyKey>(key: K, field: Field, id: string, c: Control): Row<K> {
  const help = field.help;
  const shown = SHOWN.has(key);
  /** Of a design, a control below may rule it out. */
  const mine = id === `field-${key}` && key in HELD ? (key as FieldKey) : undefined;
  const follows = GRID_KEYS.find((k) => id === `field-${k}`);
  const material = id === "field-material";
  const explains = help !== undefined || mine !== undefined || follows !== undefined || material;
  // What every program says about it, in the page's language already.
  const { button, more } = explained(
    field.label,
    material ? materialHelp(t) : (help ?? ""),
    `${id}-help`,
  );
  if (shown) more.hidden = false;
  const label =
    MANY.has(field.type) || c.control.matches("[role=radiogroup]")
      ? h("span", {}, field.label)
      : h("label", { for: id }, field.label);
  /** What is used of a number that is cut off; its line is always there. */
  const limited = id === `field-${key}` && isLimited(key) ? key : undefined;
  const really = (limited ?? follows) && h("output", { class: "used", for: id });
  const element = h(
    "div",
    {
      class: `row ${field.type}${WIDE.has(field.type) || material ? " wide" : ""}`,
      "data-key": id.startsWith("field-") ? key : id,
    },
    h("div", { class: "name" }, label, ...(!explains || shown ? [] : [button])),
    c.control,
    ...(really ? [really] : []),
    ...(explains ? [more] : []),
  );
  /** Disables the control and says why, or takes that back. */
  const hold = (setting: FieldKey, v: Values): Values => {
    const design = v.of as unknown as Design;
    const held = heldBy(setting, design, v.inPlan === true);
    const off = held !== undefined;
    for (const e of [c.control, ...c.control.querySelectorAll("*")])
      if ("disabled" in e) (e as HTMLInputElement).disabled = off;
    element.classList.toggle("blocked", off);
    const text = held?.why ?? help ?? "";
    button.hidden = text === "";
    if (text === "") more.hidden = true;
    more.textContent = button.title = text === "" ? "" : t(text);
    return held ? { ...v, of: { ...v.of, [setting]: held.value(design) } } : v;
  };
  return {
    element,
    show: (v, applies) => {
      element.hidden = !applies(key);
      if (element.hidden) return;
      c.fill(mine ? hold(mine, v) : v);
      if (follows && really) {
        const now = field.type === "choice" && field.options.find((o) => o.value === v.of[key]);
        really.hidden = v.inPlan !== true;
        really.textContent = v.automatic && now ? t(now.label) : "";
        more.textContent = button.title = t(v.inPlan ? GRID_HELP : (help ?? ""));
        button.hidden = !v.inPlan && help === undefined;
        if (button.hidden) more.hidden = true;
      }
      if (!limited || !really) return;
      const used = usedInstead(limited, v.of as unknown as Design);
      const length = field.type === "number" && field.unit === "length";
      really.textContent =
        used === undefined
          ? ""
          : length
            ? `${formatLength(used, v.unit)} ${v.unit}`
            : String(Number(used.toFixed(2)));
    },
  };
}

function around<K extends AnyKey>(
  name: string,
  all: { key: K; field: Field; id: string; at: Place; c: Control }[],
): Row<K> {
  const unit = h("span", { class: "unit", "aria-hidden": "true" });
  const help = all.map((a) => a.field.help).find((t) => t !== undefined);
  const { button, more } = explained(name, help ?? "", `${all[0]?.id ?? ""}-help`);
  for (const { field, at, c } of all) {
    c.control.classList.add("side", at);
    const input = c.control.matches("input") ? c.control : c.control.querySelector("input");
    input?.setAttribute("aria-label", t(field.label));
    input?.setAttribute("title", t(field.label));
    const word = WORDS[at];
    if (word !== undefined) input?.setAttribute("data-word", t(word));
  }
  const lengths = all.some((a) => a.field.type === "number" && a.field.unit === "length");
  const element = h(
    "div",
    {
      class: "row sides",
      "data-key": all[0]?.id.startsWith("field-") ? all[0].key : (all[0]?.id ?? ""),
    },
    h("div", { class: "name" }, h("span", {}, name), ...(help === undefined ? [] : [button])),
    h(
      "div",
      { class: `around ${all[0]?.field.type ?? ""}`, role: "group", "aria-label": name },
      ...all.map((a) => a.c.control),
      ...(lengths ? [unit] : []),
    ),
    ...(help === undefined ? [] : [more]),
  );
  return {
    element,
    show: (v, applies) => {
      const there = all.filter(({ key, c }) => {
        c.control.hidden = !applies(key);
        return !c.control.hidden;
      });
      element.hidden = there.length === 0;
      unit.textContent = v.unit;
      for (const { c } of there) c.fill(v);
    },
  };
}

/** The rows of these settings, in their order. */
export function rowsOf<K extends AnyKey>(
  keys: readonly K[],
  fieldOf: (key: K) => Field,
  prefix: string,
  make: (key: K, field: Field, id: string) => Control,
): Row<K>[] {
  const one = (key: K) => {
    const field = fieldOf(key);
    const id = `${prefix}-${key}`;
    return { key, field, id, c: make(key, field, id) };
  };
  const done = new Set<string>();
  return keys.flatMap((key) => {
    const [name] = SIDES[key] ?? [];
    if (name === undefined) {
      const { field, id, c } = one(key);
      return [single(key, field, id, c)];
    }
    if (done.has(name)) return [];
    done.add(name);
    const all = keys.flatMap((k) => {
      const [row, at] = SIDES[k] ?? [];
      return row === name && at !== undefined ? [{ ...one(k), at }] : [];
    });
    return [around(name, all)];
  });
}
