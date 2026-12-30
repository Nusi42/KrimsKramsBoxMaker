// The numbers that a design has no room for: what is used in place of them. The parts are
// built with the same limits, so a design with the used number is the same design.
import { plateFloor, plateLayout, plateSplits } from "./baseplate.ts";
import { usedInBin } from "./bin.ts";
import { drawerDesign } from "./cabinet.ts";
import { cornerSize } from "./corners.ts";
import type { Design } from "./design.ts";
import { applies, type FieldKey } from "./fields.ts";

/** The settings that may be cut off. */
export const LIMITED = [
  "holeDepth",
  "holeColumns",
  "holeRows",
  "holeChamfer",
  "fillDrop",
  "dividerDrop",
  "insertSlots",
  "scoopRadius",
  "patternDepth",
  "gripWidth",
  "gripHeight",
  "cornerWidth",
  "cornerDepth",
  "plateFloor",
] as const satisfies readonly FieldKey[];
export type Limited = (typeof LIMITED)[number];
export const isLimited = (key: string): key is Limited =>
  (LIMITED as readonly string[]).includes(key);

/** What is used in place of the number that was entered; undefined where that is used. */
export function usedInstead(key: Limited, d: Design): number | undefined {
  if (!applies(key, d)) return undefined;
  const used = usedOf(key, d);
  return used === undefined || Math.abs(used - d[key]) < 1e-3 ? undefined : used;
}
function usedOf(key: Limited, d: Design): number | undefined {
  if (d.kind === "bin") return usedInBin(d)[key];
  if (d.kind === "cabinet") return usedInBin(drawerDesign(d))[key];
  if (key === "cornerWidth") return cornerSize(d, plateLayout(d).outline).wide;
  if (key === "cornerDepth") return cornerSize(d, plateLayout(d).outline).deep;
  if (key === "plateFloor") return plateFloor(d);
  return undefined;
}

/** The plate is not cut anywhere, so there is nothing to join. */
export function isOnePiece(d: Design): boolean {
  const { cols, rows, strips } = plateSplits(d, plateLayout(d));
  return cols.length * rows.length === 1 && !Object.values(strips).includes(true);
}
