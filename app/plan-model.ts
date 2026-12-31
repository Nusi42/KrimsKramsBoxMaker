// The drawer plan: a drawer's inside, and the bins and areas of walls put into it. No page in here.
import { fitsBed } from "../kit/print/plates.ts";
import { changes, defaults, lostIn, record, toDesign, type Design } from "../engine/design.ts";
import { reachOf, unitsOf, type Reach } from "../engine/base.ts";
import { closedCells, drawerUnits, plateLayout } from "../engine/baseplate.ts";
import { binSize } from "../engine/bin.ts";
import { FIELDS, type FieldKey } from "../engine/fields.ts";
import { nameOf } from "../engine/files.ts";
import { counted, distinctNames } from "../engine/parts.ts";
import { capTop } from "../engine/footed.ts";
import { FOOT_HEIGHT, GAP, PITCH, SOCKET_HEIGHT } from "../engine/spec.ts";
import { stepOf, stepsIn } from "../engine/walls.ts";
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
}
export const layerOf = (i: PlanItem): number => i.layer ?? 0;
export const MOST_LAYERS = 10;

/**
 * A design as it can be in a drawer: a bin or walls. The plate there ends at the drawer's
 * sides, so nothing goes around its edge.
 */
export const forPlan = (d: Design): Design =>
  d.kind === "walls" ? { ...d, rimAround: false } : d.kind === "bin" ? d : { ...d, kind: "bin" };
/**
 * New walls in a drawer: clamped onto the plate, so that every compartment is of whole cells.
 * They get the half grid only where their place or size, all in `numbers`, has half units.
 */
export const newWalls = (
  like: Partial<Design> | undefined,
  ...numbers: [width: number, depth: number, x?: number, y?: number]
): Design =>
  forPlan(
    toDesign({
      ...(like ?? { wallStands: "rim" }),
      kind: "walls",
      wallsTurned: [],
      floorsOut: [],
      width: numbers[0],
      depth: numbers[1],
      wallFeet: numbers.some((n = 0) => n % 1 !== 0) ? "2" : "1",
    }),
  );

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
  /** Bins and plate may use half units. */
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
  const bins = all.flatMap(({ x, y, design, layer, printed, ...more }, i) => {
    const item = plan.items[i];
    if (!item) return ["Bin"];
    const same = item.x === x && item.y === y && item.layer === layer && item.printed === printed;
    const placed = same ? [] : ["Place"];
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
    height: length(from.height, { min: 0, max: 2000 }, 0),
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
      };
    }),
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

/** What stands between two cells or on halved ones, and has feet or clamps for whole ones. */
export function unfooted(p: Plan): Set<number> {
  const halved = new Set(halvedCells(p));
  return new Set(
    p.items.flatMap((i, n) =>
      layerOf(i) > 0 || hasCells(roomOf(i.design), i.x, i.y, halved) ? [] : [n],
    ),
  );
}

/**
 * Feet for a new bin that is pulled open at a place: those of the half grid only where others do
 * not fit, whatever the bin has that it is made like.
 */
export function footed(p: Plan, like: Design, x: number, y: number, layer: number): Design {
  const d: Design = like.feet === "2" ? { ...like, feet: "1" } : like;
  const fits = layer > 0 || hasCells(roomOf(d), x, y, new Set(halvedCells(p)));
  return fits ? d : { ...d, feet: "2" };
}

/** The plan after a change: a plate with other halved cells has to be printed again. */
export const replated = (before: Plan, after: Plan): Plan =>
  after.platePrinted && halvedCells(before).join() !== halvedCells(after).join()
    ? { ...after, platePrinted: false }
    : after;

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
const closedOf = new WeakMap<Plan, Closed[]>();
interface Closed {
  x: Pick<Reach, "from" | "to">;
  y: Pick<Reach, "from" | "to">;
}
/** The cells that a cut corner of the drawer leaves no room for, in grid units. */
export function closedIn(p: Plan): readonly Closed[] {
  const known = closedOf.get(p);
  if (known) return known;
  const plate = plateOf(p);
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
  closedOf.set(p, found);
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

/** Whether what takes up this much room is free to stand at x, y in a layer. */
export function isFree(
  p: Plan,
  x: number,
  y: number,
  room: Room,
  { but, layer = 0 }: { but?: number; layer?: number } = {},
): boolean {
  const { cols, rows } = planGrid(p);
  const flat = (r: Reach): Reach => ({ ...r, low: r.from, high: r.to });
  return (
    !(room.onPlate && layer > 0) &&
    inside(x, room.x, cols, p.width) &&
    inside(y, room.y, rows, p.depth) &&
    !p.items.some((b, i) => {
      if (i === but || layerOf(b) !== layer) return false;
      const other = roomOf(b.design);
      return meet(x, room.x, b.x, other.x) && meet(y, room.y, b.y, other.y);
    }) &&
    !closedIn(p).some(
      (c) =>
        meet(x, room.x, 0, flat({ ...c.x, low: 0, high: 0 })) &&
        meet(y, room.y, 0, flat({ ...c.y, low: 0, high: 0 })),
    )
  );
}

/** The first free place for it, from the back left. */
export function freePlace(p: Plan, room: Room, layer = 0): { x: number; y: number } | undefined {
  const { cols, rows } = planGrid(p);
  const step = p.half ? 0.5 : 1;
  const halved = new Set(halvedCells(p));
  for (let y = rows; y >= 0; y -= step) {
    for (let x = 0; x <= cols; x += step) {
      if (isFree(p, x, y, room, { layer }) && (layer > 0 || hasCells(room, x, y, halved)))
        return { x, y };
    }
  }
  return undefined;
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

/** Where each bin's bottom is, and those that do not stand on bins all around. */
export function standings(p: Plan): { z: number[]; loose: Set<number>; high: number } {
  const z = p.items.map(() => 0);
  const loose = new Set<number>();
  const order = p.items.map((_, i) => i).sort((a, b) => at(p, a) - at(p, b));
  for (const i of order) {
    const item = p.items[i];
    if (!item || layerOf(item) === 0) continue;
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
    z[i] = Math.max(0, ...heights);
    if (!sound || heights.size !== 1 || covered < (x1 - x0) * (y1 - y0) - 0.01) loose.add(i);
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

/** Places for bins in everything that is still free, each no larger than `most` units. */
export function fillings(
  p: Plan,
  most: { width: number; depth: number },
  layer = 0,
): { x: number; y: number; width: number; depth: number }[] {
  const { cols, rows } = planGrid(p);
  const step = p.half ? 0.5 : 1;
  const out: { x: number; y: number; width: number; depth: number }[] = [];
  const taken = (x: number, y: number, w: number, h: number) =>
    out.some((o) => x < o.x + o.width && o.x < x + w && y < o.y + o.depth && o.y < y + h);
  const room = (width: number, depth: number): Room => ({
    x: { from: 0, to: width, low: 0, high: width },
    y: { from: 0, to: depth, low: 0, high: depth },
  });
  const fits = (x: number, y: number, w: number, h: number) =>
    !taken(x, y, w, h) && isFree(p, x, y, room(w, h), { layer });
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

/** What has to be printed for the plan: equal bins once, with how many. */
export function printList(p: Plan): (Job & { count: number; printed: boolean })[] {
  // Bins of one size can have different insides.
  const named = distinctNames();
  const key = (i: PlanItem) => JSON.stringify(i.design);
  const open = new Set(p.items.filter((i) => !i.printed).map(key));
  const bins = counted(p.items, key).map(({ one, count }) => ({
    design: one.design,
    count,
    printed: !open.has(key(one)),
    name: `${count}x-${named(nameOf(one.design))}`,
  }));
  const halved = halvedCells(p);
  const plate = {
    design: plateOf(p),
    ...(halved.length > 0 && { halved }),
    count: 1,
    printed: p.platePrinted,
    name: "1x-baseplate",
  };
  return [plate, ...bins];
}
