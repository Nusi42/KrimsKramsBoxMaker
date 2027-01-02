// The drawer plan: a drawer's inside, and the bins and areas of walls put into it. No page in here.
import { fitsBed } from "../kit/print/plates.ts";
import { changes, defaults, lostIn, toDesign, type Design } from "../engine/design.ts";
import { record } from "../kit/work/read.ts";
import { reachOf, unitsOf, type Reach } from "../engine/base.ts";
import { closedCells, drawerUnits, plateLayout } from "../engine/baseplate.ts";
import { binSize } from "../engine/bin.ts";
import { applies, FIELDS, type FieldKey } from "../engine/fields.ts";
import { nameOf } from "../engine/files.ts";
import { counted, distinctNames } from "../engine/parts.ts";
import { capTop } from "../engine/footed.ts";
import { FOOT_HEIGHT, GAP, PITCH, SOCKET_HEIGHT } from "../engine/spec.ts";
import {
  grownLayout,
  keptLayout,
  movedLayout,
  shiftedLayout,
  stepOf,
  stepsIn,
} from "../engine/walls.ts";
import type { DrawerPart, Job } from "./worker.ts";

export interface PlanItem {
  /** Its left front corner, in grid units. */
  x: number;
  y: number;
  /** A bin, or an area of walls that stand on the plate. */
  design: Design;
  /** How many bins high it stands: 1 is on a bin of the drawer's floor. Missing for that floor. */
  layer?: number;
  /** Ticked off in the list of what to print. */
  printed?: true;
  /**
   * The user chose the grid of its feet or clamps. Without this it is the full one where that
   * fits, and else the half one, and follows when something changes.
   */
  fixed?: true;
  /** Its filaments are still those the program chose. Only for the browser, no file says it. */
  untouched?: true;
}
export const layerOf = (i: PlanItem): number => i.layer ?? 0;
export const MOST_LAYERS = 10;

/**
 * A design as it can be in a drawer: a bin or walls. The plate there ends at the drawer's
 * sides, so nothing goes around its edge.
 */
export const forPlan = (d: Design): Design =>
  d.kind === "walls" ? { ...d, rimAround: false } : d.kind === "bin" ? d : { ...d, kind: "bin" };
const isWhole = (...numbers: number[]) => numbers.every((n) => n % 1 === 0);
/** Walls need the half grid only where their place or size has half units. */
const wallGrid = (x: number, y: number, width: number, depth: number): "1" | "2" =>
  isWhole(x, y, width, depth) ? "1" : "2";
/**
 * New walls in a drawer: clamped onto the plate, so that every compartment is of whole cells.
 * They get the half grid only where their place or size has half units.
 */
export const newWalls = (
  like: Partial<Design> | undefined,
  width: number,
  depth: number,
  x = 0,
  y = 0,
): Design => {
  const full = forPlan(
    toDesign({
      ...(like ?? { wallStands: "rim" }),
      kind: "walls",
      wallsTurned: [],
      floorsOut: [],
      width,
      depth,
      wallFeet: "1",
    }),
  );
  return onGrid(full, wallGrid(x, y, width, depth)) ?? full;
};
/** Walls that got another size by their settings, with their new part divided like the rest. */
export function widened(before: Design, after: Design): Design {
  if (before.kind !== "walls" || after.kind !== "walls") return after;
  const half = after.wallFeet === "1" && !isWhole(after.width, after.depth);
  // The grid first: what was clicked has its names from the size before.
  const from = (half && onGrid(before, "2")) || before;
  const { wallFeet, wallsTurned, floorsOut } = half ? from : after;
  const to = { ...after, wallFeet, wallsTurned, floorsOut };
  return { ...to, wallsTurned: grownLayout(from, to) };
}
/**
 * Something whose grid is no longer the user's choice. Where every wall stands at first, those on
 * half lines came with the half grid and go with it.
 */
export function freed(item: PlanItem): PlanItem {
  const { x, y, design: d } = item;
  if (d.kind !== "walls" || d.wallFeet !== "2" || d.wallStart !== "all") return item;
  if (wallGrid(x, y, d.width, d.depth) === "2") return item;
  const after = { ...d, wallFeet: "1" as const };
  return { ...item, design: { ...after, ...movedLayout(d, after) } };
}

/** The settings of the drawer's baseplate that the plan has under their own names. */
export const PLATE_KEYS = [
  "drawerGap",
  "coveFront",
  "coveBack",
  "coveLeft",
  "coveRight",
  "bedWidth",
  "bedDepth",
  "stackPlates",
  "joining",
  "borderStrips",
  "cornerShape",
  "cornerWidth",
  "cornerDepth",
  "cornerBackLeft",
  "cornerBackRight",
  "cornerFrontLeft",
  "cornerFrontRight",
] as const satisfies readonly FieldKey[];
type PlateSettings = Pick<Design, (typeof PLATE_KEYS)[number]>;
const plateSettings = (d: PlateSettings): PlateSettings =>
  Object.fromEntries(PLATE_KEYS.map((k) => [k, d[k]])) as PlateSettings;

export interface Plan extends PlateSettings {
  /** The drawer's inside, in mm. */
  width: number;
  depth: number;
  /** The radius of a rounded joint between its floor and its sides. */
  cove: number;
  /** The plate has half cells where the drawer has room for them, also when nothing stands there. */
  half: boolean;
  /** The room above the drawer's floor, in mm; 0 when nobody said. */
  height: number;
  /** The baseplate is ticked off in the list of what to print. */
  platePrinted: boolean;
  items: readonly PlanItem[];
}

export const emptyPlan: Plan = {
  width: 336,
  depth: 252,
  cove: 0,
  half: false,
  height: 0,
  platePrinted: false,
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
  ...(p.height > 0 && { height: p.height }),
  ...(p.platePrinted && { platePrinted: true }),
  ...Object.fromEntries(PLATE_KEYS.filter((k) => p[k] !== defaults[k]).map((k) => [k, p[k]])),
  items: p.items.map(({ untouched: _, ...i }) => ({ ...i, design: changes(i.design) })),
});

/** What `toPlan` cannot take over as it is, like `lostIn`. */
export function lostInPlan(raw: unknown): string[] {
  const { items, ...rest } = record(raw);
  const plan = toPlan(raw);
  const all = Array.isArray(items) ? items.map(record) : [];
  const own = Object.entries(rest).flatMap(([key, value]) =>
    key in plan && plan[key as keyof Plan] === value ? [] : [key.slice(0, 40)],
  );
  const bins = all.flatMap(({ x, y, design, layer, printed, fixed, ...more }, i) => {
    const item = plan.items[i];
    if (!item) return ["Bin"];
    const same =
      item.x === x &&
      item.y === y &&
      item.layer === layer &&
      item.printed === printed &&
      // A file of version 1.3 or older does not say it.
      (fixed === undefined || item.fixed === fixed);
    const placed = same ? [] : ["Place"];
    return [...placed, ...Object.keys(more).map((k) => k.slice(0, 40)), ...lostIn(design)];
  });
  return [...new Set([...own, ...bins])];
}

/** A plan from a file or the last visit. */
export function toPlan(raw: unknown): Plan {
  const plan = withinLimits(raw);
  // What has another grid than it needs, in a file of version 1.3 or older, keeps it.
  const halved = new Set(halvedCells(plan));
  return {
    ...plan,
    items: plan.items.map((i) =>
      i.fixed || gridOf(i.design) === gridFor(plan, i, halved) ? i : { ...i, fixed: true as const },
    ),
  };
}

/** How high a drawer can be, in mm. */
export const MOST_HIGH = 2000;

/** Every value of a plan as it can be, from anything. */
export function withinLimits(raw: unknown): Plan {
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
    height: length(from.height, { min: 0, max: MOST_HIGH }, 0),
    platePrinted: from.platePrinted === true,
    ...plateSettings(
      toDesign(Object.fromEntries(PLATE_KEYS.filter((k) => k in from).map((k) => [k, from[k]]))),
    ),
    items: items.map((i) => {
      const layer = Math.round(length(i.layer, { min: 0, max: MOST_LAYERS - 1 }, 0));
      return {
        x: place(i.x),
        y: place(i.y),
        design: forPlan(toDesign(i.design)),
        ...(layer > 0 && { layer }),
        ...(i.printed === true && { printed: true as const }),
        ...(i.fixed === true && { fixed: true as const }),
      };
    }),
  };
}

const plateWith = (p: Plan, drawerHalf: boolean): Design => ({
  ...defaults,
  kind: "baseplate",
  fitDrawer: true,
  drawerWidth: p.width,
  drawerDepth: p.depth,
  drawerHalf,
  coveRadius: p.cove,
  ...plateSettings(p),
});

interface Grid {
  cols: number;
  rows: number;
}
const gridsOf = new WeakMap<Plan, { whole: Grid; most: Grid; used: boolean[] }>();
/** The grid of whole cells, that with half cells at its edges, and what needs these. */
function grids(p: Plan) {
  let known = gridsOf.get(p);
  if (!known) {
    const whole = drawerUnits(plateWith(p, false));
    const most = drawerUnits(plateWith(p, true));
    // What sticks out of the drawer in any case needs none.
    const used = p.items.map((i) => {
      const room = roomOf(i.design);
      return isBeyond(whole, i.x, i.y, room) && !isBeyond(most, i.x, i.y, room);
    });
    known = { whole, most, used };
    gridsOf.set(p, known);
  }
  return known;
}
const isBeyond = ({ cols, rows }: Grid, x: number, y: number, room: Room) =>
  x + room.x.high > cols + TOUCH || y + room.y.high > rows + TOUCH;
const halfAtEdge = (p: Plan) => p.half || grids(p).used.includes(true);

/** The baseplate that fills the drawer, with half cells at its edges once something needs them. */
export const plateOf = (p: Plan): Design => plateWith(p, halfAtEdge(p));

/** The grid units of that plate. */
export const planGrid = (p: Plan): Grid => (halfAtEdge(p) ? grids(p).most : grids(p).whole);
/** Those there can be, with half cells wherever the drawer has room for them. */
export const mostGrid = (p: Plan): Grid => grids(p).most;

export interface Room extends ReturnType<typeof reachOf> {
  /** It needs the plate below it. */
  onPlate?: true;
  /** Its feet along both axes, from its place on, where some are too large for a half cell. */
  feet?: { x: Foot[]; y: Foot[] };
}
type Foot = Pick<Reach, "from" | "to">;

/** What a bin or an area of walls takes up. */
export function roomOf(d: Design): Room {
  if (d.kind === "walls") {
    const [width, depth] = [d.width, d.depth].map((n) => (stepsIn(d, n) * stepOf(d)) / d.pitch) as [
      number,
      number,
    ];
    const cells = (count: number) =>
      Array.from({ length: count }, (_, i): Foot => ({ from: i, to: i + 1 }));
    return {
      ...reachOf({ ...d, customSize: false, width, depth }),
      onPlate: true,
      ...(d.wallFeet === "1" && { feet: { x: cells(width), y: cells(depth) } }),
    };
  }
  const reach = reachOf(d);
  if (d.feet !== "1" || d.base === "flat" || d.pitch !== PITCH) return reach;
  const units = unitsOf(d);
  const feet = (own: typeof units.x, low: number) =>
    own.map((u): Foot => {
      const from = low + (u.from - (own[0]?.from ?? 0)) / PITCH;
      return { from, to: from + u.size / PITCH };
    });
  return { ...reach, feet: { x: feet(units.x, reach.x.low), y: feet(units.y, reach.y.low) } };
}

/** The cells of the plate, as "column.row", that are halved for walls on the half grid. */
export function halvedCells(p: Plan): string[] {
  const { cols, rows } = planGrid(p);
  const found = new Set<string>();
  for (const i of p.items) {
    if (i.design.kind !== "walls" || i.design.wallFeet !== "2" || layerOf(i) > 0) continue;
    const { x, y } = roomOf(i.design);
    for (let c = Math.floor(i.x); c < Math.min(cols, i.x + x.to); c++)
      for (let r = Math.floor(i.y); r < Math.min(rows, i.y + y.to); r++) found.add(`${c}.${r}`);
  }
  return [...found].sort();
}

/** Whether all feet have a cell to go into: a large one needs a whole cell that is not halved. */
function hasCells(room: Room, x: number, y: number, halved: ReadonlySet<string>): boolean {
  const { feet } = room;
  if (!feet) return true;
  const along = (at: number, own: readonly Foot[]) =>
    own.map(({ from, to }) => ({
      cell: Math.floor(at + from + TOUCH),
      last: Math.ceil(at + to - TOUCH) - 1,
      large: to - from > 0.5 + TOUCH,
    }));
  const ys = along(y, feet.y);
  return along(x, feet.x).every((a) =>
    ys.every(
      (b) =>
        (!a.large || a.cell === a.last) &&
        (!b.large || b.cell === b.last) &&
        !((a.large || b.large) && halved.has(`${a.cell}.${b.cell}`)),
    ),
  );
}

/**
 * What stands between two cells or on halved ones, or on two bins at once, and has feet or
 * clamps for whole ones.
 */
export function unfooted(p: Plan): Set<number> {
  const halved = new Set(halvedCells(p));
  return new Set(
    p.items.flatMap((i, n) =>
      (
        layerOf(i) > 0
          ? i.design.kind === "walls" || gridOf(i.design) !== "1" || !crossesBelow(p, i)
          : hasCells(roomOf(i.design), i.x, i.y, halved)
      )
        ? []
        : [n],
    ),
  );
}

/** The settings for the grid of feet, or of clamps. */
export const GRID_KEYS = ["feet", "wallFeet"] as const;
const gridKey = (d: Design) => (d.kind === "walls" ? "wallFeet" : "feet");
export const gridOf = (d: Design): "1" | "2" | "4" => d[gridKey(d)];
/** The same with another grid, and with the same walls; undefined where that has no place for them. */
function onGrid(d: Design, grid: "1" | "2"): Design | undefined {
  if (gridOf(d) === grid) return d;
  const after = { ...d, [gridKey(d)]: grid };
  if (d.kind !== "walls") return after;
  const layout = keptLayout(d, after);
  return layout && { ...after, ...layout };
}
/** Whether a large foot would stand on two bins of the layer below, on the lips between them. */
function crossesBelow(p: Plan, { x, y, design, layer = 0 }: PlanItem): boolean {
  const { feet } = roomOf({ ...design, feet: "1" });
  const below = p.items.filter((b) => layerOf(b) === layer - 1);
  const places = below.map((b) => ({ x: b.x, y: b.y, room: roomOf(b.design) }));
  const reach = (f: Foot): Reach => ({ ...f, low: f.from, high: f.to });
  return (feet?.x ?? []).some((fx) =>
    (feet?.y ?? []).some((fy) => {
      const on = places.filter(
        (b) => meet(x, reach(fx), b.x, b.room.x) && meet(y, reach(fy), b.y, b.room.y),
      );
      return on.length > 1;
    }),
  );
}
/** The grid that something needs at its place: the full one wherever that fits. */
function gridFor(p: Plan, item: PlanItem, halved: ReadonlySet<string>): "1" | "2" {
  const { x, y, design, layer = 0 } = item;
  if (design.kind === "walls") {
    const grid = wallGrid(x, y, design.width, design.depth);
    return grid === "1" && !onGrid(design, "1") ? "2" : grid;
  }
  // On the half grid it would lose its thread: rather say that it does not fit there.
  if (design.thumbscrew && applies("thumbscrew", { ...design, feet: "1" })) return "1";
  if (layer > 0) return crossesBelow(p, item) ? "2" : "1";
  return hasCells(roomOf({ ...design, feet: "1" }), x, y, halved) ? "1" : "2";
}

/** The plan with the grid that everything needs, where the user did not choose it. */
function gridded(p: Plan): Plan {
  let changed = false;
  const fit = (kind: "walls" | "bin", from: Plan): Plan => {
    const halved = new Set(halvedCells(from));
    const items = from.items.map((i) => {
      if (i.fixed || (i.design.kind === "walls") !== (kind === "walls")) return i;
      const design = onGrid(i.design, gridFor(from, i, halved));
      if (!design || design === i.design) return i;
      changed = true;
      // It has to be printed again.
      const { printed: _, ...rest } = i;
      return { ...rest, design };
    });
    return { ...from, items };
  };
  // Walls halve the cells below them, which decides about the bins beside them.
  const next = fit("bin", fit("walls", p));
  return changed ? next : p;
}

/**
 * The plan after a change, with everything that follows from it: the grid of what did not get
 * one from the user, and a plate with other cells has to be printed again.
 */
export function settled(before: Plan, changed: Plan): Plan {
  const after = gridded(changed);
  const cells = (p: Plan) => [halfAtEdge(p), ...halvedCells(p)].join();
  return after.platePrinted && cells(before) !== cells(after)
    ? { ...after, platePrinted: false }
    : after;
}

/** The step in which something can be moved and resized: chosen for the full grid it stays on it. */
export const stepFor = (i: PlanItem): 0.5 | 1 => (i.fixed && gridOf(i.design) === "1" ? 1 : 0.5);
/** The place to snap to: a whole cell, or half a one near its middle. */
export function snapped(at: number, step: 0.5 | 1): number {
  const near = Math.round(at);
  return step === 1 || Math.abs(at - near) < 1 / 3 ? near : Math.floor(at) + 0.5;
}

/**
 * The place to snap to for an edge in a row of `own` cells that can get half a one more, up to
 * `all`: that half one is narrow in the drawing, so whatever lies on it counts. `high` is how
 * far the edge lies from the place that is to be a whole or half cell.
 */
export function snappedWithin(
  at: number,
  own: number,
  all: number,
  step: 0.5 | 1,
  high = 0,
): number {
  if (step < 1 && all > own && at > own + 0.1) return all;
  // On the full grid the half cell at the end is none.
  const last = step === 1 ? Math.floor(all - high + TOUCH) + high : all;
  return Math.min(last, snapped(at - high, step) + high);
}

/** How far the sides of something are moved, in units to the right and to the back. */
export interface Pull {
  left: number;
  right: number;
  front: number;
  back: number;
}
/** The same with its sides moved; undefined for a size it cannot have. */
export function resized(item: PlanItem, by: Pull): PlanItem | undefined {
  if (!by.left && !by.right && !by.front && !by.back) return item;
  const [wider, deeper] = [by.right - by.left, by.back - by.front];
  const x = item.x + by.left;
  const y = item.y + by.front;
  if (x < 0 || y < 0) return undefined;
  let { design } = item;
  let size: Partial<Design>;
  if (design.kind === "bin" && design.customSize)
    size = {
      outsideWidth: design.outsideWidth + wider * PITCH,
      outsideDepth: design.outsideDepth + deeper * PITCH,
    };
  else {
    // Another grid unit has no edge at these places: the nearest half one.
    const units = (n: number) => Math.round(((n * PITCH) / design.pitch) * 2) / 2;
    size = { width: design.width + units(wider), depth: design.depth + units(deeper) };
    if (design.kind === "walls") {
      if (!item.fixed && wallGrid(x, y, size.width ?? 0, size.depth ?? 0) === "2")
        design = onGrid(design, "2") ?? design;
      const steps = Number(design.wallFeet);
      const [left, front] = [-units(by.left) * steps, -units(by.front) * steps];
      const moved = { ...design, ...shiftedLayout(design, left, front) };
      if (!item.fixed)
        moved.wallsTurned = grownLayout(design, toDesign({ ...moved, ...size }), left, front);
      design = moved;
    }
  }
  const next = toDesign({ ...design, ...size });
  const got = Object.entries(size).every(
    ([key, value]) => Math.abs((next[key as keyof Design] as number) - (value as number)) < 1e-6,
  );
  if (!got) return undefined;
  const { printed: _, ...rest } = item;
  if (!next.customSize) return { ...rest, x, y, design: next };
  // What it has beyond whole units lies where its alignment says: the one that leaves the
  // sides that were not pulled where they are.
  const was = roomOf(item.design);
  const place = (r: Reach, before: Reach, at: number, low: number, high: number) => {
    const to = Math.round((at + before.from + low - r.from) * 2) / 2;
    const off = Math.abs(to + r.from - (at + before.from + low));
    const end = Math.abs(to + r.to - (at + before.to + high));
    return to >= 0 && off < CLOSE && end < CLOSE ? to : undefined;
  };
  for (const alignment of [next.alignment, ...ANCHOR.flat()]) {
    const design = { ...next, alignment };
    const room = roomOf(design);
    const atX = place(room.x, was.x, item.x, by.left, by.right);
    const atY = place(room.y, was.y, item.y, by.front, by.back);
    if (atX !== undefined && atY !== undefined) return { ...rest, x: atX, y: atY, design };
  }
  return undefined;
}

/** Two places nearer than this, in units, are the same to the eye. */
const CLOSE = 0.02;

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

/** What is asked again and again while a bin is dragged, for the plan it was asked for. */
const closedOf = new WeakMap<Plan, Map<boolean, Closed[]>>();
interface Closed {
  x: Pick<Reach, "from" | "to">;
  y: Pick<Reach, "from" | "to">;
}
/** The cells that a cut corner of the drawer leaves no room for, in grid units. */
export function closedIn(p: Plan, half = halfAtEdge(p)): readonly Closed[] {
  const all = closedOf.get(p) ?? new Map<boolean, Closed[]>();
  closedOf.set(p, all);
  const known = all.get(half);
  if (known) return known;
  const plate = plateWith(p, half);
  const layout = plateLayout(plate);
  const along = (units: typeof layout.xs, i: number) => {
    const first = units[0]?.from ?? 0;
    const unit = units[i];
    return unit
      ? { from: (unit.from - first) / PITCH, to: (unit.from + unit.size - first) / PITCH }
      : { from: 0, to: 0 };
  };
  const found = [...closedCells(plate, layout)].map((name): Closed => {
    const [c = 0, r = 0] = name.split(".").map(Number);
    return { x: along(layout.xs, c), y: along(layout.ys, r) };
  });
  all.set(half, found);
  return found;
}

/** The bins that stand outside the grid or in each other. */
export function misplaced(p: Plan): Set<number> {
  return new Set(
    p.items.flatMap((a, i) =>
      isFree(p, a.x, a.y, roomOf(a.design), { but: i, layer: layerOf(a) }) ? [] : [i],
    ),
  );
}

/** Whether something is in the drawer and on open cells, on a plate with or without half cells. */
function isIn(p: Plan, half: boolean, x: number, y: number, room: Room): boolean {
  const { cols, rows } = grids(p)[half ? "most" : "whole"];
  const flat = (r: Closed["x"]): Reach => ({ ...r, low: r.from, high: r.to });
  return (
    inside(x, room.x, cols, p.width) &&
    inside(y, room.y, rows, p.depth) &&
    !closedIn(p, half).some((c) => meet(x, room.x, 0, flat(c.x)) && meet(y, room.y, 0, flat(c.y)))
  );
}

/** Whether what takes up this much room is free to stand at x, y in a layer. */
export function isFree(
  p: Plan,
  x: number,
  y: number,
  room: Room,
  { but, layer = 0 }: { but?: number; layer?: number } = {},
): boolean {
  const { whole, used } = grids(p);
  const half = p.half || isBeyond(whole, x, y, room) || used.some((u, i) => u && i !== but);
  const now = halfAtEdge(p);
  return (
    !(room.onPlate && layer > 0) &&
    isIn(p, half, x, y, room) &&
    !p.items.some((b, i) => {
      if (i === but) return false;
      const other = roomOf(b.design);
      // Half cells at the edge move all others in the drawer, which one of them may not bear.
      if (half !== now && isIn(p, now, b.x, b.y, other) && !isIn(p, half, b.x, b.y, other))
        return true;
      return layerOf(b) === layer && meet(x, room.x, b.x, other.x) && meet(y, room.y, b.y, other.y);
    })
  );
}

/** The first free place for another one of it, from the back left: on whole cells if there is one. */
export function freePlace(
  p: Plan,
  item: PlanItem,
  layer = 0,
): { x: number; y: number } | undefined {
  const { cols, rows } = planGrid(p);
  const room = roomOf(item.design);
  const halved = new Set(halvedCells(p));
  const known = standings(p);
  const now = planGrid(p);
  let loose: { x: number; y: number } | undefined;
  // First where the plate stays as it is.
  for (const [step, more] of [
    [1, false],
    [0.5, false],
    [1, true],
    [0.5, true],
  ] as const) {
    for (let y = step === 1 ? Math.floor(rows) : rows; y >= 0; y -= step) {
      for (let x = 0; x <= cols; x += step) {
        // On half cells it gets the feet for them, unless the user chose others.
        const there = { ...item, x, y, layer };
        const stands =
          layer > 0 ||
          hasCells(room, x, y, halved) ||
          (step < 1 && !item.fixed && gridFor(p, there, halved) === "2");
        if (!stands || isBeyond(now, x, y, room) !== more) continue;
        if (!isFree(p, x, y, room, { layer })) continue;
        // Something carries it there.
        if (layer === 0 || carried(p, there, known).sound) return { x, y };
        loose ??= { x, y };
      }
    }
  }
  return loose;
}

/** How high above its own bottom the next bin stands on this one. */
const carries = (d: Design): number => {
  if (d.kind === "walls") return capTop(d);
  const { body } = binSize(d);
  return d.lid === "stackable" ? body + FOOT_HEIGHT + d.lidThickness : body;
};
/** Something can stand on it: its lip or a lid with a grid holds the feet above. */
const canCarry = (d: Design): boolean =>
  d.kind === "bin" &&
  (d.lid === "stackable" || (d.lip !== "none" && (d.lid === "none" || d.lid === "sliding")));
/** The top of a bin with its lid, or of walls with their caps. */
const topOf = (d: Design): number => {
  if (d.kind === "walls") return capTop(d);
  const { body, top } = binSize(d);
  if (d.lid === "none" || d.lid === "sliding") return top;
  return body + FOOT_HEIGHT + d.lidThickness + (d.lid === "stackable" ? SOCKET_HEIGHT : 0);
};

/** How high the bins below carry something, and whether they do so all around. */
function carried(
  p: Plan,
  item: PlanItem,
  { z, loose }: { z: readonly number[]; loose: ReadonlySet<number> },
): { z: number; sound: boolean } {
  const mine = roomOf(item.design);
  const span = (x: number, r: Reach) => [x + r.from, x + r.to] as const;
  const [x0, x1] = span(item.x, mine.x);
  const [y0, y1] = span(item.y, mine.y);
  let covered = 0;
  const heights = new Set<number>();
  let sound = true;
  p.items.forEach((b, k) => {
    if (layerOf(b) !== layerOf(item) - 1) return;
    const other = roomOf(b.design);
    const [u0, u1] = span(b.x, other.x);
    const [v0, v1] = span(b.y, other.y);
    const area =
      Math.max(0, Math.min(x1, u1) - Math.max(x0, u0)) *
      Math.max(0, Math.min(y1, v1) - Math.max(y0, v0));
    if (area < 1e-3) return;
    covered += area;
    heights.add(Math.round(((z[k] ?? 0) + carries(b.design)) * 100) / 100);
    sound &&= canCarry(b.design) && !loose.has(k);
  });
  return {
    z: Math.max(0, ...heights),
    sound: sound && heights.size === 1 && covered >= (x1 - x0) * (y1 - y0) - 0.01,
  };
}

/** Where each bin's bottom is, and those that do not stand on bins all around. */
export function standings(p: Plan): { z: number[]; loose: Set<number>; high: number } {
  const z = p.items.map(() => 0);
  const loose = new Set<number>();
  const order = p.items.map((_, i) => i).sort((a, b) => at(p, a) - at(p, b));
  for (const i of order) {
    const item = p.items[i];
    if (!item || layerOf(item) === 0) continue;
    const on = carried(p, item, { z, loose });
    z[i] = on.z;
    if (!on.sound) loose.add(i);
  }
  const high = Math.max(0, ...p.items.map((item, i) => (z[i] ?? 0) + topOf(item.design)));
  return { z, loose, high };
}
const at = (p: Plan, i: number): number => {
  const item = p.items[i];
  return item ? layerOf(item) : 0;
};

/** Free all around a bin that reaches into the border, for a drawer that is not quite even. */
const WALL_PLAY = 0.5;

/**
 * The bin made larger where it stands at the edge of the grid, so that it fills
 * the border up to the drawer's side; undefined where there is nothing to gain.
 */
export function grown(p: Plan, index: number): PlanItem | undefined {
  const item = p.items[index];
  if (!item || item.design.kind !== "bin" || item.design.customSize || item.design.pitch !== PITCH)
    return undefined;
  const { cols, rows } = planGrid(p);
  const { design } = item;
  /** How far the drawer's joint reaches in where the bin's wall begins. */
  const joint = (on: boolean) => {
    const above = p.cove - FOOT_HEIGHT;
    return on && above > 0 ? p.cove - Math.sqrt(p.cove ** 2 - above ** 2) : 0;
  };
  const axis = (
    from: number,
    units: number,
    count: number,
    drawer: number,
    coves: [boolean, boolean],
  ) => {
    const border = (drawer - count * PITCH) / 2;
    const spare = (on: boolean) => {
      const room = border - Math.max(WALL_PLAY, joint(on));
      return room >= 1 && units % 1 === 0 ? room : 0;
    };
    let before = from < TOUCH ? spare(coves[0]) : 0;
    let after = from + units > count - TOUCH ? spare(coves[1]) : 0;
    // A whole unit more would mean another foot, and there is no cell below it.
    const most = PITCH - 1;
    if (before > 0 && after > 0) before = after = Math.min(before, after, most / 2);
    before = Math.min(before, most);
    after = Math.min(after, most);
    const side = before > 0 && after > 0 ? 0 : before > 0 ? 1 : after > 0 ? -1 : 0;
    return { size: units * PITCH - GAP + before + after, side, more: before + after };
  };
  const x = axis(item.x, design.width, cols, p.width, [p.coveLeft, p.coveRight]);
  const y = axis(item.y, design.depth, rows, p.depth, [p.coveFront, p.coveBack]);
  if (x.more + y.more <= 0) return undefined;
  // What fits on the print bed now must not outgrow it.
  if (
    fitsBed(design.width * PITCH - GAP, design.depth * PITCH - GAP, p) &&
    !fitsBed(x.size, y.size, p)
  )
    return undefined;
  const next: PlanItem = {
    ...item,
    design: toDesign({
      ...design,
      customSize: true,
      outsideWidth: Math.round(x.size * 100) / 100,
      outsideDepth: Math.round(y.size * 100) / 100,
      // What it is made larger by lies opposite the side it is aligned to.
      alignment: ANCHOR[y.side + 1]?.[x.side + 1] ?? "center",
    }),
  };
  delete next.printed;
  const free = isFree(p, next.x, next.y, roomOf(next.design), {
    but: index,
    layer: layerOf(item),
  });
  return free ? next : undefined;
}
const ANCHOR = [
  ["front-left", "front", "front-right"],
  ["left", "center", "right"],
  ["back-left", "back", "back-right"],
] as const;

/** Whether half a cell is free somewhere, at the plate's edge or beside something. */
export function hasFreeHalves(p: Plan, layer = 0): boolean {
  const { cols, rows } = mostGrid(p);
  const half = { from: 0, to: 0.5, low: 0, high: 0.5 };
  for (let y = 0; y < rows; y += 0.5)
    for (let x = 0; x < cols; x += 0.5)
      if (isFree(p, x, y, { x: half, y: half }, { layer })) return true;
  return false;
}

/** Places for bins in everything that is still free, each no larger than `most` units. */
export function fillings(
  p: Plan,
  most: { width: number; depth: number },
  layer = 0,
): { x: number; y: number; width: number; depth: number }[] {
  // Not the half cells at the plate's edge: who wants bins that small puts them there.
  const { cols, rows } = p.half ? planGrid(p) : grids(p).whole;
  // Halves only where something else has them: they are what is left beside it.
  const halves =
    p.half ||
    p.items.some(
      ({ x, y, design: d }) => !isWhole(x, y, ...(d.customSize ? [] : [d.width, d.depth])),
    );
  const out: { x: number; y: number; width: number; depth: number }[] = [];
  const taken = (x: number, y: number, w: number, h: number) =>
    out.some((o) => x < o.x + o.width && o.x < x + w && y < o.y + o.depth && o.y < y + h);
  const room = (width: number, depth: number): Room => ({
    x: { from: 0, to: width, low: 0, high: width },
    y: { from: 0, to: depth, low: 0, high: depth },
  });
  const fits = (x: number, y: number, w: number, h: number) =>
    !taken(x, y, w, h) && isFree(p, x, y, room(w, h), { layer });
  const pass = (step: number) => {
    for (let y = 0; y < rows - TOUCH; y += step) {
      for (let x = 0; x < cols - TOUCH; x += step) {
        let best: (typeof out)[number] | undefined;
        for (
          let depth = step;
          depth <= Math.max(step, most.depth) && fits(x, y, step, depth);
          depth += step
        ) {
          let width = step;
          while (width + step <= Math.max(step, most.width) && fits(x, y, width + step, depth))
            width += step;
          if (!best || width * depth > best.width * best.depth) best = { x, y, width, depth };
        }
        if (best && p.items.length + out.length < MOST_ITEMS) out.push(best);
      }
    }
  };
  const small = Math.min(most.width, most.depth) < 1;
  if (!small) pass(1);
  if (halves || small) pass(0.5);
  return out;
}

/** The baseplate in one piece, every bin and all walls, where they stand. */
export function drawerParts(p: Plan): DrawerPart[] {
  const { cols, rows } = planGrid(p);
  const { z } = standings(p);
  const halved = halvedCells(p);
  const middle = (at: number, r: Reach, cells: number) =>
    (at + (r.from + r.to) / 2 - cells / 2) * PITCH;
  return [
    {
      design: { ...plateOf(p), split: false },
      ...(halved.length > 0 && { halved }),
      x: 0,
      y: 0,
      colour: "--part-plate",
    },
    ...p.items.map(({ x, y, design }, i) => {
      const room = roomOf(design);
      const up = z[i] ?? 0;
      return {
        design,
        x: middle(x, room.x, cols),
        y: middle(y, room.y, rows),
        ...(up > 0 && { z: up }),
      };
    }),
  ];
}

/** A file of the export says how many of it are needed. */
export const fileOf = ({ count, name }: { count: number; name: string }): string =>
  `${count}x-${name}`;

/**
 * What has to be printed for the plan: equal bins once, with how many. `called` is what the
 * page calls a name of a file, in its language.
 */
export function printList(
  p: Plan,
  called = (name: string): string => name,
): (Job & { count: number; printed: boolean })[] {
  // Bins of one size can have different insides.
  const named = distinctNames();
  const key = (i: PlanItem) => JSON.stringify(i.design);
  const open = new Set(p.items.filter((i) => !i.printed).map(key));
  const bins = counted(p.items, key).map(({ one, count }) => ({
    design: one.design,
    count,
    printed: !open.has(key(one)),
    name: named(called(nameOf(one.design))),
  }));
  const halved = halvedCells(p);
  const plate = {
    design: plateOf(p),
    ...(halved.length > 0 && { halved }),
    count: 1,
    printed: p.platePrinted,
    name: called("baseplate"),
  };
  return [plate, ...bins];
}
