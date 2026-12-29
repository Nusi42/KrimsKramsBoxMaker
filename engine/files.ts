// The files a design is saved as.
import type { PartMesh } from "./build.ts";
import { applies, type Design } from "./fields.ts";
import { writeStep } from "./step.ts";
import { writeStl } from "../kit/print/stl.ts";
import { PROGRAM, write3mf } from "./threemf.ts";
import { zip, type ZipEntry } from "../kit/print/zip.ts";

export const FORMATS = [
  { value: "3mf", label: "3MF", help: "For slicers: all parts, named, in millimetres" },
  { value: "stl", label: "STL", help: "For any slicer; several parts come as a ZIP" },
  { value: "step", label: "STEP", help: "For CAD programs; round shapes are made of flat strips" },
  { value: "obj", label: "OBJ", help: "For Blender and other 3D programs" },
] as const;
export type Format = (typeof FORMATS)[number]["value"];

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

function writeObj(parts: readonly PartMesh[]): Uint8Array<ArrayBuffer> {
  const out = ["# KrimsKramsBoxMaker, millimetres"];
  let before = 1;
  for (const part of parts) {
    out.push(`o ${part.name}`);
    const p = part.positions;
    for (let i = 0; i < p.length; i += 3) out.push(`v ${p[i]} ${p[i + 1]} ${p[i + 2]}`);
    const t = part.triangles;
    for (let i = 0; i < t.length; i += 3) {
      out.push(`f ${[0, 1, 2].map((c) => (t[i + c] ?? 0) + before).join(" ")}`);
    }
    before += p.length / 3;
  }
  return new TextEncoder().encode(`${out.join("\n")}\n`);
}

/** Every part as an STL file of its own. */
const stlFiles = (parts: readonly PartMesh[], folder = ""): ZipEntry[] =>
  parts.map((p) => ({ name: `${folder}${p.name}.stl`, bytes: writeStl(PROGRAM, [p]) }));

/** Several designs in one ZIP, every part a file of its own where it has to be. */
export async function writeAll(
  designs: readonly { name: string; parts: readonly PartMesh[] }[],
  format: Format,
  name: string,
): Promise<ZipEntry> {
  const files: ZipEntry[] = [];
  for (const d of designs) {
    if (format === "stl" && d.parts.length > 1) files.push(...stlFiles(d.parts, `${d.name}/`));
    else files.push(await writeFile(d.parts, format, d.name));
  }
  return { name: `${name}.zip`, bytes: await zip(files) };
}

/** The parts as one file to save, a ZIP where the format holds only one part. */
export async function writeFile(
  parts: readonly PartMesh[],
  format: Format,
  name: string,
): Promise<ZipEntry> {
  switch (format) {
    case "3mf":
      return { name: `${name}.3mf`, bytes: await write3mf(parts, name) };
    case "step":
      return { name: `${name}.step`, bytes: writeStep(parts, name) };
    case "obj":
      return { name: `${name}.obj`, bytes: writeObj(parts) };
    case "stl":
      if (parts.length <= 1) return { name: `${name}.stl`, bytes: writeStl(PROGRAM, parts) };
      return { name: `${name}.zip`, bytes: await zip(stlFiles(parts)) };
  }
}
