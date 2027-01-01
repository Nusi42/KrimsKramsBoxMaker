// Builds and writes files off the page's thread, so the page never stops.
import wasmUrl from "manifold-3d/manifold.wasm?url";
import {
  build,
  buildDrawerPrint,
  buildTest,
  FLOW,
  type Built,
  type PartMesh,
} from "../engine/build.ts";
import { materialOf, type Design } from "../engine/design.ts";
import { readyForView, type Ready } from "../kit/view/ready.ts";
import { estimate, type Estimate, type Material } from "../kit/print/estimate.ts";
import type { FitKey } from "../engine/fittest.ts";
import { writeAll, writeFile, type Format, type ToSave } from "../engine/files.ts";
import type { Pixels } from "../kit/print/picture.ts";
import { grouped } from "../engine/parts.ts";
import type { PrintBed } from "../engine/parts.ts";
import type { Triangles } from "../kit/print/stl.ts";
import type { ZipEntry } from "../kit/print/zip.ts";
import type { Reply } from "../kit/work/desk.ts";
import { pixelsOf } from "../kit/ui/pictures.ts";
import { messageOf } from "../kit/work/message.ts";

export type { Estimate };
export interface Preview extends Built {
  /** Every part as the view takes it. */
  seen: Ready[];
  /** Of a drawer: which of its `DrawerPart`s each part belongs to. */
  owners?: number[];
}

/** What is needed to build something besides its settings. */
export interface More {
  cutter?: Triangles | undefined;
  /** See `Extras` in the engine. */
  halved?: readonly string[] | undefined;
}
export interface Job extends More {
  design: Design;
  /** Without an ending. */
  name: string;
}

/** A part of a drawer: the middle of a bin from the middle of the grid, in mm. */
export interface DrawerPart {
  design: Design;
  halved?: readonly string[];
  x: number;
  y: number;
  /** Its bottom; missing for the drawer's floor. */
  z?: number;
  /** One of the page's own colours. */
  colour?: string;
}

/** What a drawer gets, for a quick print of its outlines. */
export interface DrawerTest {
  plate: Design;
  bins: { design: Design; name: string; count: number }[];
  /** How far the bins reach up, in mm. */
  high: number;
  cutter?: Triangles;
  bed?: PrintBed;
}

export type Request =
  | { do: "drawer"; all: DrawerPart[]; cutter?: Triangles; model: number }
  | { do: "show"; design: Design; assembled: boolean; cutter?: Triangles; bed?: PrintBed }
  | { do: "save"; jobs: Job[]; format: Format; name: string; bed?: PrintBed }
  | { do: "weigh"; jobs: Job[]; copies: number[]; bed?: PrintBed }
  | { do: "fit"; design: Design; key: FitKey; format: Format }
  | ({ do: "drawerTest"; format: Format; name: string } & DrawerTest);
/** What is answered to each. */
export interface Answers {
  drawer: Preview;
  show: Preview;
  save: ZipEntry;
  /** For each material by itself. */
  weigh: { takes: Estimate[]; changes: number };
  fit: ZipEntry;
  drawerTest: ZipEntry;
}

const wasm = fetch(wasmUrl)
  .then((r) => r.arrayBuffer())
  .then((b) => new Uint8Array(b));

/** Pictures of the last design, decoded once. */
let decoded = new Map<string, Pixels>();

async function decode(address: string): Promise<Pixels | undefined> {
  try {
    return await pixelsOf(address);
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

const make = async (design: Design, { cutter, halved }: More, assembled = false, bed?: PrintBed) =>
  build(await wasm, design, {
    assembled,
    pictures: await picturesOf(design),
    ...(cutter && { cutter }),
    ...(halved && { halved }),
    ...(bed && { bed }),
  });

async function show(
  design: Design,
  assembled: boolean,
  more: More,
  bed?: PrintBed,
): Promise<Preview> {
  const built = await make(design, more, assembled, bed);
  return { ...built, seen: built.parts.map(readyForView) };
}

export const UNSEEN = "Walls with this many parts are not shown in the drawer.";

/** The parts of the last drawer, each built once. */
let known = new Map<string, Preview>();

/** Everything of a drawer where it stands. Lids and loose dividers would only hide the inside. */
async function drawer(all: DrawerPart[], model: number, cutter?: Triangles): Promise<Preview> {
  const owners: number[] = [];
  const out: Preview = {
    parts: [],
    beds: [],
    seen: [],
    owners,
    notes: [],
    marks: [],
    count: 0,
    printed: 0,
    prints: 0,
    changes: 0,
  };
  const used: typeof known = new Map();
  for (const [owner, { design, halved, x, y, z = 0, colour }] of all.entries()) {
    const key = `${model} ${JSON.stringify([design, halved])}`;
    let one = used.get(key) ?? known.get(key);
    if (!one) {
      try {
        // Walls are many parts: where they stand, not next to each other.
        one = await show(design, design.kind === "walls", { cutter, halved });
      } catch (e) {
        one = { ...out, parts: [], seen: [], notes: [messageOf(e)] };
      }
    }
    used.set(key, one);
    out.notes.push(...one.notes.filter((n) => !out.notes.includes(n)));
    const walls = design.kind === "walls";
    if (walls && one.loose && one.parts.length > 0) {
      if (!out.notes.includes(UNSEEN)) out.notes.push(UNSEEN);
      continue;
    }
    const [body = []] = walls ? [one.parts] : grouped(one.parts);
    const [first] = body;
    if (!first) continue;
    // Walls lie around the middle of their cells already, however few of them stand.
    const by = walls
      ? ([x, y, z] as const)
      : ([
          x - (first.min[0] + first.max[0]) / 2,
          y - (first.min[1] + first.max[1]) / 2,
          z,
        ] as const);
    const move = (from: Float32Array) => from.map((n, i) => n + (by[i % 3] ?? 0));
    const corner = ([a, b, c]: PartMesh["min"]): PartMesh["min"] => [
      a + by[0],
      b + by[1],
      c + by[2],
    ];
    body.forEach((p, i) => {
      out.parts.push({
        ...p,
        // A click means the whole bin.
        regions: [],
        min: corner(p.min),
        max: corner(p.max),
        ...(colour !== undefined && { colour }),
      });
      owners.push(owner);
      const seen = one.seen[i];
      if (seen)
        out.seen.push({
          ...seen,
          positions: move(seen.positions),
          edges: move(seen.edges),
        });
    });
  }
  known = used;
  return out;
}

async function save(jobs: Job[], format: Format, name: string, bed?: PrintBed): Promise<ZipEntry> {
  const made: (ToSave & { name: string })[] = [];
  for (const job of jobs) {
    const { parts, beds } = await make(job.design, job, false, bed);
    made.push({ name: job.name, parts, beds });
  }
  const [only] = made;
  return made.length === 1 && only
    ? writeFile(only, format, only.name)
    : writeAll(made, format, name);
}

/** What all of it takes together, each design as often as it is needed. */
async function weigh(jobs: Job[], copies: number[], bed?: PrintBed): Promise<Answers["weigh"]> {
  // The plate comes first and has no filaments of its own: it is printed in what the bins are.
  const material = materialOf(jobs.find((j) => j.design.kind !== "baseplate")?.design);
  const of = new Map<Material, { printed: number; prints: number }>();
  let changes = 0;
  for (const [i, job] of jobs.entries()) {
    const made = await make(job.design, job, false, bed);
    const its = job.design.kind === "baseplate" ? material : materialOf(job.design);
    const { printed, prints } = of.get(its) ?? { printed: 0, prints: 0 };
    of.set(its, {
      printed: printed + made.printed * (copies[i] ?? 1),
      prints: prints + made.prints,
    });
    changes += made.changes * (copies[i] ?? 1);
  }
  const takes = [...of].map(([its, { printed, prints }]) => estimate(printed, prints, FLOW, its));
  return { takes, changes };
}

async function drawerTest({ bins, ...o }: DrawerTest): Promise<ToSave> {
  const all = [];
  for (const bin of bins) all.push({ ...bin, pictures: await picturesOf(bin.design) });
  return buildDrawerPrint(await wasm, { ...o, bins: all });
}

async function answer(r: Request): Promise<Reply> {
  try {
    const ok =
      r.do === "show"
        ? await show(r.design, r.assembled, r, r.bed)
        : r.do === "drawer"
          ? await drawer(r.all, r.model, r.cutter)
          : r.do === "weigh"
            ? await weigh(r.jobs, r.copies, r.bed)
            : r.do === "fit"
              ? await writeFile(
                  { parts: await buildTest(await wasm, r.design, r.key) },
                  r.format,
                  "fit-test",
                )
              : r.do === "drawerTest"
                ? await writeFile(await drawerTest(r), r.format, r.name)
                : await save(r.jobs, r.format, r.name, r.bed);
    return { ok };
  } catch (e) {
    return { error: messageOf(e) };
  }
}

addEventListener("message", (e: MessageEvent<Request>) => {
  void answer(e.data).then((a) => {
    postMessage(a);
  });
});
