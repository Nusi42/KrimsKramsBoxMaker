// The quick print of a drawer plan.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDrawerTest, linesOf, outlineOf } from "./drawertest.ts";
import type { Design } from "./design.ts";
import { fitsBed } from "../kit/print/plates.ts";
import { design, freshShapes } from "./testing.ts";

const s = await freshShapes();
const bed = { bedWidth: 180, bedDepth: 180 };
const drawer = (over: Partial<Design> = {}): Design =>
  design({ kind: "baseplate", fitDrawer: true, drawerWidth: 336, drawerDepth: 260, ...over });
const made = (plate: Design, bins: Partial<Design>[] = [], high = 0) =>
  buildDrawerTest(s, {
    plate,
    bins: bins.map((b, i) => ({ design: design(b), name: `bin-${i}`, count: 1, extras: {} })),
    high,
    bed,
  });
const near = (a: number, b: number, by = 0.05) => assert.ok(Math.abs(a - b) < by, `${a}, not ${b}`);

test("the edge of the plate is as large as the plate, flat, and in pieces for the bed", () => {
  const parts = made(drawer({ drawerGap: 0.5 }));
  const all = s.union(parts.map((p) => p.solid)).boundingBox();
  near(all.max[0] - all.min[0], 335);
  near(all.max[1] - all.min[1], 259);
  near(all.max[2], 0.6);
  assert.equal(parts.length, 8);
  for (const { name, solid } of parts) {
    const { min, max } = solid.boundingBox();
    assert.ok(fitsBed(max[0] - min[0], max[1] - min[1], bed), name);
    assert.equal(solid.decompose().length, 1, name);
  }
});

test("a rounded joint is tried at the full height, in short pieces", () => {
  const cove = { coveRadius: 6, coveFront: true, coveBack: false, coveLeft: true, coveRight: true };
  const parts = made(drawer(cove));
  const all = s.union(parts.map((p) => p.solid));
  const { min, max } = all.boundingBox();
  // At the top of the plate the curve ends nearly at the side of the drawer.
  assert.ok(max[0] - min[0] > 335 && max[0] - min[0] < 336);
  assert.ok(max[2] > 4);
  // Nearly all of it stays flat.
  assert.ok(all.volume() < 25_000, `${all.volume()}`);
  const flat = all.slice(0.3).bounds();
  assert.ok(flat.max[0] - flat.min[0] < 336 - 6, "below, the curve leaves less room");
});

test("a corner cut off the drawer is cut off the edge, too", () => {
  const cuts = { cornerShape: "slanted", cornerWidth: 60, cornerDepth: 60, cornerFrontLeft: true };
  const parts = made(drawer(cuts as Partial<Design>));
  const all = s.union(parts.map((p) => p.solid));
  const corner = s.box({ x0: -200, x1: -150, y0: -200, y1: -110 }, -1, 9);
  assert.ok(all.intersect(corner).volume() < 1);
  for (const { name, solid } of parts) assert.equal(solid.decompose().length, 1, name);
});

test("a bin is its outline with dividers, and a block has its holes", () => {
  const compartments = outlineOf(
    s,
    design({
      width: 2,
      depth: 1,
      columns: 3,
      scoop: true,
      label: "full",
      wallPattern: "honeycomb",
    }),
  );
  const { min, max } = compartments.boundingBox();
  near(max[0] - min[0], 83.5);
  near(max[1] - min[1], 41.5);
  near(max[2], 0.6);
  assert.equal(compartments.slice(0.3).numContour(), 4);
  assert.ok(compartments.volume() < 450, `${compartments.volume()}`);
  const holes = outlineOf(s, design({ interior: "holes", holeSize: 10, holeDepth: 12 }));
  assert.ok(holes.slice(0.3).numContour() > 4);
  assert.equal(
    outlineOf(s, design({ interior: "solid" }))
      .slice(0.3)
      .numContour(),
    2,
  );
});

test("a strip says how high the bins are, in pieces where the bed is shorter", () => {
  const long = (high: number) =>
    made(drawer(), [{}], high)
      .filter((p) => p.name.startsWith("height"))
      .map(({ solid }) => solid.boundingBox())
      .map(({ min, max }) => max[0] - min[0]);
  assert.deepEqual(long(0), []);
  near(long(75)[0] ?? 0, 75);
  const two = long(300);
  assert.equal(two.length, 2);
  near(two[0] ?? 0, 150);
});

test("walls are lines, held together around their cells, in pieces for the bed", () => {
  const walls = design({ kind: "walls", wallStands: "rim", rimAround: false, width: 3, depth: 2 });
  const plain = linesOf(s, walls);
  assert.equal(plain.decompose().length, 1);
  const more = linesOf(s, { ...walls, wallsTurned: ["v1.0", "v1.1"] });
  assert.equal(more.decompose().length, 1);
  assert.ok(more.slice(0.3).numContour() > plain.slice(0.3).numContour());
  const parts = buildDrawerTest(s, {
    plate: drawer(),
    bins: [{ design: { ...walls, width: 8, depth: 6 }, name: "walls", count: 1, extras: {} }],
    high: 0,
    bed,
  }).filter((p) => p.name.startsWith("walls"));
  assert.ok(parts.length >= 4);
  const all = s.union(parts.map((p) => p.solid)).boundingBox();
  near(all.max[0] - all.min[0], 335.5);
  for (const { name, solid } of parts) {
    const { min, max } = solid.boundingBox();
    assert.ok(fitsBed(max[0] - min[0], max[1] - min[1], bed), name);
  }
});
