// The drawer plan: a drawer's inside and the bins put into it. No page in here.
import { defaults, toDesign, type Design } from "../engine/design.ts";
import { drawerUnits } from "../engine/baseplate.ts";
import { FIELDS } from "../engine/fields.ts";
import { nameOf } from "../engine/files.ts";
import type { Job } from "./worker.ts";

export interface PlanItem {
  /** Its left front corner, in grid units. */
  x: number;
  y: number;
  design: Design;
}

export interface Plan {
  /** The drawer's inside, in mm. */
  width: number;
  depth: number;
  /** The radius of a rounded joint between its floor and its sides. */
  cove: number;
  /** Bins and plate may use half units. */
  half: boolean;
  items: readonly PlanItem[];
}

export const emptyPlan: Plan = { width: 336, depth: 252, cove: 0, half: false, items: [] };
const MOST_ITEMS = 400;

const record = (raw: unknown) =>
  (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;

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
});

/** The grid units that fit into the drawer. */
export const gridOf = (p: Plan): { cols: number; rows: number } => drawerUnits(plateOf(p));

const overlap = (a: PlanItem, b: PlanItem) =>
  a.x < b.x + b.design.width &&
  b.x < a.x + a.design.width &&
  a.y < b.y + b.design.depth &&
  b.y < a.y + a.design.depth;

/** The bins that stand outside the grid or in each other. */
export function misplaced(p: Plan): Set<number> {
  const { cols, rows } = gridOf(p);
  return new Set(
    p.items.flatMap((a, i) =>
      a.x + a.design.width > cols ||
      a.y + a.design.depth > rows ||
      p.items.some((b, j) => i !== j && overlap(a, b))
        ? [i]
        : [],
    ),
  );
}

/** Whether a bin of this size has a free place at x, y. */
export function isFree(
  p: Plan,
  x: number,
  y: number,
  width: number,
  depth: number,
  but?: number,
): boolean {
  const { cols, rows } = gridOf(p);
  const probe: PlanItem = { x, y, design: { ...defaults, width, depth } };
  return (
    x >= 0 &&
    y >= 0 &&
    x + width <= cols &&
    y + depth <= rows &&
    !p.items.some((b, i) => i !== but && overlap(probe, b))
  );
}

/** The first free place for a bin of this size, from the back left. */
export function freePlace(
  p: Plan,
  width: number,
  depth: number,
): { x: number; y: number } | undefined {
  const { cols, rows } = gridOf(p);
  const step = p.half ? 0.5 : 1;
  for (let y = rows - depth; y >= 0; y -= step) {
    for (let x = 0; x + width <= cols; x += step) {
      if (isFree(p, x, y, width, depth)) return { x, y };
    }
  }
  return undefined;
}

/** What has to be printed for the plan: equal bins once, with how many. */
export function printList(p: Plan): (Job & { count: number })[] {
  const groups = new Map<string, { design: Design; count: number }>();
  for (const { design } of p.items) {
    const key = JSON.stringify(design);
    const known = groups.get(key);
    if (known) known.count++;
    else groups.set(key, { design, count: 1 });
  }
  const used = new Map<string, number>();
  const bins = [...groups.values()].map(({ design, count }) => {
    const base = nameOf(design);
    const nth = (used.get(base) ?? 0) + 1;
    used.set(base, nth);
    // Bins of one size with different insides are told apart by a letter.
    const name =
      nth === 1
        ? base
        : `${base}-${String.fromCharCode(96 + Math.min(nth, 26))}${nth > 26 ? nth : ""}`;
    return { design, count, name: `${count}x-${name}` };
  });
  return [{ design: plateOf(p), count: 1, name: "1x-baseplate" }, ...bins];
}
