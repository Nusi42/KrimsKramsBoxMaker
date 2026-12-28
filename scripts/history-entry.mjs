#!/usr/bin/env node
// Prints what HISTORY.md says about a version, without its heading: the text of
// the GitHub release. Fails when there is no entry.
//
//   node scripts/history-entry.mjs 1.2.3
//
// `npm version` runs it before it commits and tags (package.json, "version"),
// .github/workflows/release.yml to write the release.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { historyEntry } from "./lib/history-entry.mjs";

const version = process.argv[2] ?? process.env.npm_package_version ?? "";
const history = readFileSync(
  join(fileURLToPath(import.meta.url), "..", "..", "HISTORY.md"),
  "utf8",
);
const entry = historyEntry(history, version);
if (entry) console.log(entry);
else {
  console.error(`HISTORY.md has no "## v${version}" entry (docs/releasing.md)`);
  process.exitCode = 1;
}
