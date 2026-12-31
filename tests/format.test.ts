// The design file must stay readable. `format-1/` holds what version 1.0.0
// wrote; those files are never written anew. When a test here fails, what
// people have saved would mean something else: see docs/design-file.md.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fromFile, PROGRAM, toFile } from "../app/design-file.ts";
import { emptyPlan, lostInPlan, planChanges } from "../app/plan-model.ts";
import { gridOf } from "../engine/bin.ts";
import { build } from "../engine/build.ts";
import { compartmentBlocks, dividers } from "../engine/compartments.ts";
import { changes, lostIn, openHash, toDesign, toHash } from "../engine/design.ts";
import { ELEMENT_FIELDS } from "../engine/elements.ts";
import { FIELDS, KINDS, type Field } from "../engine/fields.ts";
import { MARK_FIELDS } from "../engine/marks.ts";
import { design, wasm } from "../engine/testing.ts";
import { wallPlan } from "../engine/walls.ts";

const folder = new URL("format-1/", import.meta.url);
const text = (name: string) => readFileSync(new URL(name, folder), "utf8");
const json = (name: string) => JSON.parse(text(name)) as Record<string, unknown>;

for (const name of readdirSync(folder).filter((n) => n.endsWith(".json") && n !== "settings.json"))
  test(`${name} of format 1 is read whole`, () => {
    const raw = json(name);
    const opened = fromFile(raw);
    assert.deepEqual(opened.lost, []);
    if ("plan" in opened) {
      const plan = planChanges(opened.plan);
      // Added in version 1.4: what does not follow from its place says so.
      const items = plan.items.map(({ fixed: _, ...item }) => item);
      assert.deepEqual({ ...plan, items }, raw.plan);
    } else assert.deepEqual(changes(opened.design), raw.design);
  });

test("links of format 1 are read whole", () => {
  for (const link of text("links.txt").trim().split("\n")) {
    const opened = openHash(link);
    assert.ok(opened);
    assert.deepEqual(opened.lost, []);
    assert.equal(toHash(opened.design), link);
  }
});

interface Kept {
  type: string;
  default: unknown;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
}
test("the settings of format 1 keep their defaults, choices and limits", () => {
  const was = json("settings.json") as unknown as {
    kinds: string[];
    plan: unknown;
  } & Record<"design" | "mark" | "element", Record<string, Kept>>;
  for (const kind of was.kinds)
    assert.ok(
      KINDS.some((k) => k.value === kind),
      kind,
    );
  assert.deepEqual(emptyPlan, was.plan);
  const tables: [Record<string, Kept>, Readonly<Record<string, Field>>][] = [
    [was.design, FIELDS],
    [was.mark, MARK_FIELDS],
    [was.element, ELEMENT_FIELDS],
  ];
  for (const [before, now] of tables) {
    for (const [key, f] of Object.entries(before)) {
      const field = now[key];
      assert.ok(field, `${key} is gone`);
      assert.equal(field.type, f.type, key);
      assert.deepEqual(field.default, f.default, `the default of ${key}`);
      if ("min" in field && f.min !== undefined) assert.ok(field.min <= f.min, `least ${key}`);
      if ("max" in field && f.max !== undefined) assert.ok(field.max >= f.max, `most ${key}`);
      if ("step" in field && f.step !== undefined) {
        const parts = f.step / field.step;
        assert.ok(Math.abs(parts - Math.round(parts)) < 1e-6, `the step of ${key}`);
      }
      if ("options" in field)
        for (const o of f.options ?? [])
          assert.ok(
            field.options.some((p) => p.value === o),
            `${key} no longer has ${o}`,
          );
    }
    for (const key of Object.keys(now))
      assert.ok(key in before, `add ${key} to settings.json, with a default that changes nothing`);
  }
});

test("dividers, compartments, walls and cells keep their names", async () => {
  // The first divider has no room and is dropped before they are counted.
  const grid = gridOf(design({ width: 3, columnsAt: [0.5, 30, 60], rows: 2 }));
  const first = dividers(grid)[0];
  assert.equal(first?.name, "v1.0");
  assert.ok(Math.abs(first.at - (grid.x.from + 30)) < 1e-9);
  assert.ok(first.to <= (grid.y.lines[0] ?? 0), "lane 0 is at the front");
  // Compartments are read like a page, from the back left.
  assert.deepEqual(
    compartmentBlocks(grid).map((b) => `${b.c0}.${b.r0}`),
    ["0.1", "1.1", "2.1", "0.0", "1.0", "2.0"],
  );
  const { stretches } = wallPlan(design({ kind: "walls", width: 2, depth: 2, wallStands: "rim" }));
  const at = (name: string) => {
    const s = stretches.find((one) => one.name === name);
    assert.ok(s, name);
    const middle = (s.from + s.to) / 2;
    return (s.upright ? [s.at, middle] : [middle, s.at]).map(Math.sign);
  };
  assert.deepEqual(at("f0.0"), [-1, -1]);
  assert.deepEqual(at("b0.1"), [1, 1]);
  assert.deepEqual(at("l0.1"), [-1, 1]);
  assert.deepEqual(at("r0.0"), [1, -1]);
  assert.deepEqual(at("v1.1"), [0, 1]);
  assert.deepEqual(at("h1.0"), [-1, 0]);
  // `1.0` is the second column of the first row, counted from the front.
  const floor = await build(
    wasm,
    design({
      kind: "walls",
      width: 4,
      depth: 4,
      wallStands: "feet",
      floorStyle: "tiles",
      floorsOut: ["1.1", "1.2", "2.2"],
    }),
    { assembled: true },
  );
  const tile = floor.parts.find((p) => p.name.startsWith("floor"));
  assert.ok(tile && tile.min[0] > -1 && tile.max[1] < 1);
});

test("a file names the program, its version and the format", () => {
  const file = toFile({ design: design({ width: 3 }) }, "1.2.3");
  assert.deepEqual(file, {
    program: PROGRAM,
    format: 1,
    version: "1.2.3",
    design: { kind: "bin", width: 3 },
  });
});

test("a newer format is refused, by file and by link", () => {
  const file = { ...toFile({ design: design() }, "9.1.0"), format: 2 };
  assert.throws(() => fromFile(file), /newer version of this program/);
  assert.throws(() => openHash("kind=bin&format=2"), /newer version/);
  assert.equal(openHash("kind=bin&format=1&width=3")?.design.width, 3);
});

test("a format that is none is refused, by file and by link", () => {
  for (const format of ["abc", "", "0", "-1", "1.5"]) {
    assert.throws(() => openHash(`kind=bin&format=${format}`), /holds no design/, format);
    assert.throws(() => fromFile({ program: PROGRAM, format, design: {} }), /holds no design/);
  }
});

test("what is no design file is none", () => {
  const good = { program: PROGRAM, format: 1 };
  for (const raw of [
    undefined,
    [1],
    { design: {} },
    { ...good },
    { ...good, design: 5 },
    { ...good, design: [] },
    { ...good, plan: null },
    { ...good, format: "1", design: {} },
    { ...good, format: 0, design: {} },
    { ...good, program: "Another", design: {} },
  ])
    assert.throws(() => fromFile(raw), /holds no design/);
});

test("what a design does not take over is named", () => {
  assert.deepEqual(lostIn({ kind: "tray", width: 3, glow: 1 }), ["tray", "glow"]);
  assert.deepEqual(lostIn({ kind: "bin", width: 900, lip: "tall" }), [
    FIELDS.width.label,
    FIELDS.lip.label,
  ]);
  assert.deepEqual(lostIn({ marks: [{ kind: "text", text: "a", shine: 2 }] }), ["shine"]);
  assert.deepEqual(lostIn({ elements: [{ is: "post" }] }), [ELEMENT_FIELDS.is.label]);
  assert.deepEqual(openHash("kind=bin&width=3&glow=1")?.lost, ["glow"]);
  assert.deepEqual(
    lostInPlan({ ...emptyPlan, wide: 1, items: [{ x: 0, y: 0.2, design: { kind: "bin", q: 1 } }] }),
    ["wide", "Place", "q"],
  );
  // What this version writes, it takes over.
  assert.deepEqual(lostIn(changes(toDesign({ kind: "cabinet", drawers: 5, wall: 1.23 }))), []);
});
