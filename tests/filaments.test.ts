// What a change of the filaments does to a design, over the samples of every version.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fromFile } from "../app/design-file.ts";
import { HOLDER, usualList } from "../app/filaments.ts";
import { build } from "../engine/build.ts";
import { toDesign, type Design } from "../engine/design.ts";
import { wasm } from "../engine/testing.ts";
import { filamentFaults } from "../kit/testing/filaments.ts";
import { inOne, removed } from "../kit/work/filaments.ts";

const samples = readdirSync("tests/saved")
  .filter((name) => /\d\.json$/.test(name))
  .flatMap((name): Design[] => {
    const opened = fromFile(JSON.parse(readFileSync(`tests/saved/${name}`, "utf8")));
    return "design" in opened ? [opened.design] : opened.plan.items.map((i) => i.design);
  });
const FOUR = ["#101010", "#ffffff", "#00ff00", "#0000ff"];
const text = { text: "A", size: 8 };
const own = toDesign({
  ...{ kind: "bin", width: 2, filaments: FOUR, label: "full", labelText: "B" },
  ...{ labelStyle: "inlay", labelFilament: 4 },
  marks: [
    { ...text, style: "inlay", filament: 3 },
    { ...text, style: "part", filament: 4, on: "back" },
  ],
});

test("a change of the filaments keeps every design whole", () => {
  const all = [...samples, own, toDesign({ ...own, filaments: FOUR.slice(0, 1) })];
  assert.ok(all.length > 20);
  assert.deepEqual(filamentFaults(HOLDER, all, usualList(true)), []);
});

test("a flush text is still seen after its filament was deleted", async () => {
  const solid = async (d: Design) => (await build(wasm, d)).parts.map((p) => p.volume);
  const gone = removed(HOLDER, own, 2);
  assert.deepEqual(
    gone.marks.map((m) => [m.style, m.filament]),
    [
      ["engraved", 1],
      ["part", 3],
    ],
  );
  assert.deepEqual([gone.labelStyle, gone.labelFilament], ["inlay", 3]);
  const without = toDesign({ ...gone, marks: gone.marks.slice(1) });
  const [cut = 0] = await solid(gone);
  const [whole = 0] = await solid(without);
  assert.ok(cut < whole - 0.5, `${cut} of ${whole}`);
  // In one filament nothing is a part of its own, and a raised text stays raised.
  const one = inOne(HOLDER, own);
  assert.deepEqual(
    one.marks.map((m) => m.style),
    ["engraved", "raised"],
  );
  assert.equal(one.labelStyle, "engraved");
  assert.equal((await solid(one)).length, 1);
});
