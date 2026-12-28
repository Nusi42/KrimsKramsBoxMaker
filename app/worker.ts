// Builds and writes files off the page's thread, so the page never stops.
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { build, type Built, type PartMesh } from "../engine/build.ts";
import type { Design } from "../engine/design.ts";
import { sharpEdges } from "../engine/edges.ts";
import { writeAll, writeFile, type Format } from "../engine/files.ts";
import type { Triangles } from "../engine/stl.ts";
import type { ZipEntry } from "../engine/zip.ts";

export interface Shown extends Built {
  /** For every part, the lines drawn over it. */
  edges: Float32Array[];
}

export interface Job {
  design: Design;
  cutter?: Triangles;
  /** Without an ending. */
  name: string;
}

export type Request =
  | { id: number; do: "show"; design: Design; cutter?: Triangles }
  | { id: number; do: "save"; jobs: Job[]; format: Format; name: string };
export type Answer = { id: number } & ({ ok: Shown | ZipEntry } | { error: string });

const wasm = fetch(wasmUrl)
  .then((r) => r.arrayBuffer())
  .then((b) => new Uint8Array(b));

async function show(design: Design, cutter?: Triangles): Promise<Shown> {
  const built = await build(await wasm, design, cutter);
  return { ...built, edges: built.parts.map(sharpEdges) };
}

async function save(jobs: Job[], format: Format, name: string): Promise<ZipEntry> {
  const made: { name: string; parts: PartMesh[] }[] = [];
  for (const job of jobs) {
    made.push({ name: job.name, parts: (await build(await wasm, job.design, job.cutter)).parts });
  }
  const [only] = made;
  return made.length === 1 && only
    ? writeFile(only.parts, format, only.name)
    : writeAll(made, format, name);
}

async function answer(r: Request): Promise<Answer> {
  try {
    const ok =
      r.do === "show" ? await show(r.design, r.cutter) : await save(r.jobs, r.format, r.name);
    return { id: r.id, ok };
  } catch (e) {
    return { id: r.id, error: e instanceof Error ? e.message : String(e) };
  }
}

addEventListener("message", (e: MessageEvent<Request>) => {
  void answer(e.data).then((a) => {
    postMessage(a);
  });
});
