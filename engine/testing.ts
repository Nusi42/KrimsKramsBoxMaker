// What the engine's tests share.
import { buildParts } from "./build.ts";
import type { Extras } from "./decor.ts";
import { defaults, type Design } from "./design.ts";
import { loadKernel } from "../kit/print/kernel.ts";
import { kernelFile } from "../kit/testing/solids.ts";
import type { Part } from "./parts.ts";
import { Shapes, type Manifold } from "./shapes.ts";

export const wasm = kernelFile();

export const freshShapes = async (): Promise<Shapes> => new Shapes(await loadKernel(wasm));

export const design = (over: Partial<Design> = {}): Design => ({ ...defaults, ...over });

export const make = (s: Shapes, over: Partial<Design> = {}, extras?: Extras): Part[] =>
  buildParts(s, design(over), extras);

/** The named part of a design; an error when it has none. */
export function part(s: Shapes, name: string, over: Partial<Design> = {}): Manifold {
  const found = make(s, over).find((p) => p.name === name);
  if (!found) throw new Error(`no part ${name}`);
  return found.solid;
}
