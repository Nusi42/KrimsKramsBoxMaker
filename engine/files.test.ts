// The files that leave the program.
import { writeStep } from "./step.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { build, type PartMesh } from "./build.ts";
import { openHash, toDesign, toHash } from "./design.ts";
import { FORMATS, nameOf, writeFile } from "./files.ts";
import { flatFaces } from "./step.ts";
import { readStl, writeStl, type Triangles } from "../kit/print/stl.ts";
import { design, wasm } from "./testing.ts";
import { crc32 } from "../kit/print/zip.ts";

const { parts } = await build(
  wasm,
  design({
    width: 1,
    depth: 1,
    heightUnits: 3,
    wallPattern: "honeycomb",
    label: "full",
    labelText: "A&B",
    labelStyle: "part",
    lid: "flat",
  }),
);
const text = (b: Uint8Array) => new TextDecoder().decode(b);

function volume({ positions: p, triangles: t }: Triangles): number {
  let sum = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((x) => p[(t[i + k] ?? 0) * 3 + x] ?? 0));
    if (!a || !b || !c) continue;
    const [ax = 0, ay = 0, az = 0] = a;
    const [bx = 0, by = 0, bz = 0] = b;
    const [cx = 0, cy = 0, cz = 0] = c;
    sum += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return sum / 6;
}

/** Every edge is walked once each way: the mesh is closed. */
function assertClosed(m: Triangles, name: string) {
  const edges = new Set<string>();
  for (let i = 0; i < m.triangles.length; i++) {
    const to = i % 3 === 2 ? i - 2 : i + 1;
    const key = `${m.triangles[i]} ${m.triangles[to]}`;
    assert.ok(!edges.has(key), `${name}: an edge twice`);
    edges.add(key);
  }
  for (const e of edges)
    assert.ok(edges.has(e.split(" ").reverse().join(" ")), `${name}: an open edge`);
}

/** The files in a ZIP, checked against their sums. */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  const out = new Map<string, Uint8Array>();
  let at = 0;
  while (v.getUint32(at, true) === 0x04034b50) {
    const packed = v.getUint32(at + 18, true);
    const from = at + 30 + v.getUint16(at + 26, true);
    const data = inflateRawSync(bytes.subarray(from, from + packed));
    assert.equal(crc32(data), v.getUint32(at + 14, true));
    assert.equal(data.length, v.getUint32(at + 22, true));
    out.set(text(bytes.subarray(at + 30, from)), data);
    at = from + packed;
  }
  assert.equal(v.getUint32(at, true), 0x02014b50);
  return out;
}

test("the sum of a ZIP entry is the usual CRC-32", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("parts are closed meshes on the bed that do not overlap", () => {
  assert.deepEqual(
    parts.map((p) => p.name),
    ["bin", "label-text", "lid"],
  );
  for (const p of parts) assertClosed(p, p.name);
  const [bin, words, lid] = parts as [PartMesh, PartMesh, PartMesh];
  assert.ok(Math.abs(bin.min[2]) < 1e-6 && Math.abs(lid.min[2]) < 1e-6);
  assert.ok(bin.max[0] < lid.min[0] || bin.max[1] < lid.min[1]);
  assert.ok(words.min[0] > bin.min[0] && words.max[0] < bin.max[0] && words.min[2] > 10);
});

test("an STL holds the same solid", () => {
  const [bin] = parts;
  assert.ok(bin);
  const back = readStl(writeStl("test", [bin]));
  assert.equal(back.triangles.length, bin.triangles.length);
  assert.ok(Math.abs(volume(back) - bin.volume) < 0.5);
});

test("text STL files are read, others refused", () => {
  const facet =
    "facet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1e0 0 0\nvertex 0 1 0\nendloop\nendfacet";
  const mesh = readStl(new TextEncoder().encode(`solid x\n${facet}\nendsolid x`));
  assert.deepEqual([...mesh.triangles], [0, 1, 2]);
  assert.throws(() => readStl(new TextEncoder().encode("PK not a model")), /not an STL/);
  assert.throws(() => readStl(new Uint8Array(0)), /not an STL/);
});

test("a 3MF names its parts and keeps the letters on the bin", async () => {
  const file = await writeFile({ parts }, "3mf", "a <b>");
  const files = unzip(file.bytes);
  assert.deepEqual(
    [...files.keys()],
    ["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model", "Metadata/model_settings.config"],
  );
  const model = text(files.get("3D/3dmodel.model") ?? new Uint8Array());
  assert.match(model, /unit="millimeter"/);
  assert.match(model, /a &lt;b&gt;/);
  assert.match(
    model,
    /<components><component objectid="2"\/><component objectid="3"\/><\/components>/,
  );
  // What slicers read names and filaments from: the letters from the second one.
  const settings = text(files.get("Metadata/model_settings.config") ?? new Uint8Array());
  assert.match(
    settings,
    /<part id="3" [^>]*><metadata key="name" value="label-text"\/><metadata key="extruder" value="2"\/>/,
  );
  // Two things on the plate: the bin with its letters, and the lid.
  assert.equal(model.match(/<item /g)?.length, 2);
  assert.equal(
    model.match(/<triangle /g)?.length,
    parts.reduce((n, p) => n + p.triangles.length / 3, 0),
  );
});

test("several parts as STL come in a ZIP, one part alone does not", async () => {
  const many = await writeFile({ parts }, "stl", "x");
  assert.equal(many.name, "x.zip");
  assert.deepEqual([...unzip(many.bytes).keys()], ["bin.stl", "label-text.stl", "lid.stl"]);
  assert.equal((await writeFile({ parts: parts.slice(0, 1) }, "stl", "x")).name, "x.stl");
});

test("a STEP file keeps names in every script", async () => {
  const { parts } = await build(wasm, design({ width: 1, depth: 1 }));
  const [part] = parts;
  assert.ok(part);
  const text = new TextDecoder().decode(writeStep([{ ...part, name: "ビン-2 o'k \\" }], "Kiste ü"));
  assert.ok(text.includes("'\\X2\\30D3\\X0\\\\X2\\30F3\\X0\\-2 o''k \\\\'"));
  assert.ok(text.includes("'Kiste \\X2\\00FC\\X0\\'"));
});

test("a STEP file has whole faces, all closed", async () => {
  const [bin] = parts;
  assert.ok(bin);
  const faces = flatFaces(bin);
  assert.ok(faces.length < bin.triangles.length / 3 / 1.5);
  const edges = new Map<string, number>();
  for (const f of faces) {
    for (const loop of f.loops) {
      loop.forEach((v, i) => {
        const key = `${v} ${loop[(i + 1) % loop.length]}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      });
    }
  }
  for (const [key, n] of edges) {
    assert.equal(n, 1);
    assert.ok(edges.has(key.split(" ").reverse().join(" ")));
  }
  const step = text((await writeFile({ parts }, "step", "x")).bytes);
  assert.equal(step.match(/MANIFOLD_SOLID_BREP/g)?.length, 3);
  // Every reference points at a line that exists.
  const count = step.match(/^#\d+=/gm)?.length ?? 0;
  for (const m of step.matchAll(/#(\d+)/g)) assert.ok(Number(m[1]) >= 1 && Number(m[1]) <= count);
});

test("every format writes a file named after the design", async () => {
  for (const { value } of FORMATS) {
    const f = await writeFile({ parts: parts.slice(0, 1) }, value, nameOf(design({ width: 1.5 })));
    assert.equal(f.name, `bin-1.5x2x6.${value}`);
    assert.ok(f.bytes.length > 1000);
  }
});

test("a drawer of a free size gives its size to the name, not the unused grid units", () => {
  const size = { customSize: true, outsideWidth: 300, outsideDepth: 400 };
  assert.equal(nameOf(design({ kind: "cabinet", ...size })), "cabinet-300x400mm-3-drawers");
  assert.equal(nameOf(design({ kind: "bin", ...size })), "bin-300x400mmx6");
  assert.equal(nameOf(design({ kind: "walls", ...size })), nameOf(design({ kind: "walls" })));
});

test("a design is told what it cannot have", async () => {
  const notes = async (over: Parameters<typeof design>[0]) =>
    (await build(wasm, design(over))).notes.join(" ");
  assert.equal(await notes({}), "");
  assert.match(await notes({ screws: true, screwDepth: 12 }), /through the floor/);
  assert.match(await notes({ feet: "4", magnets: "glue" }), /^No foot is large enough[^.]*\.$/);
  // On a larger grid even a quarter foot has room.
  assert.equal(await notes({ feet: "4", magnets: "glue", pitch: 100 }), "");
  assert.match(await notes({ heightUnits: 1 }), /Hardly any room/);
  // Too many openings, then walls too low for any, then a pattern that fits.
  const tiny = { width: 10, depth: 10, patternCell: 2, patternRib: 0.8 } as const;
  const walls = { ...tiny, heightUnits: 20, wallPattern: "honeycomb" } as const;
  assert.match(await notes(walls), /No wall pattern on this side: front, back, left, right/);
  assert.match(await notes({ heightUnits: 2, wallPattern: "honeycomb" }), /No wall pattern/);
  assert.equal(await notes({ wallPattern: "honeycomb", floorPattern: "honeycomb" }), "");
  assert.match(await notes({ ...tiny, base: "flat", floorPattern: "honeycomb" }), /no pattern/);
  assert.match(await notes({ interior: "holes", holeSize: 99 }), /Not one hole fits/);
  assert.match(
    await notes({ interior: "holes", width: 10, depth: 10, holeSize: 2, holeSpacing: 1 }),
    /no holes: \d+ are too many, 6000 is the most/,
  );
  await assert.rejects(
    build(wasm, design({ kind: "baseplate", width: 1, depth: 1, plateCells: ["0.0"] })),
    /Nothing is left to print/,
  );
});

test("a model that is not closed is refused in plain words", async () => {
  const open = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    triangles: new Uint32Array([0, 1, 2]),
  };
  await assert.rejects(
    build(wasm, design({ interior: "solid" }), { cutter: open }),
    /cannot be cut out/,
  );
});

test("the user's names of the filaments are in the 3MF, and in a link", async () => {
  const d = toDesign({
    kind: "bin",
    filaments: ["#d9b98a", "#161616"],
    filamentNames: ["Sand & <sea>", ""],
  });
  // One without a name at the end is none.
  assert.deepEqual(d.filamentNames, ["Sand & <sea>"]);
  assert.deepEqual(openHash(toHash(d))?.design.filamentNames, d.filamentNames);
  // What is no finish is matt, and matt at the end is not written.
  const filamentFinishes = ["silk", "gold", "translucent", "matt"];
  const shiny = toDesign({ ...d, filaments: ["#d9b98a", "#161616", "#ffffff"], filamentFinishes });
  assert.deepEqual(shiny.filamentFinishes, ["silk", "matt", "translucent"]);
  assert.deepEqual(openHash(toHash(shiny))?.design.filamentFinishes, shiny.filamentFinishes);
  const built = await build(wasm, shiny);
  assert.equal(built.parts[0]?.finish, "silk");
  const { bytes } = await writeFile(await build(wasm, d), "3mf", "x");
  const model = text(unzip(bytes).get("3D/3dmodel.model") ?? new Uint8Array());
  assert.match(model, /<base name="Sand &amp; &lt;sea&gt;" displaycolor="#d9b98a/i);
});

test("filament changes are counted as it is printed, however it is shown", async () => {
  const one = await build(wasm, design({}));
  assert.equal(one.changes, 0);
  const d = { kind: "cabinet", marks: [{ on: "cabinet-right", text: "A", style: "part" }] };
  const [laid, assembled] = await Promise.all(
    [false, true].map((together) => build(wasm, toDesign(d), { assembled: together })),
  );
  assert.ok((laid?.changes ?? 0) > 0);
  assert.equal(laid?.changes, assembled?.changes);
});
