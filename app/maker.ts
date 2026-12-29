// The page's side of the worker.
import type { Design } from "../engine/design.ts";
import type { FitKey } from "../engine/fittest.ts";
import type { Format } from "../engine/files.ts";
import type { Triangles } from "../kit/print/stl.ts";
import type { ZipEntry } from "../kit/print/zip.ts";
import type { Answer, Estimate, Job, Request, Preview, DrawerPart } from "./worker.ts";
import MakerWorker from "./worker.ts?worker&inline";

type Without<T> = T extends unknown ? Omit<T, "id"> : never;

const waiting = new Map<
  number,
  { done: (v: Preview | ZipEntry | Estimate) => void; failed: (e: Error) => void }
>();
let last = 0;

let worker: Worker | undefined;

function start(): Worker {
  const made = new MakerWorker();
  made.addEventListener("message", (e: MessageEvent<Answer>) => {
    const a = e.data;
    const w = waiting.get(a.id);
    waiting.delete(a.id);
    if ("error" in a) w?.failed(new Error(a.error));
    else w?.done(a.ok);
  });
  // It answers its own errors; one that arrives here ended it, as a lack of memory does.
  made.addEventListener("error", () => {
    made.terminate();
    worker = undefined;
    const all = [...waiting.values()];
    waiting.clear();
    for (const w of all)
      w.failed(
        new Error("This was too much for the browser. A smaller or coarser print may work."),
      );
  });
  return made;
}

function ask(request: Without<Request>): Promise<Preview | ZipEntry | Estimate> {
  const id = ++last;
  return new Promise((done, failed) => {
    waiting.set(id, { done, failed });
    worker ??= start();
    worker.postMessage({ ...request, id });
  });
}

export const show = (design: Design, assembled: boolean, cutter?: Triangles): Promise<Preview> =>
  ask({ do: "show", design, assembled, ...(cutter && { cutter }) }) as Promise<Preview>;

export const showDrawer = (
  all: DrawerPart[],
  /** Another number for another model to cut out. */
  model: number,
  cutter?: Triangles,
): Promise<Preview> =>
  ask({ do: "drawer", all, model, ...(cutter && { cutter }) }) as Promise<Preview>;

export const save = (jobs: Job[], format: Format, name: string): Promise<ZipEntry> =>
  ask({ do: "save", jobs, format, name }) as Promise<ZipEntry>;

/** The filament and time for all of it, each design as often as `copies` says. */
export const weigh = (jobs: Job[], copies: number[]): Promise<Estimate> =>
  ask({ do: "weigh", jobs, copies }) as Promise<Estimate>;

/** A small print to find the best value of a setting. */
export const saveTest = (design: Design, key: FitKey, format: Format): Promise<ZipEntry> =>
  ask({ do: "fit", design, key, format }) as Promise<ZipEntry>;
