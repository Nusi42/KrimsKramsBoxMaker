import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GRID_KEYS } from "../app/plan-model.ts";
import { FIELDS } from "../engine/fields.ts";

// Read as text: the page's icons need the page's translations, and those need the build.
const DRAWN = readFileSync(new URL("../app/icons.ts", import.meta.url), "utf8");
const hasIcon = (name: string) => DRAWN.includes(`"${name}": {`);

test("a choice has a picture for each of its choices, or for none", () => {
  // A single one that lacks it would silently make a list of them all.
  let pictured = 0;
  for (const [key, field] of Object.entries(FIELDS)) {
    if (field.type !== "choice") continue;
    const values: string[] = field.options.map((o) => o.value);
    if (values.some((v) => hasIcon(`${key}-${v}`))) {
      pictured++;
      if ((GRID_KEYS as readonly string[]).includes(key)) values.push("auto");
      assert.deepEqual(
        values.filter((v) => !hasIcon(`${key}-${v}`)),
        [],
        key,
      );
    }
  }
  assert.ok(pictured >= 15, String(pictured));
});
