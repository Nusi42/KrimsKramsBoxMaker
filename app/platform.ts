// What differs between the web page and the desktop app: saving and opening.
import type { ZipEntry } from "../engine/zip.ts";
import { h } from "./dom.ts";

export const isDesktop = "__TAURI_INTERNALS__" in window;

/** Saves a file where the user says; false when they cancel. */
export async function saveFile(file: ZipEntry): Promise<boolean> {
  if (isDesktop) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<boolean>("save", file.bytes, {
      headers: { name: encodeURIComponent(file.name) },
    });
  }
  const url = URL.createObjectURL(new Blob([file.bytes]));
  h("a", { href: url, download: file.name }).click();
  // The browser reads the file after this turn.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
  return true;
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
