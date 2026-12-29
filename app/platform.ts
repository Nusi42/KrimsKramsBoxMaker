// Saving and opening files.
import type { ZipEntry } from "../engine/zip.ts";
import { h } from "./dom.ts";

/** Hands a file to the browser's downloads. */
export function saveFile(file: ZipEntry): void {
  const url = URL.createObjectURL(new Blob([file.bytes]));
  h("a", { href: url, download: file.name }).click();
  // The browser reads the file after this turn.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}

/** Pictures are kept no larger than this, which is finer than a nozzle draws. */
const PICTURE_SIZE = 800;

/** A picture file as a small `data:` address that the design can keep. */
export async function readPicture(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // A drawing may name no size; it is drawn as sharp as it is kept.
    const [wide, high] = [image.naturalWidth || PICTURE_SIZE, image.naturalHeight || PICTURE_SIZE];
    const drawn = file.type === "image/svg+xml";
    const scale = drawn
      ? PICTURE_SIZE / Math.max(wide, high)
      : Math.min(1, PICTURE_SIZE / Math.max(wide, high));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(wide * scale));
    canvas.height = Math.max(1, Math.round(high * scale));
    const to = canvas.getContext("2d");
    if (!to) throw new Error("no canvas");
    to.imageSmoothingQuality = "high";
    to.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    // A photo is many times smaller as WebP, where the browser can write it.
    const webp = canvas.toDataURL("image/webp", 0.9);
    return png.length > 150_000 && webp.startsWith("data:image/webp") ? webp : png;
  } catch {
    throw new Error("This file is no picture the browser can read.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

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
  if (file.type !== "image/svg+xml" && !file.name.toLowerCase().endsWith(".svg")) return 0;
  const root = new DOMParser().parseFromString(await file.text(), "image/svg+xml").documentElement;
  const [, n, unit = ""] =
    /^\s*([\d.]+)\s*([a-z]*)\s*$/.exec(root.getAttribute("width") ?? "") ?? [];
  const mm = Number(n) * (MM[unit] ?? 0);
  return Number.isFinite(mm) ? Math.round(mm * 100) / 100 : 0;
}

/** A file the user picks; undefined when they cancel. */
export function openFile(accept: string): Promise<File | undefined> {
  return new Promise((done) => {
    const input = h("input", { type: "file", accept });
    input.addEventListener("change", () => {
      done(input.files?.[0]);
    });
    input.addEventListener("cancel", () => {
      done(undefined);
    });
    input.click();
  });
}
