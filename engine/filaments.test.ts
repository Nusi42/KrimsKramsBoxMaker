// Which filament each part is printed from, and what colour its layers get.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "./build.ts";
import { filamentOf, filamentsOf, openHash, toDesign, toHash } from "./design.ts";
import { wasm } from "./testing.ts";

const text = { text: "A", size: 8, style: "inlay" };
const rainbow = { cycle: ["#ff0000", "#0000ff"], metres: 1 };

test("a text is printed from the filament that was chosen for it", async () => {
  const filaments = ["#101010", "#ffffff", "#00ff00"];
  const of = async (mark: object, more: object = {}) => {
    const d = toDesign({ kind: "bin", filaments, marks: [{ ...text, ...mark }], ...more });
    return (await build(wasm, d)).parts.map((p) => [p.name, p.filament]);
  };
  assert.deepEqual((await of({}))[1], ["label-text", 2]);
  assert.deepEqual((await of({ filament: 2 }))[1], ["label-text", 2]);
  assert.deepEqual((await of({ filament: 3 }))[1], ["filament-3", 3]);
  assert.equal((await of({ filament: 1 })).length, 1, "the bin's own needs no part");
  assert.deepEqual((await of({ filament: 9 }))[1]?.[1], 2, "one that is gone");
  // As version 1.1 wrote it: a colour, whether it is a filament or not.
  assert.deepEqual((await of({ colour: "#00ff00" }))[1]?.[1], 3);
  assert.deepEqual((await of({ colour: "#123456" }))[1]?.[1], 4);
});

test("a label has the filament that was chosen for it, also on a plate to swap", async () => {
  const filaments = ["#101010", "#ffffff", "#00ff00"];
  const of = async (more: object) => {
    const d = toDesign({
      kind: "bin",
      width: 2,
      filaments,
      label: "full",
      labelText: "A",
      ...more,
    });
    return (await build(wasm, d)).parts.map((p) => p.filament);
  };
  for (const labelStyle of ["part", "inlay"]) {
    assert.deepEqual(await of({ labelStyle }), [1, 2]);
    assert.deepEqual(await of({ labelStyle, labelFilament: 3 }), [1, 3]);
  }
  for (const labelStyle of ["raised", "engraved"])
    assert.deepEqual(await of({ labelStyle, labelFilament: 3 }), [1]);
  // A plate had the second one before it could be chosen.
  assert.deepEqual(await of({ labelStyle: "plate" }), [1, 1, 2]);
  assert.deepEqual(await of({ labelStyle: "plate", labelFilament: 3 }), [1, 1, 3]);
  assert.deepEqual(await of({ labelStyle: "plate", labelFilament: 1 }), [1, 1]);
  assert.deepEqual(await of({ labelStyle: "plate", filaments: [] }), [1, 1]);
});

test("a link gives back every setting of every sample", () => {
  const samples = readdirSync("tests/saved").filter((f) => /^[\d.]+_\d+\.json$/.test(f));
  let seen = 0;
  for (const name of samples) {
    const file = JSON.parse(readFileSync(`tests/saved/${name}`, "utf8")) as { design?: unknown };
    if (!file.design) continue;
    const all = toDesign(file.design);
    // A picture is too long for one.
    const design = { ...all, marks: all.marks.filter((m) => m.kind !== "picture") };
    assert.deepEqual(openHash(toHash(design)), { design, lost: [] }, name);
    seen++;
  }
  assert.ok(seen > 20);
});

test("there is always a filament for a part and one for what is set off on it", () => {
  const none = toDesign({ kind: "bin", marks: [text, { ...text, colour: "#123456" }] });
  assert.equal(filamentsOf(none).length, 2);
  assert.deepEqual(
    none.marks.map((m) => filamentOf(m, none)),
    [1, -1],
  );
});

test("a filament that changes its colour gives each layer its own, together or on the bed", async () => {
  const d = toDesign({
    kind: "cabinet",
    filaments: ["#ff0000", "#ffffff"],
    filamentSpools: [rainbow],
  });
  const laid = (await build(wasm, d)).parts;
  const together = (await build(wasm, d, { assembled: true })).parts;
  for (const { bands } of laid) assert.ok(new Set(bands?.data).size > 5);
  assert.deepEqual(
    together.map((p) => p.bands),
    laid.map((p) => p.bands),
  );
  const [shell] = together;
  assert.equal(
    shell?.bands?.layers,
    Math.round(((shell?.max[1] ?? 0) - (shell?.min[1] ?? 0)) / 0.2),
  );
  const plain = await build(wasm, toDesign({ ...d, filamentSpools: [] }));
  assert.ok(plain.parts.every((p) => p.bands === undefined));
});

test("a link keeps such a filament, and what is none is refused", () => {
  const d = toDesign({ kind: "bin", filaments: ["#ff0000"], filamentSpools: [rainbow] });
  assert.deepEqual(openHash(toHash(d))?.design.filamentSpools, [rainbow]);
  const odd = [{ cycle: ["red", "#ffffff"] }, 5, { cycle: ["#000000", "#ffffff"], metres: -3 }];
  assert.deepEqual(toDesign({ filamentSpools: odd }).filamentSpools, [
    { cycle: [], metres: 5 },
    { cycle: [], metres: 5 },
    { cycle: ["#000000", "#ffffff"], metres: 0.05 },
  ]);
});

test("each filament gets a print bed of its own, where that is wanted", async () => {
  const d = toDesign({ kind: "cabinet", marks: [{ ...text, on: "front", text: "A;;" }] });
  const beds = async (oneFilament: boolean) => {
    const bed = { bedWidth: 330, bedDepth: 320, oneFilament };
    const { parts, changes, prints } = await build(wasm, d, { bed });
    const on = Map.groupBy(parts, (p) => p.plate).values();
    return { prints, changes, sets: Array.from(on, (all) => all.map((p) => p.filament)) };
  };
  const together = await beds(false);
  assert.equal(together.prints, 1);
  const apart = await beds(true);
  // What has a text in the other filament is one piece with it.
  assert.equal(apart.prints, 2);
  assert.ok(apart.sets.some((s) => s.every((f) => f === 1)));
  assert.ok(apart.sets.some((s) => s.includes(1) && s.includes(2)));
});
