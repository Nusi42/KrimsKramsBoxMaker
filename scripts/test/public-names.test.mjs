// What the guards let through or decide by has to be the same where it is used.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { CONFIG } from "../../kit/tools/lib/config.mjs";
import { CREATOR } from "../../kit/tools/lib/identity.mjs";

const read = (name) => readFileSync(new URL(`../../${name}`, import.meta.url), "utf8");

test("the page names its creator in the spelling that is allowed", () => {
  assert.ok(read("app/main.ts").includes(`const CREATOR = "${CREATOR}";`));
});

test("the website the guards allow is the one the README names", () => {
  assert.ok(CONFIG.website && read("README.md").includes(CONFIG.website));
});
