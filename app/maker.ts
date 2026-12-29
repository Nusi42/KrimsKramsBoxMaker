// The page's side of the worker.
import type { Design } from "../engine/design.ts";
import type { Format } from "../engine/files.ts";
import type { Triangles } from "../engine/stl.ts";
import type { ZipEntry } from "../engine/zip.ts";
import type { Answer, Job, Request, Preview, DrawerPart } from "./worker.ts";
import MakerWorker from "./worker.ts?worker&inline";

type Without<T> = T extends unknown ? Omit<T, "id"> : never;

const worker = new MakerWorker();
const waiting = new Map<
  number,
  { done: (v: Preview | ZipEntry) => void; failed: (e: Error) => void }
>();
let last = 0;

worker.addEventListener("message", (e: MessageEvent<Answer>) => {
  const a = e.data;
  const w = waiting.get(a.id);
  waiting.delete(a.id);
  if ("error" in a) w?.failed(new Error(a.error));
  else w?.done(a.ok);
});

function ask(request: Without<Request>): Promise<Preview | ZipEntry> {
  const id = ++last;
  return new Promise((done, failed) => {
    waiting.set(id, { done, failed });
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
