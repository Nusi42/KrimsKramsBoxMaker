// 3MF files: millimetres, one object per part, and letters in their own colour.
import type { PartMesh } from "./build.ts";
import { zip } from "./zip.ts";

const CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const MODEL = "application/vnd.ms-package.3dmanufacturing-3dmodel+xml";
/** The materials' id; objects count on from it. */
const MATERIALS = 1;

const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );

function meshXml(part: PartMesh): string {
  const out: string[] = ["<mesh><vertices>"];
  const p = part.positions;
  for (let i = 0; i < p.length; i += 3) {
    out.push(`<vertex x="${p[i]}" y="${p[i + 1]}" z="${p[i + 2]}"/>`);
  }
  out.push("</vertices><triangles>");
  const t = part.triangles;
  for (let i = 0; i < t.length; i += 3) {
    out.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`);
  }
  out.push("</triangles></mesh>");
  return out.join("");
}

export function modelXml(parts: readonly PartMesh[], title: string): string {
  // The build plate starts at 0, 0.
  const left = Math.min(...parts.map((p) => p.min[0]));
  const front = Math.min(...parts.map((p) => p.min[1]));
  const objects: string[] = [];
  const groups: number[][] = [];
  parts.forEach((part, i) => {
    const id = MATERIALS + 1 + i;
    objects.push(
      `<object id="${id}" type="model" name="${escape(part.name)}" pid="${MATERIALS}" pindex="${part.inPlace ? 1 : 0}">${meshXml(part)}</object>`,
    );
    if (part.inPlace) groups.at(-1)?.push(id);
    else groups.push([id]);
  });
  let next = MATERIALS + 1 + parts.length;
  const items = groups.map((ids) => {
    let id = ids[0];
    if (ids.length > 1) {
      // One thing on the plate made of several bodies, each with its filament.
      id = next++;
      const components = ids.map((c) => `<component objectid="${c}"/>`).join("");
      objects.push(
        `<object id="${id}" type="model"><components>${components}</components></object>`,
      );
    }
    return `<item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${-left} ${-front} 0"/>`;
  });
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="${CORE}">` +
    `<metadata name="Title">${escape(title)}</metadata><metadata name="Application">KrimsKramsBoxMaker</metadata>` +
    `<resources><basematerials id="${MATERIALS}"><base name="Body" displaycolor="#E8743B"/><base name="Text" displaycolor="#FFFFFF"/></basematerials>` +
    `${objects.join("")}</resources><build>${items.join("")}</build></model>`
  );
}

export function write3mf(
  parts: readonly PartMesh[],
  title: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const text = (s: string) => new TextEncoder().encode(s);
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n`;
  return zip([
    {
      name: "[Content_Types].xml",
      bytes: text(
        `${head}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="${MODEL}"/></Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      bytes: text(
        `${head}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
      ),
    },
    { name: "3D/3dmodel.model", bytes: text(modelXml(parts, title)) },
  ]);
}
