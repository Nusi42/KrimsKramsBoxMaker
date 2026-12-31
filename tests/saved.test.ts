// What people have saved stays readable, and gives the same. After a new setting, write the
// samples of the version that is being worked on: node tests/saved.test.ts --write
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fromFile, toFile, type Opened } from "../app/design-file.ts";
import { emptyPlan, toPlan } from "../app/plan-model.ts";
import { build } from "../engine/build.ts";
import { defaults, toDesign, type Design } from "../engine/design.ts";
import { ELEMENT_KEYS, elementField, newElement } from "../engine/elements.ts";
import { FIELD_KEYS, fieldOf, KINDS, type Field, type Kind } from "../engine/fields.ts";
import { MARK_KEYS, markField, newMark } from "../engine/marks.ts";
import { wasm } from "../engine/testing.ts";
import { savedFaults, writeSamples, type Samples } from "../kit/testing/saved.ts";

const PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** Another value than the usual one, `nth` steps or choices away from it. */
function other(field: Field, nth: number): unknown {
  switch (field.type) {
    case "number": {
      const by = field.step * nth;
      return Number(
        (field.default + by <= field.max ? field.default + by : field.default - by).toFixed(6),
      );
    }
    case "bool":
      return !field.default;
    case "choice": {
      const others = field.options.filter((o) => o.value !== field.default);
      return others[(nth - 1) % others.length]?.value;
    }
    case "text":
      return "A;B";
    case "lengths":
      return [20 + nth];
    case "set":
      return ["v1.0"];
    case "colour":
      return "#112233";
    case "colours":
      return ["#112233", "#ddeeff"];
    case "names":
      return ["Blue", "White"];
    case "finishes":
      return ["silk", "translucent"];
    case "spools":
      return [{ cycle: ["#112233", "#ddeeff", "#445566"], metres: 3 + nth }];
    case "filament":
      return nth;
    case "picture":
      return PIXEL;
    case "marks":
      return [others(MARK_KEYS, markField, nth), { ...newMark, text: "C" }];
    case "elements":
      return [others(ELEMENT_KEYS, elementField, nth)];
  }
}
const others = <K extends string>(keys: readonly K[], field: (key: K) => Field, nth: number) =>
  Object.fromEntries(keys.map((key) => [key, other(field(key), nth)]));

/** Every setting is unusual, whether it has an effect there or not. */
const unusual = (kind: Kind, nth: number): Design =>
  toDesign({ kind, ...others(FIELD_KEYS, fieldOf, nth) });
const plan = toPlan({
  ...others(FIELD_KEYS, fieldOf, 1),
  ...{ width: 300, depth: 260, cove: 5, half: true, height: 90, platePrinted: true },
  items: [
    { x: 1, y: 0.5, layer: 1, printed: true, fixed: true, design: { kind: "bin", columns: 3 } },
  ],
});

const samples: Samples<Opened> = {
  folder: "tests/saved",
  ending: ".json",
  open: (bytes) => {
    const opened = fromFile(JSON.parse(new TextDecoder().decode(bytes)));
    if (opened.lost.length > 0) throw new Error(`left out: ${opened.lost.join(", ")}`);
    return opened;
  },
  settings: ({ lost: _, ...all }) => all,
  measure: async (opened): Promise<Record<string, number>> => {
    if (!("design" in opened)) return {};
    const { parts } = await build(wasm, opened.design);
    const volume = parts.reduce((sum, p) => sum + p.volume, 0);
    return { parts: parts.length, volume };
  },
  usual: {
    name: "",
    design: { ...defaults, marks: [newMark], elements: [newElement] },
    plan: { ...emptyPlan, items: [{ x: 0, y: 0, layer: 0, printed: false, fixed: false }] },
  },
  without: {},
};

if (process.argv.includes("--write")) {
  const all = [
    ...KINDS.flatMap(({ value: kind }) => [
      { design: { ...defaults, kind } },
      { design: unusual(kind, 1) },
      { design: unusual(kind, 2) },
    ]),
    { plan },
  ];
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await writeSamples(
    samples,
    all.map((what) =>
      new TextEncoder().encode(JSON.stringify(toFile(what, version.replace("-dev", ""), "Sample"))),
    ),
  );
}

test("every file that a version wrote opens as it did, and the newest have every setting", async () => {
  assert.deepEqual(await savedFaults(samples), []);
});
