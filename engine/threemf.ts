// 3MF files: millimetres, one object per part, each with its filament.
import type { PartMesh } from "./build.ts";
import { zip } from "./zip.ts";

const CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const MODEL = "application/vnd.ms-package.3dmanufacturing-3dmodel+xml";
/** The materials' id; objects count on from it. */
const MATERIALS = 1;
/** The colours of a design that names none: the page's orange, and white on it. */
const BODY = "#E8743B";
const SECOND = "#FFFFFF";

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

/** The parts by their object's number, those that belong together in one group. */
function grouped(
  parts: readonly PartMesh[],
): { id: number; own: { id: number; part: PartMesh }[] }[] {
  const groups: { id: number; part: PartMesh }[][] = [];
  parts.forEach((part, i) => {
    const one = { id: MATERIALS + 1 + i, part };
    if (part.inPlace) groups.at(-1)?.push(one);
    else groups.push([one]);
  });
  let next = MATERIALS + 1 + parts.length;
  // One thing on the plate made of several bodies gets a number of its own.
  return groups.map((own) => ({ id: own.length > 1 ? next++ : (own[0]?.id ?? 0), own }));
}

/**
 * What Bambu Studio reads names and filaments from. It does not
 * take either from the standard's own places.
 */
export function settingsXml(parts: readonly PartMesh[]): string {
  const data = (key: string, value: string | number) =>
    `<metadata key="${key}" value="${escape(String(value))}"/>`;
  const of = (part: PartMesh | undefined) =>
    data("name", part?.name ?? "") + data("extruder", part?.filament ?? 1);
  const objects = grouped(parts).map(
    ({ id, own }) =>
      `<object id="${id}">${of(own[0]?.part)}${own
        .map((o) => `<part id="${o.id}" subtype="normal_part">${of(o.part)}</part>`)
        .join("")}</object>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<config>${objects.join("")}</config>`;
}

export function modelXml(parts: readonly PartMesh[], title: string): string {
  // The build plate starts at 0, 0.
  const left = Math.min(...parts.map((p) => p.min[0]));
  const front = Math.min(...parts.map((p) => p.min[1]));
  const slots = [...new Set(parts.map((p) => p.filament))].sort((a, b) => a - b);
  const bases = slots.map((slot) => {
    const colour = parts.find((p) => p.filament === slot)?.colour;
    return `<base name="Filament ${slot}" displaycolor="${colour?.toUpperCase() ?? (slot === 1 ? BODY : SECOND)}"/>`;
  });
  const groups = grouped(parts);
  const objects = groups.flatMap(({ own }) =>
    own.map(
      ({ id, part }) =>
        `<object id="${id}" type="model" name="${escape(part.name)}" pid="${MATERIALS}" pindex="${slots.indexOf(part.filament)}">${meshXml(part)}</object>`,
    ),
  );
  const items = groups.map(({ id, own }) => {
    if (own.length > 1) {
      const components = own.map((o) => `<component objectid="${o.id}"/>`).join("");
      objects.push(
        `<object id="${id}" type="model"><components>${components}</components></object>`,
      );
    }
    return `<item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${-left} ${-front} 0"/>`;
  });
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="${CORE}">` +
    `<metadata name="Title">${escape(title)}</metadata><metadata name="Application">KrimsKramsBoxMaker</metadata>` +
    `<resources><basematerials id="${MATERIALS}">${bases.join("")}</basematerials>` +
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
        `${head}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="${MODEL}"/><Default Extension="config" ContentType="text/xml"/></Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      bytes: text(
        `${head}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
      ),
    },
    { name: "3D/3dmodel.model", bytes: text(modelXml(parts, title)) },
    { name: "Metadata/model_settings.config", bytes: text(settingsXml(parts)) },
  ]);
}
