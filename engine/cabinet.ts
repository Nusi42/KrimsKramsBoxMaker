// A cabinet with drawers that bins fit into. It prints standing on its back.
// A drawer is made like a bin and can have what a bin has.
import { sockets } from "./baseplate.ts";
import { unitsAlong, type Unit } from "./base.ts";
import { buildBin, deepestIn, fromInside } from "./bin.ts";
import {
  decorateAll,
  emptyDecor,
  ownParts,
  type Decor,
  type Pictures,
  type Surface,
} from "./decor.ts";
import { applies, type Design } from "./fields.ts";
import type { Mark } from "./marks.ts";
import type { Part } from "./parts.ts";
import { openings } from "./patterns.ts";
import { moveRegions } from "./regions.ts";
import {
  centred,
  inset,
  OVER,
  type Box2,
  type Manifold,
  type Shapes,
  type Vec2,
} from "./shapes.ts";
import { GAP, LIP_HEIGHT, SOCKET_HEIGHT } from "./spec.ts";
import { labelWords } from "./text.ts";

/** Air above the tallest bin. */
const HEADROOM = 1;
const HANDLE = { width: 40, depth: 14, thickness: 3 };

export interface CabinetSize {
  /** One drawer, outside. */
  drawer: { width: number; depth: number; height: number };
  /** The cabinet, outside and without the grid on top. */
  width: number;
  depth: number;
  height: number;
  /** The grid units in a drawer and on the top. */
  cells: { x: Unit[]; y: Unit[] };
}

export function cabinetSize(d: Design): CabinetSize {
  const wall = 2 * d.drawerWall + GAP;
  const drawer = {
    width: d.customSize ? d.outsideWidth : d.width * d.pitch + wall,
    depth: d.customSize ? d.outsideDepth : d.depth * d.pitch + wall,
    height: d.drawerFloor + d.drawerUnits * d.unitHeight + LIP_HEIGHT + HEADROOM,
  };
  const gap = 2 * d.drawerClearance;
  const cells = (units: number, outside: number) =>
    unitsAlong(
      d.customSize ? Math.floor((outside - wall) / d.pitch + 1e-9) : units,
      d.pitch,
      false,
    );
  return {
    drawer,
    cells: { x: cells(d.width, drawer.width), y: cells(d.depth, drawer.depth) },
    width: drawer.width + gap + 2 * d.cabinetWall,
    depth: drawer.depth + d.drawerClearance + d.cabinetWall,
    height: d.drawers * (drawer.height + gap + d.cabinetWall) + d.cabinetWall,
  };
}

/** One drawer, as the bin it is: flat below, without a lip, a little lower than its room. */
export function drawerDesign(d: Design): Design {
  const { drawer } = cabinetSize(d);
  const box: Design = {
    ...d,
    kind: "bin",
    customSize: true,
    outsideWidth: drawer.width,
    outsideDepth: drawer.depth,
    alignment: "center",
    heightMode: "body",
    height: drawer.height,
    heightSnap: false,
    lip: "none",
    lid: "none",
    base: "flat",
    wall: d.drawerWall,
    floor: d.drawerFloor,
    ears: false,
  };
  if (!d.drawerGrid) return box;
  // The grid is cut into a floor that is higher by it.
  return {
    ...box,
    floor: d.drawerFloor + SOCKET_HEIGHT,
    floorEdge: 0,
    interior: "compartments",
    columns: 1,
    rows: 1,
    columnsAt: [],
    rowsAt: [],
    scoop: false,
    label: "none",
    elements: [],
    insertSlots: 0,
    floorPattern: "none",
  };
}

const onShell = (on: Mark["on"]) => on.startsWith("cabinet-");
/** The same list with some left empty, so that the others keep their places in it. */
const only = (marks: readonly Mark[], keep: (m: Mark) => boolean): Mark[] =>
  marks.map((m) => (keep(m) ? m : { ...m, text: "", picture: "" }));

/** The texts on the front are for one drawer each, from the top. */
const marksOf = (d: Design, drawer: number): Mark[] =>
  only(d.marks, (m) => !onShell(m.on)).map((m) => {
    if (m.on !== "front" || m.kind !== "text") return m;
    const words = labelWords(m.text);
    return words.length > 1 ? { ...m, text: words[drawer] ?? "" } : m;
  });

/** How far the drawers stand open where everything is shown together: the upper ones, to look inside. */
const OPEN = [0.45, 0.2];

export function buildCabinet(
  s: Shapes,
  d: Design,
  extras: { cutter?: Manifold; pictures?: Pictures } = {},
): { parts: Part[]; decor: Decor } {
  const size = cabinetSize(d);
  const shell = buildShell(s, d, size, extras.pictures ?? new Map());
  const parts: Part[] = shell.parts.map((p) => ({
    ...p,
    // On its back: no shelf hangs in the air.
    solid: p.solid.rotate([-90, 0, 0]),
    home: p.solid,
    ...(p.regions && { homeRegions: p.regions }),
  }));

  const plain = drawerDesign(d);
  const top = size.drawer.height;
  const grip = applies("handle", d) && d.handle !== "none" ? handle(s, d, size) : undefined;
  const made = new Map<string, ReturnType<typeof buildBin>>();
  const { decor } = shell;
  for (let i = 0; i < d.drawers; i++) {
    const design = { ...plain, marks: marksOf(d, i) };
    const key = JSON.stringify(design.marks);
    let one = made.get(key);
    if (!one) {
      one = buildBin(s, design, {
        ...extras,
        grid: d.drawerGrid,
        ...(grip && { handle: grip.box }),
      });
      made.set(key, one);
      decor.notes.push(...one.decor.notes);
      if (i === 0) decor.placed.push(...one.decor.placed);
      const [box] = one.parts;
      if (box) {
        if (d.drawerGrid) {
          const inside = inset(centred(size.drawer.width, size.drawer.depth), d.drawerWall);
          const units = { x: size.cells.x, y: size.cells.y };
          const room = s.box(inside, d.drawerFloor, top + 1);
          box.solid = s.cut(
            box.solid,
            sockets(s, units.x, units.y, d.drawerFloor).map((one) => one.intersect(room)),
          );
        }
        if (grip) box.solid = box.solid.add(grip.solid);
      }
    }
    const out = (OPEN[i] ?? 0) * size.drawer.depth;
    const floor =
      d.cabinetWall +
      (d.drawers - 1 - i) * (top + 2 * d.drawerClearance + d.cabinetWall) +
      d.drawerClearance;
    const front = (size.drawer.depth - size.depth) / 2;
    parts.push(
      ...one.parts.map((p, n): Part => {
        const loose = n > 0 && !p.inPlace;
        const name = `drawer-${i + 1}${n === 0 ? "" : `-${p.name}`}`;
        const home = loose
          ? {}
          : {
              home: p.solid.translate([0, front - out, floor]),
              homeRegions: moveRegions(p.regions, [0, front - out, floor]),
            };
        return { ...p, name, ...home };
      }),
    );
  }
  return { parts, decor };
}

/** The cabinet itself, standing, with what is on it. */
function buildShell(
  s: Shapes,
  d: Design,
  size: CabinetSize,
  pictures: Pictures,
): { parts: Part[]; decor: Decor } {
  const outer = centred(size.width, size.depth);
  const room: Box2 = {
    x0: outer.x0 + d.cabinetWall,
    x1: outer.x1 - d.cabinetWall,
    y0: outer.y0 - 1,
    y1: outer.y1 - d.cabinetWall,
  };
  const high = size.drawer.height + 2 * d.drawerClearance;
  const levels = Array.from(
    { length: d.drawers },
    (_, i) => d.cabinetWall + i * (high + d.cabinetWall),
  );
  let shell = s.cut(
    s.slab(outer, 1, 0, size.height),
    levels.map((z) => s.box(room, z, z + high)),
  );
  if (d.cabinetTop) {
    const top = s.slab(outer, 1, size.height - OVER, size.height + SOCKET_HEIGHT);
    shell = shell.add(s.cut(top, sockets(s, size.cells.x, size.cells.y, size.height)));
  }

  const decor = emptyDecor();
  const deepest = deepestIn(d.cabinetWall);
  const side = (which: "left" | "right"): Surface => ({
    area: { x0: outer.y0 + 2, x1: outer.y1 - 2, y0: 2, y1: size.height - 2 },
    deepest,
    highest: 2,
    put: (solid) => s.outside(which, which === "left" ? outer.x0 : outer.x1, solid),
  });
  const surfaces: Partial<Record<Mark["on"], Surface>> = {
    "cabinet-left": side("left"),
    "cabinet-right": side("right"),
    ...(!d.cabinetTop && {
      "cabinet-top": {
        area: inset(outer, 2),
        deepest,
        highest: 2,
        put: (solid) => solid.translate([0, 0, size.height]),
      } satisfies Surface,
    }),
  };
  const marks = only(d.marks, (m) => onShell(m.on));
  decorateAll(s, { ...d, marks }, (on) => [surfaces[on]], pictures, decor);

  const cuts = [...decor.cuts];
  if (d.cabinetPattern !== "none") {
    const o = { cell: d.patternCell, rib: d.patternRib, crop: d.patternCrop };
    let some = false;
    for (const which of ["left", "right", "back"] as const) {
      const across = which === "back";
      const surface = across ? undefined : surfaces[`cabinet-${which}`];
      const avoid = ((surface && decor.boxes.get(surface)) ?? []).map((b) =>
        inset(fromInside(which, b), -d.patternRib),
      );
      const [from, to] = across ? [room.x0, room.x1] : [outer.y0, room.y1];
      for (const z of levels) {
        const area = inset({ x0: from, x1: to, y0: z, y1: z + high }, d.patternBorder);
        const holes = openings(d.cabinetPattern, area, { ...o, avoid });
        if (holes.length === 0) continue;
        some = true;
        const at = { left: outer.x0, right: outer.x1, back: outer.y1 }[which];
        const pins = s
          .section(holes)
          .extrude(d.cabinetWall + 2 * OVER)
          .translate([0, 0, -OVER]);
        cuts.push(s.against(which, at, pins));
      }
    }
    if (!some)
      decor.notes.push(
        "The cabinet has no pattern: its openings do not fit there, or there would be too many. Change their size.",
      );
  }
  shell = s.cut(shell, cuts);
  if (decor.raised.length > 0) shell = shell.add(s.union(decor.raised));
  return {
    parts: [{ name: "cabinet", solid: shell }, ...ownParts(s, decor)].map((p) => ({
      ...p,
      regions: decor.regions,
    })),
    decor,
  };
}

const HANDLE_SIDE = 6;
/** A ledge to pull at, held up by a slope that prints without supports, and what it covers. */
function handle(s: Shapes, d: Design, { drawer }: CabinetSize): { solid: Manifold; box: Box2 } {
  const width = Math.min(HANDLE.width, drawer.width * 0.6);
  const free = (drawer.width - width) / 2 - HANDLE_SIDE;
  const middle = d.handle === "left" ? -free : d.handle === "right" ? free : 0;
  const { height } = drawer;
  const top = Math.min(height, HANDLE.depth + HANDLE.thickness + (height - HANDLE.depth) / 2);
  const deep = Math.min(HANDLE.depth, top - HANDLE.thickness);
  const profile: Vec2[] = [
    [-OVER, top],
    [deep, top],
    [deep, top - HANDLE.thickness],
    [-OVER, top - HANDLE.thickness - deep - OVER],
  ];
  const [x0, x1] = [middle - width / 2, middle + width / 2];
  // "back" faces away from the drawer: the profile grows towards -y.
  return {
    solid: s.along("back", -drawer.depth / 2, x0, x1, profile),
    box: { x0, x1, y0: top - HANDLE.thickness - deep, y1: top },
  };
}
