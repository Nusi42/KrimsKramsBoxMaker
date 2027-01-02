// The page's side of the worker.
import type { BedOfDesign } from "../kit/work/bed.ts";
import type { Design } from "../engine/design.ts";
import type { FitKey } from "../engine/fittest.ts";
import type { Format } from "../engine/files.ts";
import type { Triangles } from "../kit/print/stl.ts";
import { Desk } from "../kit/work/desk.ts";
import type { Answers, DrawerPart, DrawerTest, Job, Request, Shown } from "./worker.ts";
import MakerWorker from "./worker.ts?worker&inline";

const desk = new Desk<Request, Answers>(() => new MakerWorker(), { answers: "every" });

export const show = (design: Design, shown: Shown, cutter?: Triangles, bed?: BedOfDesign) =>
  desk.ask({ do: "show", design, ...shown, ...(cutter && { cutter }), ...(bed && { bed }) });

/** `model` is another number for another model to cut out. */
export const showDrawer = (all: DrawerPart[], model: number, cutter?: Triangles) =>
  desk.ask({ do: "drawer", all, model, ...(cutter && { cutter }) });

export const save = (jobs: Job[], format: Format, name: string, bed?: BedOfDesign) =>
  desk.ask({ do: "save", jobs, format, name, ...(bed && { bed }) });

/** The filament and time for all of it, each design as often as `copies` says. */
export const weigh = (jobs: Job[], copies: number[], bed?: BedOfDesign) =>
  desk.ask({ do: "weigh", jobs, copies, ...(bed && { bed }) });

/** A small print to find the best value of a setting. */
export const saveTest = (design: Design, key: FitKey, format: Format, name: string) =>
  desk.ask({ do: "fit", design, key, format, name });

/** A few layers of all that a drawer gets, to see whether it fits. */
export const saveDrawerTest = (test: DrawerTest, format: Format, name: string) =>
  desk.ask({ do: "drawerTest", ...test, format, name });
