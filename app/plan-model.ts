// The drawer plan: a drawer's inside and the bins put into it. No page in here.
import { changes, defaults, lostIn, record, toDesign, type Design } from "../engine/design.ts";
import { reachOf, type Reach } from "../engine/base.ts";
import { drawerUnits } from "../engine/baseplate.ts";
import { FIELDS, type FieldKey } from "../engine/fields.ts";
import { nameOf } from "../engine/files.ts";
import { counted, distinctNames } from "../engine/parts.ts";
import { PITCH } from "../engine/spec.ts";
import type { DrawerPart, Job } from "./worker.ts";

export interface PlanItem {
  /** Its left front corner, in grid units. */
  x: number;
  y: number;
  design: Design;
}

/** The settings of the drawer's baseplate that the plan has under their own names. */
export const PLATE_KEYS = [
  "coveFront",
  "coveBack",
  "coveLeft",
  "coveRight",
  "bedWidth",
  "bedDepth",
  "joining",
] as const satisfies readonly FieldKey[];
type PlateSettings = Pick<Design, (typeof PLATE_KEYS)[number]>;
const plateSettings = (d: PlateSettings): PlateSettings => ({
  coveFront: d.coveFront,
  coveBack: d.coveBack,
  coveLeft: d.coveLeft,
  coveRight: d.coveRight,
  bedWidth: d.bedWidth,
  bedDepth: d.bedDepth,
  joining: d.joining,
});

export interface Plan extends PlateSettings {
  /** The drawer's inside, in mm. */
  width: number;
  depth: number;
  /** The radius of a rounded joint between its floor and its sides. */
  cove: number;
  /** Bins and plate may use half units. */
  half: boolean;
  items: readonly PlanItem[];
}

export const emptyPlan: Plan = {
  width: 336,
  depth: 252,
  cove: 0,
  half: false,
  ...plateSettings(defaults),
  items: [],
};
export const MOST_ITEMS = 400;

/** The plan with only what was chosen for its plate and bins. */
export const planChanges = (p: Plan) => ({
  width: p.width,
  depth: p.depth,
  cove: p.cove,
  half: p.half,
  ...Object.fromEntries(PLATE_KEYS.filter((k) => p[k] !== defaults[k]).map((k) => [k, p[k]])),
  items: p.items.map((i) => ({ ...i, design: changes(i.design) })),
});

/** What `toPlan` cannot take over as it is, like `lostIn`. */
export function lostInPlan(raw: unknown): string[] {
  const { items, ...rest } = record(raw);
  const plan = toPlan(raw);
  const all = Array.isArray(items) ? items.map(record) : [];
  const own = Object.entries(rest).flatMap(([key, value]) =>
    key in plan && plan[key as keyof Plan] === value ? [] : [key.slice(0, 40)],
  );
  const bins = all.flatMap(({ x, y, design, ...more }, i) => {
    const item = plan.items[i];
    if (!item) return ["Bin"];
    const placed = item.x === x && item.y === y ? [] : ["Place"];
    return [...placed, ...Object.keys(more).map((k) => k.slice(0, 40)), ...lostIn(design)];
  });
  return [...new Set([...own, ...bins])];
}

export function toPlan(raw: unknown): Plan {
  const from = record(raw);
  const length = (value: unknown, f: { min: number; max: number }, otherwise: number) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(f.max, Math.max(f.min, value))
      : otherwise;
  const items = Array.isArray(from.items) ? from.items.slice(0, MOST_ITEMS).map(record) : [];
  const place = (value: unknown) => Math.round(length(value, { min: 0, max: 200 }, 0) * 2) / 2;
  return {
    width: length(from.width, FIELDS.drawerWidth, emptyPlan.width),
    depth: length(from.depth, FIELDS.drawerDepth, emptyPlan.depth),
    cove: length(from.cove, FIELDS.coveRadius, 0),
    half: from.half === true,
    ...plateSettings(
      toDesign(Object.fromEntries(PLATE_KEYS.filter((k) => k in from).map((k) => [k, from[k]]))),
    ),
    items: items.map((i) => ({
      x: place(i.x),
      y: place(i.y),
      design: { ...toDesign(i.design), kind: "bin" },
    })),
  };
}

/** The baseplate that fills the drawer. */
export const plateOf = (p: Plan): Design => ({
  ...defaults,
  kind: "baseplate",
  fitDrawer: true,
  drawerWidth: p.width,
  drawerDepth: p.depth,
  drawerHalf: p.half,
  coveRadius: p.cove,
  ...plateSettings(p),
});

/** The grid units that fit into the drawer. */
export const planGrid = (p: Plan): { cols: number; rows: number } => drawerUnits(plateOf(p));

export type Room = ReturnType<typeof reachOf>;

/** Less than this in units is no overlap. */
const TOUCH = 1e-4;
const meet = (a: number, ra: Reach, b: number, rb: Reach) =>
  a + ra.from < b + rb.to - TOUCH && b + rb.from < a + ra.to - TOUCH;

/** Where a bin may stand along one axis: its feet in the cells, all of it in the drawer. */
const inside = (at: number, r: Reach, cells: number, drawer: number) => {
  const border = Math.max(0, (drawer / PITCH - cells) / 2);
  return (
    at + r.low >= -TOUCH &&
    at + r.high <= cells + TOUCH &&
    // A bin of whole units fills its cells and no more, whatever the border.
    at + r.from >= -border - TOUCH &&
    at + r.to <= cells + border + TOUCH
  );
};

/** The bins that stand outside the grid or in each other. */
export function misplaced(p: Plan): Set<number> {
  return new Set(p.items.flatMap((a, i) => (isFree(p, a.x, a.y, reachOf(a.design), i) ? [] : [i])));
}

/** Whether what takes up this much room is free to stand at x, y. */
export function isFree(p: Plan, x: number, y: number, room: Room, but?: number): boolean {
  const { cols, rows } = planGrid(p);
  return (
    inside(x, room.x, cols, p.width) &&
    inside(y, room.y, rows, p.depth) &&
    !p.items.some((b, i) => {
      if (i === but) return false;
      const other = reachOf(b.design);
      return meet(x, room.x, b.x, other.x) && meet(y, room.y, b.y, other.y);
    })
  );
}

/** The first free place for it, from the back left. */
export function freePlace(p: Plan, room: Room): { x: number; y: number } | undefined {
  const { cols, rows } = planGrid(p);
  const step = p.half ? 0.5 : 1;
  for (let y = rows; y >= 0; y -= step) {
    for (let x = 0; x <= cols; x += step) {
      if (isFree(p, x, y, room)) return { x, y };
    }
  }
  return undefined;
}

/** The baseplate in one piece and every bin, where they stand. */
export function drawerParts(p: Plan): DrawerPart[] {
  const { cols, rows } = planGrid(p);
  const middle = (at: number, r: Reach, cells: number) =>
    (at + (r.from + r.to) / 2 - cells / 2) * PITCH;
  return [
    { design: { ...plateOf(p), split: false }, x: 0, y: 0, colour: "--part-plate" },
    ...p.items.map(({ x, y, design }) => {
      const room = reachOf(design);
      return { design, x: middle(x, room.x, cols), y: middle(y, room.y, rows) };
    }),
  ];
}

/** What has to be printed for the plan: equal bins once, with how many. */
export function printList(p: Plan): (Job & { count: number })[] {
  // Bins of one size can have different insides.
  const named = distinctNames();
  const bins = counted(
    p.items.map((i) => i.design),
    (d) => JSON.stringify(d),
  ).map(({ one: design, count }) => ({
    design,
    count,
    name: `${count}x-${named(nameOf(design))}`,
  }));
  return [{ design: plateOf(p), count: 1, name: "1x-baseplate" }, ...bins];
}
