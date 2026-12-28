// Builds and writes files off the page's thread, so the page never stops.
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { build, type Built, type PartMesh } from "../engine/build.ts";
import type { Design } from "../engine/design.ts";
import { sharpEdges } from "../engine/edges.ts";
import { writeAll, writeFile, type Format } from "../engine/files.ts";
import type { Pixels } from "../engine/picture.ts";
import type { Triangles } from "../engine/stl.ts";
import type { ZipEntry } from "../engine/zip.ts";
import { messageOf } from "./message.ts";

export interface Preview extends Built {
  /** For every part, the lines drawn over it. */
  edges: Float32Array[];
  /** Of a drawer: which of its `Standing`s each part belongs to. */
  owners?: number[];
}

export interface Job {
  design: Design;
  cutter?: Triangles;
  /** Without an ending. */
  name: string;
}

/** A part of a drawer: the middle of a bin from the middle of the grid, in mm. */
export interface Standing {
  design: Design;
  x: number;
  y: number;
  /** One of the page's own colours. */
  colour?: string;
}

export type Request =
  | { id: number; do: "drawer"; all: Standing[]; cutter?: Triangles; model: number }
  | { id: number; do: "show"; design: Design; assembled: boolean; cutter?: Triangles }
  | { id: number; do: "save"; jobs: Job[]; format: Format; name: string };
export type Answer = { id: number } & ({ ok: Preview | ZipEntry } | { error: string });

const wasm = fetch(wasmUrl)
  .then((r) => r.arrayBuffer())
  .then((b) => new Uint8Array(b));

/** Pictures of the last design, decoded once. */
let decoded = new Map<string, Pixels>();

async function decode(address: string): Promise<Pixels | undefined> {
  try {
    const picture = await createImageBitmap(await (await fetch(address)).blob());
    const { width, height } = picture;
    const canvas = new OffscreenCanvas(width, height).getContext("2d");
    if (!canvas) return undefined;
    canvas.drawImage(picture, 0, 0);
    return { width, height, data: canvas.getImageData(0, 0, width, height).data };
  } catch {
    // The engine says which one it misses.
    return undefined;
  }
}

async function picturesOf(design: Design): Promise<Map<string, Pixels>> {
  const found = new Map<string, Pixels>();
  for (const { kind, picture } of design.marks) {
    if (kind !== "picture" || picture === "" || found.has(picture)) continue;
    const pixels = decoded.get(picture) ?? (await decode(picture));
    if (pixels) found.set(picture, pixels);
  }
  return (decoded = found);
}

const make = async (design: Design, cutter?: Triangles, assembled = false) =>
  build(await wasm, design, {
    assembled,
    pictures: await picturesOf(design),
    ...(cutter && { cutter }),
  });

async function show(design: Design, assembled: boolean, cutter?: Triangles): Promise<Preview> {
  const built = await make(design, cutter, assembled);
  return { ...built, edges: built.parts.map(sharpEdges) };
}

/** The parts of the last drawer, each built once. */
let known = new Map<string, Preview>();

/** Everything of a drawer where it stands. Lids and loose dividers would only hide the inside. */
async function drawer(all: Standing[], model: number, cutter?: Triangles): Promise<Preview> {
  const owners: number[] = [];
  const out: Preview = { parts: [], edges: [], owners, notes: [], marks: [], count: 0, volume: 0 };
  const used: typeof known = new Map();
  for (const [owner, { design, x, y, colour }] of all.entries()) {
    const key = `${model} ${JSON.stringify(design)}`;
    let one = used.get(key) ?? known.get(key);
    if (!one) {
      try {
        one = await show(design, false, cutter);
      } catch (e) {
        one = { ...out, parts: [], edges: [], notes: [messageOf(e)] };
      }
    }
    used.set(key, one);
    out.notes.push(...one.notes.filter((n) => !out.notes.includes(n)));
    const [first, ...rest] = one.parts;
    if (!first) continue;
    const by = [
      x - (first.min[0] + first.max[0]) / 2,
      y - (first.min[1] + first.max[1]) / 2,
      0,
    ] as const;
    const move = (from: Float32Array) => from.map((n, i) => n + (by[i % 3] ?? 0));
    const corner = ([a, b, c]: PartMesh["min"]): PartMesh["min"] => [a + by[0], b + by[1], c];
    const next = rest.findIndex((p) => !p.inPlace);
    const body = next < 0 ? one.parts : one.parts.slice(0, next + 1);
    body.forEach((p, i) => {
      out.parts.push({
        ...p,
        // A click means the whole bin.
        regions: [],
        positions: move(new Float32Array(p.positions)),
        min: corner(p.min),
        max: corner(p.max),
        ...(colour !== undefined && { colour }),
      });
      owners.push(owner);
      out.edges.push(move(one.edges[i] ?? new Float32Array()));
    });
  }
  known = used;
  return out;
}

async function save(jobs: Job[], format: Format, name: string): Promise<ZipEntry> {
  const made: { name: string; parts: PartMesh[] }[] = [];
  for (const job of jobs) {
    made.push({ name: job.name, parts: (await make(job.design, job.cutter)).parts });
  }
  const [only] = made;
  return made.length === 1 && only
    ? writeFile(only.parts, format, only.name)
    : writeAll(made, format, name);
}

async function answer(r: Request): Promise<Answer> {
  try {
    const ok =
      r.do === "show"
        ? await show(r.design, r.assembled, r.cutter)
        : r.do === "drawer"
          ? await drawer(r.all, r.model, r.cutter)
          : await save(r.jobs, r.format, r.name);
    return { id: r.id, ok };
  } catch (e) {
    return { id: r.id, error: messageOf(e) };
  }
}

addEventListener("message", (e: MessageEvent<Request>) => {
  void answer(e.data).then((a) => {
    postMessage(a);
  });
});
