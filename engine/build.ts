// From a design to meshes: what the page's worker and the tests call.
import { feetOf, holePlaces } from "./base.ts";
import { buildBaseplate, cornerOf, plateLayout } from "./baseplate.ts";
import { binSize, buildBin, deepestIn } from "./bin.ts";
import { buildCabinet, cabinetSize } from "./cabinet.ts";
import type { PlacedMark, Pictures } from "./decor.ts";
import type { Design } from "./fields.ts";
import { loadKernel } from "./kernel.ts";
import { layOut, type Part } from "./parts.ts";
import { Shapes, type Manifold } from "./shapes.ts";
import type { Triangles } from "./stl.ts";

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
  min: [number, number, number];
  max: [number, number, number];
}

export interface Built {
  parts: PartMesh[];
  /** What the design asks for and does not get, in plain words. */
  notes: string[];
  /** Where the texts and pictures lie. */
  marks: PlacedMark[];
}

/** What a design needs besides its settings. */
export interface Extras {
  cutter?: Manifold;
  pictures?: Pictures;
}

export function buildParts(s: Shapes, d: Design, extras: Extras = {}): Part[] {
  switch (d.kind) {
    case "bin":
      return buildBin(s, d, extras).parts;
    case "baseplate":
      return buildBaseplate(s, d);
    case "cabinet":
      return buildCabinet(s, d);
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
  { cutter, pictures = new Map() }: { cutter?: Triangles; pictures?: Pictures } = {},
): Promise<Built> {
  const s = new Shapes(await loadKernel(wasm));
  if (d.kind !== "bin") {
    return { parts: meshes(layOut(buildParts(s, d)), d), notes: notes(d), marks: [] };
  }
  const model = cutter && d.interior === "solid" ? cutterSolid(s, cutter) : undefined;
  const { parts, decor } = buildBin(s, d, { pictures, ...(model && { cutter: model }) });
  return {
    parts: meshes(layOut(parts), d),
    notes: [...notes(d), ...decor.notes],
    marks: decor.placed,
  };
}

/** Corners the kernel keeps apart although they are one point, made one again. */
function joined(triangles: Uint32Array, from: Uint32Array, to: Uint32Array): Uint32Array {
  if (from.length === 0) return triangles;
  const same = new Map(Array.from(from, (v, i) => [v, to[i] ?? v]));
  return triangles.map((v) => same.get(v) ?? v);
}

/** The meshes, each with its filament: those of the list first, then every other colour. */
function meshes(parts: readonly Part[], d: Design): PartMesh[] {
  const slots: (string | undefined)[] = [...d.filaments];
  while (slots.length < 2) slots.push(undefined);
  return parts.map((part) => {
    let slot = part.inPlace ? 1 : 0;
    if (part.colour !== undefined) {
      slot = slots.indexOf(part.colour);
      if (slot < 0) slot = slots.push(part.colour) - 1;
    }
    const colour = slots[slot];
    return { ...meshOf(part), filament: slot + 1, ...(colour !== undefined && { colour }) };
  });
}

function meshOf(part: Part): Omit<PartMesh, "filament"> {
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
    case "cabinet": {
      const c = cabinetSize(d);
      return [c.width, c.depth, c.height];
    }
  }
}

function notes(d: Design): string[] {
  const out: string[] = [];
  if (d.kind === "baseplate") {
    const { narrowest, outline } = plateLayout(d);
    const rounded = (what: string, wanted: number, got: number) => {
      if (wanted > got + 0.05)
        out.push(
          `${what} is only ${got.toFixed(1)} mm round; more would cut into the grid. Make the outside edge wider.`,
        );
    };
    rounded("The corner", d.edgeCorner, cornerOf(d, narrowest));
    if (
      d.fitDrawer &&
      (outline.x1 - outline.x0 > d.drawerWidth + 0.01 ||
        outline.y1 - outline.y0 > d.drawerDepth + 0.01)
    )
      out.push("The drawer is too small: not one unit fits beside its edge.");
    if (d.edgeHeight > 0 && narrowest < 0.8)
      out.push("The rim is missing where the outside edge is narrower than 0.8 mm.");
  }
  if (d.kind !== "bin") return out;
  const m = binSize(d);
  if (m.roof - m.floor < 5) {
    out.push("Hardly any room is left inside. Make the bin higher, or the floor or lid thinner.");
  }
  const cutIntoFloor = d.marks
    .filter((k) => k.on === "floor" && (k.style === "engraved" || k.style === "inlay"))
    .map((k) => Math.min(k.deep, deepestIn(d.floor)));
  if (d.base === "standard" && (d.magnets !== "none" || d.screws)) {
    if (holePlaces(d).length === 0) {
      out.push("No foot is large enough for a magnet or screw hole, so there are none.");
    }
    const deep = Math.max(
      d.screws ? d.screwDepth : 0,
      d.magnets === "none"
        ? 0
        : d.magnetDepth + (d.magnets === "enclosed" || d.magnets === "side" ? 0.4 : 0),
    );
    if (deep > m.floor - Math.max(0, ...cutIntoFloor) - 0.4)
      out.push(
        "The holes in the base go through the floor. Make them shallower or the floor thicker.",
      );
  }
  if (d.base === "standard" && d.magnets !== "none" && d.feet === "4") {
    out.push("Quarter-grid feet have no room for magnets.");
  }
  if (d.base !== "flat" && feetOf(d).some((f) => Math.min(f.x1 - f.x0, f.y1 - f.y0) < 8)) {
    out.push("Some feet are too small to print well.");
  }
  if (d.lip === "none" && (d.lid === "flat" || d.lid === "stackable")) {
    out.push("This lid sits in the stacking lip; without the lip it only lies on top.");
  }
  if (d.wall < 0.8) out.push("Walls thinner than 0.8 mm need a printer set up for them.");
  return out;
}
