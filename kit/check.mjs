#!/usr/bin/env node
// Fails when this copy of the kit is not what kit.json says: a change made here
// would be lost with the next copy. Change it in Klimbim and copy it again.
//
//   node kit/check.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** The sum of a text file, the same whatever the checkout's line ends are. */
export const sumOf = (file) =>
  createHash("sha256").update(readFileSync(file, "utf8").replaceAll("\r\n", "\n")).digest("hex");

/** The files of a folder, as paths with slashes, in a fixed order. */
export const filesIn = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) =>
      join(f.parentPath, f.name)
        .slice(folder.length + 1)
        .replaceAll("\\", "/"),
    )
    .sort();

/** What is wrong with a copy of the kit, a line for each file. */
export function faults(folder) {
  const { files } = JSON.parse(readFileSync(join(folder, "kit.json"), "utf8"));
  const there = filesIn(folder).filter((f) => f !== "kit.json");
  return [
    ...there.filter((f) => !(f in files)).map((f) => `${f} is not of the kit`),
    ...Object.entries(files).flatMap(([f, sum]) =>
      !there.includes(f)
        ? [`${f} is missing`]
        : sumOf(join(folder, f)) === sum
          ? []
          : [`${f} was changed`],
    ),
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const found = faults(import.meta.dirname);
  for (const line of found) console.error(`kit: ${line}`);
  if (found.length > 0) {
    console.error("kit: change it in Klimbim, and copy it from there again.");
    process.exitCode = 1;
  } else console.log("kit: as it was copied");
}
