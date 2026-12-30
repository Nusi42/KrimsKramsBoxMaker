// Reading the pictures the user brings.
import { isDrawing, keptPicture } from "../kit/ui/pictures.ts";

/** Pictures are kept no larger than this, which is finer than a nozzle draws. */
const PICTURE_SIZE = 800;

/** A picture file as a small `data:` address that the design can keep. */
export const readPicture = (file: File): Promise<string> => keptPicture(file, PICTURE_SIZE);

const MM: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
  "": 25.4 / 96,
};
/** How wide a drawing says it is, in mm; 0 for photos and drawings that do not say. */
export async function trueWidth(file: File): Promise<number> {
  if (!isDrawing(file) && !file.name.toLowerCase().endsWith(".svg")) return 0;
  const root = new DOMParser().parseFromString(await file.text(), "image/svg+xml").documentElement;
  const [, n, unit = ""] =
    /^\s*([\d.]+)\s*([a-z]*)\s*$/.exec(root.getAttribute("width") ?? "") ?? [];
  const mm = Number(n) * (MM[unit] ?? 0);
  return Number.isFinite(mm) ? Math.round(mm * 100) / 100 : 0;
}
