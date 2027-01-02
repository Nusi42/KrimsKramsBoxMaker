// Lids that hold by themselves, labels to swap, and the small things of a bin:
// handle holes, drainage and round corners.
import assert from "node:assert/strict";
import { test } from "node:test";
import { binSize, buildBin } from "./bin.ts";
import { build } from "./build.ts";
import type { Design } from "./design.ts";
import { buildFitTest, canTest, FIT_KEYS, fitValues, type FitKey } from "./fittest.ts";
import { PLATE, plateFor } from "./labelplate.ts";
import type { Manifold } from "./shapes.ts";
import { FOOT_HEIGHT } from "./spec.ts";
import { design, freshShapes, wasm } from "./testing.ts";

const s = await freshShapes();
/** A bin, and its lid where it lies when it is shut. */
function shut(over: Partial<Design>): { bin: Manifold; lid: Manifold; d: Design; body: number } {
  const d = design(over);
  const { parts } = buildBin(s, d);
  const bin = parts.find((p) => p.name === "bin")?.solid;
  const flat = parts.find((p) => p.name === "lid")?.solid;
  assert.ok(bin && flat);
  const { body } = binSize(d);
  const lid = flat.rotate([180, 0, 0]);
  return { bin, d, body, lid: d.lid === "hinged" ? lid : lid.translate([0, 0, body]) };
}
const shared = (a: Manifold, b: Manifold) => a.intersect(b).volume();
const sizes: Partial<Design>[] = [
  { width: 1, depth: 1 },
  { width: 3, depth: 2, columns: 2 },
];

for (const lid of ["click", "magnetic", "hinged"] as const)
  test(`a lid lies free in its bin: ${lid}`, () => {
    for (const over of sizes) {
      const { bin, lid: solid } = shut({ ...over, lid });
      assert.ok(shared(bin, solid) < 1e-3);
      for (const m of [bin, solid]) assert.equal(m.decompose().length, 1);
      // Every other part of its own.
      assert.deepEqual(
        buildBin(s, design({ ...over, lid })).parts.map((p) => p.name),
        ["bin", "lid"],
      );
    }
  });

for (const lid of ["flat", "stackable", "sliding", "click", "magnetic", "hinged"] as const)
  test(`a bin is shown shut with its lid where it belongs: ${lid}`, async () => {
    const d = design({ lid, width: 3, magnets: "glue" });
    const { parts } = buildBin(s, d);
    const [bin, top] = ["bin", "lid"].map((name) => parts.find((p) => p.name === name)?.home);
    assert.ok(bin && top);
    assert.ok(shared(bin, top) < 1e-3, "nothing of it is in the bin");
    // Pushed down or, with the sliding one, up, it is stopped.
    assert.ok(shared(bin, top.translate([0, 0, -0.5])) > 1);
    if (lid === "sliding") assert.ok(shared(bin, top.translate([0, 0, 0.5])) > 1);

    const closed = await build(wasm, d, { assembled: true, closed: true });
    assert.deepEqual(
      closed.parts.map((p) => p.name),
      ["bin", "lid"],
    );
    const [low, high] = closed.parts;
    assert.ok(low && high);
    for (const i of [0, 1])
      assert.ok(Math.abs((low.min[i] ?? 0) - (high.min[i] ?? 9)) < 5, "one above the other");
    assert.ok(high.max[2] > binSize(d).body - 1.5);
    // What is told about the print is the same however it is shown.
    const apart = await build(wasm, d, { assembled: true });
    assert.equal(apart.loose, true);
    assert.deepEqual([closed.count, closed.printed], [apart.count, apart.printed]);
  });

test("without a lid nothing is shut, and the letters of a bin stay on it", async () => {
  const plain = await build(wasm, design(), { assembled: true, closed: true });
  assert.equal(plain.loose, true);
  const marked = design({ lid: "flat", label: "full", labelText: "A", labelStyle: "part" });
  const { parts } = await build(wasm, marked, { assembled: true, closed: true });
  assert.deepEqual(
    parts.map((p) => p.inPlace),
    [false, true, false],
  );
});

test("without a lip a loose lid sinks in until it meets the wall or what stands there", () => {
  const sunk = (over: Partial<Design>) => {
    const d = design({ lid: "flat", lip: "none", ...over });
    const { parts } = buildBin(s, d);
    const [bin, lid] = ["bin", "lid"].map((name) => parts.find((p) => p.name === name)?.home);
    assert.ok(bin && lid);
    assert.ok(shared(bin, lid) < 0.5, "it is not in the bin");
    assert.ok(shared(bin, lid.translate([0, 0, -0.3])) > 0.5, "it lies on something");
    return binSize(d).body - lid.boundingBox().min[2];
  };
  for (const lid of ["flat", "stackable", "click"] as const) {
    const by = sunk({ lid });
    assert.ok(by > 3.5 && by < 4, `${lid}: ${by}`);
  }
  // A thicker wall, and dividers up to the top.
  assert.ok(sunk({ wall: 1.6 }) < 3.3);
  assert.ok(sunk({ columns: 2 }) < 0.1);
  // Too narrow for a hinge or for magnets it is a loose lid.
  for (const lid of ["hinged", "magnetic"] as const) assert.ok(sunk({ lid, width: 0.5 }) > 3.5);
});

test("a lid without a lip lies on what is in the bin, not in it", () => {
  const two = { filaments: ["#ff0000", "#00ff00"], label: "full", labelText: "ABC" } as const;
  for (const over of [
    { ...two, labelStyle: "part" },
    { ...two, labelStyle: "plate" },
    { insertSlots: 2, insertCount: 2 },
  ] as const) {
    const { parts } = buildBin(s, design({ lid: "flat", lip: "none", ...over }));
    const lid = parts.find((p) => p.name === "lid")?.home;
    const others = parts.filter((p) => p.name !== "lid");
    assert.ok(lid && others.length > 1);
    for (const { name, home } of others)
      assert.ok(home && shared(lid, home) < 0.2, `${name} is free of it`);
  }
});

test("what goes into a bin is in its place while the lid is shut", async () => {
  const inserts = { insertSlots: 2, insertCount: 3 };
  for (const over of [
    inserts,
    { ...inserts, label: "full", labelStyle: "plate", labelText: "A" },
  ] as const) {
    const d = design({ lid: "flat", width: 3, ...over });
    const { parts } = buildBin(s, d);
    const bin = parts.find((p) => p.name === "bin")?.home;
    const loose = parts.filter((p) => p.name !== "bin" && p.home);
    assert.ok(bin);
    // The third divider has no slot.
    assert.deepEqual(
      loose.map((p) => p.name),
      [...("label" in over ? ["label-plate-1"] : []), "divider-1", "divider-2", "lid"],
    );
    for (const { name, home } of loose) {
      assert.ok(home);
      // The ribs of a socket press into its plate a little.
      assert.ok(shared(bin, home) < 0.5, `${name} has room`);
      assert.ok(shared(bin, home.translate([0, 0, -0.5])) > 1, `${name} stands on something`);
    }
    const names = loose.map((p) => p.name);
    const closed = await build(wasm, d, { assembled: true, closed: true });
    assert.deepEqual(
      closed.parts.map((p) => p.name),
      ["bin", ...names],
    );
  }
});

test("a clicked lid holds when it is lifted, and a loose one does not", () => {
  const { bin, lid } = shut({ lid: "click" });
  assert.ok(shared(bin, lid.translate([0, 0, 0.6])) > 5);
  const flat = shut({ lid: "flat" });
  assert.ok(shared(flat.bin, flat.lid.translate([0, 0, 0.6])) < 1e-3);
});

test("a lid clicks with springs that have room to bend, and stay soft", () => {
  for (const over of sizes) {
    const { bin, lid, d, body } = shut({ ...over, lid: "click" });
    const { outer, rim } = binSize(d);
    const middle = (outer.y0 + outer.y1) / 2;
    const x = outer.x0 + rim + d.lidClearance;
    /** What the lid has between two distances from the left hook's face, and two heights. */
    const part = (from: number, to: number, z0: number, z1: number, half: number) =>
      s
        .box(
          { x0: x + from, x1: x + to, y0: middle - half, y1: middle + half },
          body + z0,
          body + z1,
        )
        .intersect(lid)
        .volume();
    // Held at its ends only: nothing behind it, nothing above it.
    assert.ok(part(0, 1.2, 1, 3, 14) > 60);
    assert.ok(part(1.25, 2.15, -3, 4.7, 14) < 1e-3);
    assert.ok(part(0, 2, 4.2, 4.7, 14) < 1e-3);
    // Pushed in by as much as the hook reaches under the lip, it passes.
    const hook = lid.intersect(
      s.box({ x0: x - 1, x1: x + 1.2, y0: middle - 14, y1: middle + 14 }, body - 9, body + 4.2),
    );
    for (const up of [0, 1, 2, 3])
      assert.ok(shared(bin, hook.translate([0.85, 0, up])) < 1e-3, `${up} up`);
  }
});

test("a divider in the way moves the hook aside, not the spring", () => {
  const { bin, lid } = shut({ lid: "click", columns: 2, rows: 2 });
  assert.ok(shared(bin, lid) < 1e-3);
  assert.ok(shared(bin, lid.translate([0, 0, 0.6])) > 5);
});

test("where a lid has nothing to click under, that is said", () => {
  const notes = (over: Partial<Design>) =>
    buildBin(s, design({ lid: "click", ...over })).decor.notes;
  assert.deepEqual(notes({}), []);
  assert.equal(notes({ lip: "none" }).length, 1);
  assert.equal(notes({ interior: "solid" }).length, 1);
});

test("magnets of bin and lid lie above each other, with little between them", () => {
  const { bin, lid, d, body } = shut({ lid: "magnetic", width: 2 });
  const { outer } = binSize(d);
  const at = 2.95 + 0.8 + d.magnetDiameter / 2;
  const hole = s.cylinder(
    outer.x0 + at,
    outer.y0 + at,
    body - 0.1 - d.magnetDepth,
    body + d.magnetDepth,
    d.magnetDiameter / 2 - 0.05,
  );
  assert.ok(shared(hole, bin) < 1e-3 && shared(hole, lid) < 1e-3);
  assert.ok(shared(hole.translate([0, 0, -1]), bin) > 1, "it ends below the magnet");
});

test("a hinged lid swings open without touching its bin", () => {
  for (const over of sizes) {
    const { bin, lid, d, body } = shut({ ...over, lid: "hinged" });
    const y = binSize(d).outer.y1 - 2.2;
    const z = body + FOOT_HEIGHT + d.lidThickness - 2.2;
    for (const angle of [3, 10, 30, 60, 90, 105]) {
      const open = lid.translate([0, -y, -z]).rotate([-angle, 0, 0]).translate([0, y, z]);
      assert.ok(shared(bin, open) < 1e-2, `${angle}°`);
    }
    // It turns on its pin and cannot be lifted off.
    const pin = s.k.Manifold.cylinder(30, 0.95, 0.95, 32)
      .rotate([0, 90, 0])
      .translate([binSize(d).outer.x1 - 30, y, z]);
    assert.ok(shared(pin, bin) < 1e-3 && shared(pin, lid) < 1e-3);
    assert.ok(shared(pin.translate([0, 0, 1]), lid) > 0.5);
  }
});

test("label plates come in the usual widths and fit into their sockets", () => {
  assert.deepEqual([20, 36, 77.9, 78, 130].map(plateFor), [0, 36, 36, 78, 120]);
  const d = design({
    width: 2,
    columns: 2,
    label: "full",
    labelStyle: "plate",
    labelText: "M3;M4",
  });
  const { parts, decor } = buildBin(s, d);
  assert.deepEqual(
    parts.map((p) => p.name),
    ["bin", "label-plate-1", "label-plate-2"],
  );
  assert.deepEqual(decor.notes, []);
  const [bin, plate] = parts;
  assert.ok(bin && plate);
  const { min, max } = plate.solid.boundingBox();
  assert.ok(Math.abs(max[0] - min[0] - 36) < 1e-3 && Math.abs(max[1] - min[1] - 11) < 1e-3);
  // In its place only the ribs press on it; anywhere lower it would be in the ledge.
  const m = binSize(d);
  const top = m.roof - 0.4;
  const back = m.outer.y1 - m.rim;
  const middle = (m.outer.x0 + d.wall + (0 - d.dividerThickness / 2)) / 2;
  const seated = plate.solid.translate([
    middle,
    back - 1.2 - d.platePlay - PLATE.deep / 2,
    top - PLATE.high,
  ]);
  const pressed = shared(bin.solid, seated);
  assert.ok(pressed < 1, `${pressed}`);
  assert.ok(shared(bin.solid, seated.translate([0, 0, -0.5])) > 50);
});

test("a second filament makes the word on a plate a part of its own", () => {
  const { parts } = buildBin(
    s,
    design({
      label: "full",
      labelStyle: "plate",
      labelText: "A",
      filaments: ["#ffffff", "#000000"],
    }),
  );
  assert.deepEqual(
    parts.map((p) => [p.name, p.inPlace === true]),
    [
      ["bin", false],
      ["label-plate-1", false],
      ["label-plate-1-text", true],
    ],
  );
});

test("a compartment too small for a plate gets a plain ledge, and that is said", () => {
  const { parts, decor } = buildBin(s, design({ columns: 4, label: "full", labelStyle: "plate" }));
  assert.equal(parts.length, 1);
  assert.equal(decor.notes.length, 1);
});

test("a handle hole goes through its wall, and one without room is told", () => {
  const over: Partial<Design> = { width: 3, gripLeft: true, wallPattern: "honeycomb" };
  const d = design(over);
  const { outer, rimFrom } = binSize(d);
  const [bin] = buildBin(s, d).parts;
  assert.ok(bin);
  const hand = (x: number) =>
    s.box({ x0: x - 2, x1: x + 2, y0: -20, y1: 20 }, rimFrom - 14, rimFrom - 10);
  assert.ok(shared(bin.solid, hand(outer.x0)) < 1e-3);
  assert.ok(shared(bin.solid, hand(outer.x1)) > 1);
  assert.equal(buildBin(s, design({ heightUnits: 2, gripLeft: true })).decor.notes.length, 1);
  assert.equal(buildBin(s, design({ scoop: true, gripFront: true })).decor.notes.length, 1);
});

test("water runs out of every grid unit, beside the dividers", () => {
  const d = design({ width: 2, depth: 1, columns: 4, drain: true });
  const [bin] = buildBin(s, d).parts;
  assert.ok(bin);
  assert.equal(bin.solid.genus(), 2);
  assert.equal(buildBin(s, { ...d, drain: false }).parts[0]?.solid.genus(), 0);
});

test("rounder corners inside leave more in the bin, and the usual radius changes nothing", () => {
  const volume = (over: Partial<Design>) => buildBin(s, design(over)).parts[0]?.solid.volume() ?? 0;
  assert.equal(volume({ cornerRadius: 2.8 }), volume({}));
  assert.ok(volume({ cornerRadius: 12 }) > volume({}) + 1000);
  // More than fits is as round as it gets.
  assert.ok(volume({ cornerRadius: 50 }) > volume({ cornerRadius: 12 }));
});

const tested: Record<FitKey, Partial<Design>> = {
  jointClearance: { kind: "baseplate", joining: "click" },
  stackGap: { kind: "baseplate", stackPlates: true },
  rimPlay: { kind: "walls", wallStands: "rim" },
  wallPlay: { kind: "walls" },
  lidClearance: { lid: "sliding" },
  magnetDiameter: { magnets: "press" },
  holeClearance: { interior: "holes" },
  platePlay: { label: "full", labelStyle: "plate" },
};
for (const key of FIT_KEYS)
  test(`the fit test for ${key} has five values and what goes into them`, () => {
    const d = design(tested[key]);
    assert.ok(canTest(key, d));
    const values = fitValues(key, d);
    assert.equal(new Set(values).size, 5);
    assert.ok(values.includes(d[key]), values.join(" "));
    const parts = buildFitTest(s, d, key);
    const inOne = key === "magnetDiameter" || key === "holeClearance";
    const own = key === "rimPlay" || key === "stackGap";
    assert.equal(parts.length, inOne ? 1 : own ? 5 : 6);
    for (const p of parts) {
      assert.equal(p.solid.status(), "NoError");
      assert.equal(p.solid.decompose().length, key === "stackGap" ? 2 : 1, p.name);
    }
  });

test("the values of a fit test stay inside the limits of their setting", () => {
  assert.deepEqual(
    fitValues("jointClearance", design({ kind: "baseplate", jointClearance: 0 })),
    [0, 0.05, 0.1, 0.15, 0.2],
  );
  assert.deepEqual(
    fitValues("rimPlay", design({ kind: "walls", rimPlay: 0.5 })),
    [0.3, 0.35, 0.4, 0.45, 0.5],
  );
});
