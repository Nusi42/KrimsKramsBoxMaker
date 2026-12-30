// Drawers with something missing at their corners, pieces cut by hand, borders
// as strips, and plates printed on top of each other.
import assert from "node:assert/strict";
import { test } from "node:test";
import { closedCells, plateLayout, plateSplits } from "./baseplate.ts";
import { build } from "./build.ts";
import { openHash, toDesign, toHash, type Design } from "./design.ts";
import { design, freshShapes, make, wasm } from "./testing.ts";
import { RIDGE } from "./towers.ts";

const s = await freshShapes();
const drawer: Partial<Design> = {
  kind: "baseplate",
  fitDrawer: true,
  drawerWidth: 460,
  drawerDepth: 380,
};
const size = (m: { min: ArrayLike<number>; max: ArrayLike<number> }) =>
  [0, 1, 2].map((i) => (m.max[i] ?? 0) - (m.min[i] ?? 0));

for (const cornerShape of ["slanted", "round", "notch"] as const)
  test(`a plate leaves out the corners of a drawer: ${cornerShape}`, () => {
    const over = { ...drawer, split: false, cornerShape, cornerWidth: 80, cornerDepth: 60 };
    const d = design({ ...over, cornerFrontRight: false });
    const [plate] = make(s, d);
    assert.ok(plate);
    const { outline } = plateLayout(d);
    const near = (x: number, y: number) =>
      plate.solid.intersect(s.box({ x0: x - 4, x1: x + 4, y0: y - 4, y1: y + 4 }, 0, 9)).volume();
    assert.equal(near(outline.x0 + 5, outline.y0 + 5), 0);
    assert.equal(near(outline.x1 - 5, outline.y1 - 5), 0);
    assert.ok(near(outline.x1 - 8, outline.y0 + 8) > 100, "this corner is there");
    const closed = closedCells(d, plateLayout(d));
    assert.ok(closed.has("0.0") && closed.has("9.8") && !closed.has("9.0") && !closed.has("4.4"));
    assert.equal(plate.solid.decompose().length, 1);
  });

test("a square drawer has no closed cells, and a small cut in the border closes none", () => {
  assert.equal(closedCells(design(drawer), plateLayout(design(drawer))).size, 0);
  const small = design({ ...drawer, cornerShape: "slanted", cornerWidth: 9, cornerDepth: 9 });
  assert.equal(closedCells(small, plateLayout(small)).size, 0);
});

test("split lines are kept in links and files", () => {
  const d = design({ kind: "baseplate", splitAt: ["x1", "y12"] });
  assert.deepEqual(toDesign({ splitAt: ["x1", "y12", "z1", "x", "7"] }).splitAt, ["x1", "y12"]);
  assert.deepEqual(openHash(toHash(d))?.design, d);
});

test("split lines set by hand replace those of the program, each way by itself", async () => {
  const d = design({ ...drawer, splitAt: ["x2", "x7", "y99", "z1"] });
  const { cols, rows, large } = plateSplits(d, plateLayout(d));
  assert.deepEqual(cols, [
    [0, 2],
    [2, 7],
    [7, 10],
  ]);
  assert.deepEqual(rows, plateSplits(design(drawer), plateLayout(design(drawer))).rows);
  assert.equal(large, false);
  const wide = design({ ...drawer, splitAt: ["x1"] });
  assert.equal(plateSplits(wide, plateLayout(wide)).large, true);
  assert.ok((await build(wasm, wide)).notes.some((n) => n.includes("larger than the print bed")));
});

for (const joining of ["keys", "click"] as const)
  test(`wide borders become strips that fit beside the grid: ${joining}`, () => {
    const over = { ...drawer, borderStrips: true, joining };
    const parts = make(s, over).filter((p) => !p.name.includes("key"));
    const strips = parts.filter((p) => p.name.startsWith("border-"));
    assert.deepEqual(
      strips.map((p) => p.name),
      ["border-left-1", "border-right-1", "border-left-2", "border-right-2"],
    );
    parts.forEach((a, i) => {
      assert.equal(a.solid.decompose().length, 1, a.name);
      for (const b of parts.slice(i + 1))
        assert.ok(a.solid.intersect(b.solid).volume() < 1e-3, `${a.name} in ${b.name}`);
    });
    const grid = parts.find((p) => p.name === "baseplate-1-1");
    assert.ok(grid);
    assert.ok(
      Math.abs((size(grid.solid.boundingBox())[0] ?? 0) - (joining === "click" ? 214.9 : 210)) <
        0.01,
    );
  });

test("a narrow border stays with the grid, and that is said", async () => {
  const narrow = design({ ...drawer, drawerWidth: 430, borderStrips: true });
  const built = await build(wasm, narrow);
  assert.ok(built.parts.every((p) => !p.name.startsWith("border")));
  assert.ok(built.notes.some((n) => n.includes("wide enough for a strip")));
});

test("stacked plates touch nowhere and rest on each other all over", () => {
  const over: Partial<Design> = {
    kind: "baseplate",
    width: 3,
    depth: 2,
    stackPlates: true,
    stackSets: 3,
  };
  const parts = make(s, over);
  assert.deepEqual(
    parts.map((p) => p.name),
    ["stack-1-of-3"],
  );
  const tower = parts[0]?.solid;
  assert.ok(tower);
  const plates = tower.decompose().sort((a, b) => a.boundingBox().min[2] - b.boundingBox().min[2]);
  assert.equal(plates.length, 3);
  const [one, two, three] = plates;
  assert.ok(one && two && three);
  const gap = (a: typeof one, b: typeof one) => b.boundingBox().min[2] - a.boundingBox().max[2];
  assert.ok(Math.abs(gap(one, two) - 0.25) < 1e-3 && Math.abs(gap(two, three) - 0.25) < 1e-3);
  // Ridge on ridge, then underside on underside: nothing hangs over.
  const over1 = two.slice(two.boundingBox().min[2] + 0.02);
  assert.ok(over1.subtract(one.slice(one.boundingBox().max[2] - 0.02)).area() < 1);
  const over2 = three.slice(three.boundingBox().min[2] + 0.02);
  assert.ok(over2.subtract(two.slice(two.boundingBox().max[2] - 0.02)).area() < 1);
  const [plain] = make(s, { ...over, stackPlates: false });
  assert.ok(plain);
  const high = (m: typeof one) => size(m.boundingBox())[2] ?? 0;
  assert.ok(Math.abs(high(plain.solid) - high(one) - RIDGE) < 1e-3);
});

test("the pieces of a drawer pair up mirrored, in towers no higher than allowed", () => {
  const names = (over: Partial<Design>) =>
    make(s, { ...drawer, stackPlates: true, ...over })
      .filter((p) => p.name.startsWith("stack"))
      .map((p) => p.name);
  assert.deepEqual(names({}), ["stack-1-of-2", "stack-2-of-2"]);
  assert.deepEqual(names({ stackSets: 2, stackHeight: 14 }), [
    "stack-1-of-3",
    "stack-2-of-1",
    "stack-3-of-3",
    "stack-4-of-1",
  ]);
  for (const p of make(s, { ...drawer, stackPlates: true, stackSets: 2, stackHeight: 14 }))
    assert.ok((size(p.solid.boundingBox())[2] ?? 0) <= 14);
});

test("a stacked plate has keys and no rim, whatever was chosen", async () => {
  const d = design({ ...drawer, stackPlates: true, joining: "click", edgeHeight: 10 });
  const built = await build(wasm, d);
  assert.ok(built.parts.some((p) => p.name.startsWith("key")));
  assert.ok(built.notes.some((n) => n.includes("joined by keys")));
  assert.ok(built.parts.every((p) => p.max[2] - p.min[2] < 9));
  // A floor cannot lie upside down: such plates are not stacked.
  const solid = await build(wasm, { ...d, plateStyle: "solid" });
  assert.ok(solid.parts.every((p) => !p.name.startsWith("stack")));
});
