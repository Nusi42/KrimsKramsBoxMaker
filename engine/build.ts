// From a design to meshes: what the page's worker and the tests call.
import { type Finish } from "../kit/print/colour.ts";
import { byLayer, isChanging, layerColours, type Runs } from "../kit/print/spool.ts";
import type { Bed } from "../kit/print/printers.ts";
import { feetOf, hasHoles, holePlaces, holeTop, MIN_FOOT } from "./base.ts";
import {
  buildBaseplate,
  cornerOf,
  MIN_RIM,
  MIN_STRIP,
  plateLayout,
  plateSplits,
} from "./baseplate.ts";
import { binSize, buildBin, deepestIn, insideOfBin, type Inside } from "./bin.ts";
import { buildCabinet, cabinetSize } from "./cabinet.ts";
import type { Extras, PlacedMark, Pictures } from "./decor.ts";
import { applies, isStacked, onRim, type Design } from "./fields.ts";
import { PLAIN } from "./design.ts";
import { filamentChanges, printedVolume, PURGED } from "../kit/print/estimate.ts";
import { buildDrawerTest } from "./drawertest.ts";
import { buildFitTest, type FitKey } from "./fittest.ts";
import { loadKernel } from "../kit/print/kernel.ts";
import { fitsBed } from "../kit/print/plates.ts";
import { layOut, type BedPlace, type PrintBed, type Part } from "./parts.ts";
import type { Region } from "./regions.ts";
import { clampOutside } from "./rim.ts";
import { Shapes, type Manifold } from "./shapes.ts";
import { GAP, KEPT, LAYER, SOCKET_HEIGHT } from "./spec.ts";
import type { Triangles } from "../kit/print/stl.ts";
import { buildWalls, MOST_PIECES, pieceCount, wallPlan, wallTop } from "./walls.ts";

/**
 * How deep below its surface a part is solid, in mm, and how many mm³ a printer lays down
 * a second: with these the estimate came nearest to a slicer, see docs/geometry.md.
 */
const SHELL = 0.7;
export const FLOW = 9;

/** One part, ready to show and to save. */
export interface PartMesh extends Triangles {
  name: string;
  /** In mm³. */
  volume: number;
  /** Shown and saved in place on the part before it. */
  inPlace: boolean;
  /** The printer's slot it is printed from, counted from 1, and its colour where it has one. */
  filament: number;
  colour?: string;
  /** What the user calls that filament, if they said. */
  filamentName?: string;
  /** The colour of each of its layers, printed from a filament that changes its colour. */
  bands?: Runs;
  /** What its surface is like, if it is not matt. */
  finish?: Finish;
  min: [number, number, number];
  max: [number, number, number];
  /** What its places belong to, see engine/regions.ts. */
  regions: readonly Region[];
  /** Which of the beds it lies on. */
  plate: number;
  /** The way its layers grow, where that is not upwards. */
  grew?: readonly [number, number, number];
}

export interface Built {
  parts: PartMesh[];
  /** The print beds they lie on; none when they are together, or no bed is known. */
  beds: readonly BedPlace[];
  /** The parts lie next to each other for printing: together they are no size of anything. */
  loose?: boolean;
  /** Of everything there is to print, spare parts too: how many, and what is laid down for it in mm³. */
  count: number;
  printed: number;
  /** How many times the printer has to be started for it: once for each bed. */
  prints: number;
  /** How often a printer with one nozzle changes the filament for it. */
  changes: number;
  /** What a bin has room for; missing where it is no box. */
  inside?: Inside;
  /** What the design asks for and does not get, in plain words. */
  notes: string[];
  /** Where the texts and pictures lie. */
  marks: PlacedMark[];
}

export function buildParts(s: Shapes, d: Design, extras: Extras = {}): Part[] {
  switch (d.kind) {
    case "bin":
      return buildBin(s, d, extras).parts;
    case "baseplate":
      return buildBaseplate(s, d, extras);
    case "cabinet":
      return buildCabinet(s, d, extras).parts;
    case "walls":
      return buildWalls(s, d);
  }
}

/** The user's model as a solid; throws in plain words when it is none. */
function cutterSolid(s: Shapes, mesh: Triangles): Manifold {
  try {
    const m = new s.k.Mesh({
      numProp: 3,
      vertProperties: mesh.positions,
      triVerts: mesh.triangles,
    });
    return new s.k.Manifold(m.merge());
  } catch {
    throw new Error(
      "This model cannot be cut out: its surface has holes or crosses itself. Repair it in a slicer first.",
    );
  }
}

export async function build(
  wasm: Uint8Array,
  d: Design,
  {
    cutter,
    pictures = new Map(),
    halved = [],
    assembled = false,
    closed = false,
    bed,
  }: {
    cutter?: Triangles;
    pictures?: Pictures;
    halved?: Extras["halved"];
    /** To look at: the parts where they belong, not next to each other for printing. */
    assembled?: boolean;
    /** To look at: a bin with its lid shut. Without a lid it is shown as ever. */
    closed?: boolean;
    /** The user's print bed, when it is known. */
    bed?: PrintBed;
  } = {},
): Promise<Built> {
  const s = new Shapes(await loadKernel(wasm));
  const model = cutter && applies("cutterX", d) ? cutterSolid(s, cutter) : undefined;
  const extras = { pictures, halved, ...(model && { cutter: model }) };
  const made = (all: readonly Part[]) => {
    const { parts, colours } = withFilaments(all, d);
    // Bin and lid stay beside each other unless asked: a shut lid hides the inside.
    const together = (d.kind === "bin" ? closed : assembled)
      ? parts.filter((p) => p.home !== undefined)
      : [];
    const laid = layOut(parts, bed);
    const shown =
      together.length > 0
        ? {
            beds: [],
            parts: together.map((p) => ({
              ...p,
              solid: p.home ?? p.solid,
              regions: p.homeRegions ?? [],
              ...(p.homeGrew && { grew: p.homeGrew }),
            })),
          }
        : assembled || closed
          ? layOut(parts)
          : laid;
    const seen = meshes(shown.parts, d, colours);
    const changing = d.filamentSpools.some(isChanging);
    // Counted and coloured as they are printed, not as they are shown.
    const printed =
      shown === laid || (new Set(seen.map((p) => p.filament)).size < 2 && !changing)
        ? seen
        : meshes(laid.parts, d, colours);
    if (changing) band(d, laid.parts, printed, shown.parts, seen);
    const onBeds = Map.groupBy(printed, (p) => p.plate);
    return {
      parts: seen,
      changes: filamentChanges([...onBeds.values()], LAYER),
      beds: shown.beds,
      loose: together.length === 0,
      count: parts.length,
      prints: Math.max(1, laid.beds.length),
      printed: parts.reduce(
        (sum, p) => sum + printedVolume(p.solid.volume(), p.solid.surfaceArea(), SHELL),
        0,
      ),
    };
  };
  if (d.kind === "bin" || d.kind === "cabinet") {
    const bin = d.kind === "bin" ? buildBin(s, d, extras) : undefined;
    const { parts, decor } = bin ?? buildCabinet(s, d, extras);
    const inside = bin && insideOfBin(d, bin.room);
    return {
      ...made(parts),
      ...(inside && { inside }),
      notes: [...new Set([...notes(d), ...decor.notes, ...tooLarge(parts, d, bed)])],
      marks: decor.placed,
    };
  }
  const parts = buildParts(s, d);
  if (parts.length === 0) throw new Error("Nothing is left to print: every cell is left out.");
  return { ...made(parts), notes: [...notes(d), ...tooLarge(parts, d, bed)], marks: [] };
}

export const TOO_LARGE =
  "A part is larger than your print bed. Make it smaller, or choose another printer in the menu.";
/** Says so when a part has no room on the bed. A plate that is split says it by itself. */
const tooLarge = (parts: readonly Part[], d: Design, bed: Bed | undefined): string[] =>
  bed &&
  !(d.kind === "baseplate" && d.split) &&
  parts.some(({ solid }) => {
    const { min, max } = solid.boundingBox();
    return !solid.isEmpty() && !fitsBed(max[0] - min[0], max[1] - min[1], bed);
  })
    ? [TOO_LARGE]
    : [];

/** A small print to find the best value of a setting. */
export async function buildTest(wasm: Uint8Array, d: Design, key: FitKey): Promise<PartMesh[]> {
  const { parts, colours } = withFilaments(
    buildFitTest(new Shapes(await loadKernel(wasm)), d, key),
    d,
  );
  return meshes(layOut(parts).parts, d, colours);
}

/** A few layers of all that a drawer gets, to see whether it fits before it is printed. */
export async function buildDrawerPrint(
  wasm: Uint8Array,
  o: {
    plate: Design;
    bins: readonly { design: Design; name: string; count: number; pictures: Pictures }[];
    high: number;
    cutter?: Triangles;
    bed?: PrintBed;
  },
): Promise<Pick<Built, "parts" | "beds">> {
  const s = new Shapes(await loadKernel(wasm));
  const model = o.cutter && cutterSolid(s, o.cutter);
  const parts = buildDrawerTest(s, {
    plate: o.plate,
    bins: o.bins.map(({ pictures, ...bin }) => ({
      ...bin,
      extras: {
        pictures,
        ...(model && applies("cutterX", bin.design) && { cutter: model }),
      },
    })),
    high: o.high,
    bed: o.bed,
  });
  const laid = layOut(withFilaments(parts, o.plate).parts, o.bed);
  return { parts: meshes(laid.parts, o.plate, []), beds: laid.beds };
}

/** Corners the kernel keeps apart although they are one point, made one again. */
function joined(triangles: Uint32Array, from: Uint32Array, to: Uint32Array): Uint32Array {
  if (from.length === 0) return triangles;
  const same = new Map(Array.from(from, (v, i) => [v, to[i] ?? v]));
  return triangles.map((v) => same.get(v) ?? v);
}

/** Gives what is shown the colours its layers get where the parts are printed. */
function band(
  d: Design,
  laid: readonly Part[],
  printed: readonly PartMesh[],
  shown: readonly Part[],
  seen: readonly PartMesh[],
): void {
  const each = printed.map((mesh, i) => {
    const solid = laid[i]?.solid;
    const takes = solid ? printedVolume(solid.volume(), solid.surfaceArea(), SHELL) : 0;
    return {
      laid: byLayer(mesh, takes, { layer: LAYER, shell: SHELL, vase: false }),
      from: Math.floor(mesh.min[2] / LAYER + 1e-3),
      filament: mesh.filament - 1,
    };
  });
  const beds = [...Map.groupBy(printed.keys(), (i) => printed[i]?.plate ?? 0)]
    .sort(([a], [b]) => a - b)
    .map(([, on]) => on);
  const spools = d.filaments.map((colour, i) => ({ colour, ...(d.filamentSpools[i] ?? PLAIN) }));
  const colours = layerColours(each, beds, spools, PURGED);
  const of = new Map(laid.map(({ number }, i) => [number, colours[i]]));
  shown.forEach(({ number }, i) => {
    const [mesh, bands] = [seen[i], of.get(number)];
    if (mesh && bands) mesh.bands = bands;
  });
}

/**
 * The parts, each with the number of its filament, and the colours of all: those of the
 * list first, then every other colour.
 */
function withFilaments(parts: readonly Part[], d: Design) {
  const colours: (string | undefined)[] = [...d.filaments];
  while (colours.length < 2) colours.push(undefined);
  const slotOf = (part: Part): number => {
    // One that is no longer there leaves the second.
    if (part.filament !== undefined && part.filament <= colours.length) return part.filament - 1;
    if (part.colour === undefined) return part.inPlace ? 1 : 0;
    // One that changes its colour begins with this one, but is another.
    const found = colours.findIndex(
      (c, i) => c === part.colour && !isChanging(d.filamentSpools[i]),
    );
    return found < 0 ? colours.push(part.colour) - 1 : found;
  };
  return {
    parts: parts.map((p, number) => ({ ...p, number, filament: slotOf(p) + 1 })),
    colours,
  };
}

function meshes(
  parts: readonly (Part & { plate?: number })[],
  d: Design,
  colours: readonly (string | undefined)[],
): PartMesh[] {
  return parts.map((part) => {
    const { filament = 1 } = part;
    const slot = filament - 1;
    const colour = colours[slot];
    const finish = slot < d.filaments.length ? d.filamentFinishes[slot] : undefined;
    const filamentName = slot < d.filaments.length ? d.filamentNames[slot] : undefined;
    return {
      ...meshOf(part),
      filament,
      ...(colour !== undefined && { colour }),
      ...(filamentName && { filamentName }),
      ...(finish && { finish }),
    };
  });
}

function meshOf(part: Part & { plate?: number }): Omit<PartMesh, "filament"> {
  const status = part.solid.status();
  if (status !== "NoError")
    throw new Error(`${part.name}: the solid could not be made (${status})`);
  const mesh = part.solid.getMesh();
  const { min, max } = part.solid.boundingBox();
  return {
    name: part.name,
    positions: mesh.vertProperties,
    triangles: joined(mesh.triVerts, mesh.mergeFromVert, mesh.mergeToVert),
    volume: part.solid.volume(),
    inPlace: part.inPlace === true,
    min,
    max,
    regions: part.regions ?? [],
    plate: part.plate ?? 0,
    ...(part.grew && { grew: part.grew }),
  };
}

/** The outside size of the main part, for the line under the settings. */
export function outsideSize(d: Design): [number, number, number] {
  switch (d.kind) {
    case "bin": {
      const m = binSize(d);
      return [m.outer.x1 - m.outer.x0, m.outer.y1 - m.outer.y0, m.top];
    }
    case "baseplate": {
      const { outline } = plateLayout(d);
      return [outline.x1 - outline.x0, outline.y1 - outline.y0, 0];
    }
    case "walls": {
      const { cols, rows, step } = wallPlan(d);
      const more = onRim(d) ? 2 * clampOutside(d) : -GAP;
      return [cols * step + more, rows * step + more, wallTop(d)];
    }
    case "cabinet": {
      const c = cabinetSize(d);
      return [c.width, c.depth, c.height + (d.cabinetTop ? SOCKET_HEIGHT : 0)];
    }
  }
}

function notes(d: Design): string[] {
  const out: string[] = [];
  if (d.kind === "baseplate") {
    const layout = plateLayout(d);
    const { narrowest, outline } = layout;
    const corner = cornerOf(d, layout);
    if (d.edgeCorner > corner + 0.05)
      out.push(
        `The corner is only ${corner.toFixed(1)} mm round; there is no room for more. Make the outside edge wider.`,
      );
    if (
      d.fitDrawer &&
      (outline.x1 - outline.x0 + 2 * d.drawerGap > d.drawerWidth + 0.01 ||
        outline.y1 - outline.y0 + 2 * d.drawerGap > d.drawerDepth + 0.01)
    )
      out.push("The drawer is too small: not one unit fits beside its edge.");
    if (applies("edgeHeight", d) && d.edgeHeight > 0 && narrowest < MIN_RIM)
      out.push(`The rim is missing where the outside edge is narrower than ${MIN_RIM} mm.`);
  }
  if (d.kind === "baseplate" && d.split) {
    const { strips, large } = plateSplits(d, plateLayout(d));
    if (large)
      out.push("A piece is larger than the print bed. Add a split line or choose another bed.");
    if (d.borderStrips && !Object.values(strips).includes(true))
      out.push(
        `No border is wide enough for a strip: that takes ${MIN_STRIP} mm, and more above a rounded joint.`,
      );
    if (isStacked(d) && d.joints && d.joining === "click")
      out.push("Stacked plates are joined by keys: tabs would hang in the air.");
  }
  if (d.kind === "walls") {
    const { cols, rows, units } = wallPlan(d);
    if (cols * units < d.width || rows * units < d.depth)
      out.push("Half units need the half grid; this size is rounded down.");
    if (!d.eachOnce && pieceCount(d) > MOST_PIECES)
      out.push(
        `These are more than ${MOST_PIECES} parts, so each kind is made once; its name says how many you need.`,
      );
  }
  if (d.kind !== "bin") return out;
  const m = binSize(d);
  if (m.roof - m.floor < 5) {
    out.push("Hardly any room is left inside. Make the bin higher, or the floor or lid thinner.");
  }
  const cutIntoFloor = d.marks
    .filter((k) => k.on === "floor" && (k.style === "engraved" || k.style === "inlay"))
    .map((k) => Math.min(k.deep, deepestIn(d.floor)));
  if (hasHoles(d)) {
    if (holePlaces(d).length === 0) {
      out.push("No foot is large enough for a magnet or screw hole, so there are none.");
    }
    if (holeTop(d) > m.floor - Math.max(0, ...cutIntoFloor) - KEPT)
      out.push(
        "The holes in the base go through the floor. Make them shallower or the floor thicker.",
      );
  }
  if (d.base !== "flat" && feetOf(d).some((f) => Math.min(f.x1 - f.x0, f.y1 - f.y0) < MIN_FOOT)) {
    out.push("Some feet are too small to print well.");
  }
  if (d.lip === "none" && d.lid !== "none" && d.lid !== "sliding" && d.lid !== "click") {
    out.push("This lid sits in the stacking lip; without the lip it only lies on top.");
  }
  if (d.wall < 0.8) out.push("Walls thinner than 0.8 mm need a printer set up for them.");
  return out;
}
