// The files a design is saved as.
import type { PartMesh } from "./build.ts";
import { applies, type Design } from "./fields.ts";
import { grouped, type BedPlace } from "./parts.ts";
import { PROGRAM } from "./program.ts";
import { BODY_COLOUR, SECOND_COLOUR } from "./spec.ts";
import { writeStep } from "./step.ts";
import { writeObj } from "../kit/print/obj.ts";
import { writeStl } from "../kit/print/stl.ts";
import { write3mf } from "../kit/print/threemf.ts";
import { zip, type ZipEntry } from "../kit/print/zip.ts";

export const FORMATS = [
  { value: "3mf", label: "3MF", help: "For slicers: all parts, named, in millimetres" },
  { value: "stl", label: "STL", help: "For any slicer; several parts come as a ZIP" },
  { value: "step", label: "STEP", help: "For CAD programs; round shapes are made of flat strips" },
  { value: "obj", label: "OBJ", help: "For Blender and other 3D programs" },
] as const;
export type Format = (typeof FORMATS)[number]["value"];

/** The parts of a design, and the print beds they lie on where those are known. */
export interface ToSave {
  parts: readonly PartMesh[];
  beds?: readonly BedPlace[];
}

/** A file name that says what is inside: `bin-2x3x6`. */
export function nameOf(d: Design): string {
  const mm = (n: number) => `${Number(n.toFixed(1))}`;
  const size = applies("outsideWidth", d)
    ? `${mm(d.outsideWidth)}x${mm(d.outsideDepth)}mm`
    : `${d.width}x${d.depth}`;
  switch (d.kind) {
    case "bin":
      return `bin-${size}x${d.heightMode === "units" ? d.heightUnits : `${mm(d.height)}mm`}`;
    case "baseplate":
      return d.fitDrawer
        ? `baseplate-${Math.round(d.drawerWidth)}x${Math.round(d.drawerDepth)}mm`
        : `baseplate-${size}`;
    case "walls":
      return `walls-${size}x${d.heightUnits}`;
    case "cabinet":
      return `cabinet-${size}-${d.drawers}-drawers`;
  }
}

/** The parts on one plate; those in place on another are one thing with it. */
function threemf(
  parts: readonly PartMesh[],
  title: string,
  bed?: BedPlace,
): Promise<Uint8Array<ArrayBuffer>> {
  // The build plate starts at 0, 0. Without a known one the parts lie in its corner.
  const [x, y] = [0, 1].map((a) =>
    bed
      ? (bed.size[a] ?? 0) / 2 - (bed.middle[a] ?? 0)
      : -Math.min(...parts.map((p) => p.min[a] ?? 0)),
  ) as [number, number];
  const slots = [...new Set(parts.map((p) => p.filament))].sort((a, b) => a - b);
  const things = grouped(parts).map((bodies) => ({ name: bodies[0]?.name ?? "", bodies }));
  return write3mf({
    program: PROGRAM,
    title,
    filaments: slots.map((number) => ({
      number,
      name: parts.find((p) => p.filament === number)?.filamentName ?? `Filament ${number}`,
      colour:
        parts.find((p) => p.filament === number)?.colour ??
        (number === 1 ? BODY_COLOUR : SECOND_COLOUR),
    })),
    things,
    items: things.map((_, thing) => ({ thing, turned: false, x, y })),
    changes: [],
  });
}

/** A file for each plate. */
const plateFiles = ({ parts, beds = [] }: ToSave, name: string): Promise<ZipEntry>[] =>
  beds.length <= 1
    ? [threemf(parts, name, beds[0]).then((bytes) => ({ name: `${name}.3mf`, bytes }))]
    : beds.map(async (bed, i) => {
        const title = `${name}-plate-${i + 1}`;
        const own = parts.filter((p) => p.plate === i);
        return { name: `${title}.3mf`, bytes: await threemf(own, title, bed) };
      });

/** Every part as an STL file of its own. */
const stlFiles = (parts: readonly PartMesh[], folder = ""): ZipEntry[] =>
  parts.map((p) => ({ name: `${folder}${p.name}.stl`, bytes: writeStl(PROGRAM, [p]) }));

/** Several designs in one ZIP, every part a file of its own where it has to be. */
export async function writeAll(
  designs: readonly (ToSave & { name: string })[],
  format: Format,
  name: string,
): Promise<ZipEntry> {
  const files: ZipEntry[] = [];
  for (const d of designs) {
    if (format === "stl" && d.parts.length > 1) files.push(...stlFiles(d.parts, `${d.name}/`));
    else if (format === "3mf") files.push(...(await Promise.all(plateFiles(d, d.name))));
    else files.push(await writeFile(d, format, d.name));
  }
  return { name: `${name}.zip`, bytes: await zip(files) };
}

/** The parts as one file to save, a ZIP where the format holds only one part or plate. */
export async function writeFile(
  { parts, beds = [] }: ToSave,
  format: Format,
  name: string,
): Promise<ZipEntry> {
  switch (format) {
    case "3mf": {
      const files = await Promise.all(plateFiles({ parts, beds }, name));
      const [only] = files;
      return files.length === 1 && only ? only : { name: `${name}.zip`, bytes: await zip(files) };
    }
    case "step":
      return { name: `${name}.step`, bytes: writeStep(parts, name) };
    case "obj":
      return { name: `${name}.obj`, bytes: writeObj(PROGRAM, parts) };
    case "stl":
      if (parts.length <= 1) return { name: `${name}.stl`, bytes: writeStl(PROGRAM, parts) };
      return { name: `${name}.zip`, bytes: await zip(stlFiles(parts)) };
  }
}
