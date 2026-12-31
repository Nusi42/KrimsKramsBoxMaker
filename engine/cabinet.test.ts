// The drawers of a cabinet can have what a bin has, and the cabinet its own patterns and texts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, outsideSize } from "./build.ts";
import { toMark, type Design } from "./design.ts";
import { applies } from "./fields.ts";
import { design, freshShapes, make, part, wasm } from "./testing.ts";

const cabinet = (over: Partial<Design> = {}): Partial<Design> => ({
  kind: "cabinet",
  drawers: 2,
  ...over,
});
const text = (over: object) => toMark({ kind: "text", style: "engraved", ...over });

test("drawers have compartments, labels, scoops and elements once the grid is off", async () => {
  const s = await freshShapes();
  const bare = part(s, "drawer-1", cabinet({ drawerGrid: false })).volume();
  for (const more of [
    { columns: 3 },
    { scoop: true },
    { label: "full" },
    {
      elements: [
        {
          is: "wall",
          align: "center",
          x: 0,
          y: 0,
          turn: 0,
          length: 0,
          thick: 2,
          deep: 12,
          radius: 15,
          drop: 0,
        },
      ],
    },
  ] satisfies Partial<Design>[]) {
    const drawer = part(s, "drawer-1", cabinet({ drawerGrid: false, ...more }));
    assert.ok(drawer.volume() > bare + 100, JSON.stringify(more));
    assert.equal(drawer.decompose().length, 1);
    // With the grid there is no room for any of it.
    const grid = part(s, "drawer-1", cabinet()).volume();
    assert.ok(Math.abs(part(s, "drawer-1", cabinet(more)).volume() - grid) < 1e-3);
  }
  const holder = part(s, "drawer-1", cabinet({ drawerGrid: false, interior: "holes" }));
  assert.ok(holder.genus() === 0 && holder.volume() > bare);
});

test("wall patterns leave the handle its place, and a cutout takes it", async () => {
  const s = await freshShapes();
  const over = { drawerUnits: 6, wallPattern: "honeycomb" } as const;
  for (const handle of ["left", "center", "right"] as const) {
    const drawer = part(s, "drawer-1", cabinet({ ...over, handle }));
    assert.equal(drawer.decompose().length, 1, handle);
    assert.ok(drawer.genus() > 10);
  }
  const deep = (d: Partial<Design>) => {
    const { min, max } = part(s, "drawer-1", cabinet(d)).boundingBox();
    return max[1] - min[1];
  };
  assert.ok(deep({}) > deep({ handle: "none" }) + 13);
  assert.ok(Math.abs(deep({ cutFront: true }) - deep({ handle: "none" })) < 1e-6);
  assert.equal(applies("handle", design(cabinet({ cutFront: true }))), false);
  // Without compartments there is no cutout, so the handle stays.
  const solid = { drawerGrid: false, interior: "solid" } as const;
  assert.equal(applies("handle", design(cabinet({ ...solid, cutFront: true }))), true);
  assert.ok(Math.abs(deep({ ...solid, cutFront: true }) - deep(solid)) < 1e-6);
});

test("a text on the front is split over the drawers, from the top", async () => {
  const s = await freshShapes();
  const volumes = (marks: Design["marks"]) =>
    make(s, cabinet({ marks, handle: "right" }))
      .filter((p) => p.name.startsWith("drawer"))
      .map((p) => p.solid.volume());
  const [plain = 0] = volumes([]);
  const [first = 0, second = 0] = volumes([text({ on: "front", text: "Screws;" })]);
  assert.ok(first < plain - 0.5 && Math.abs(second - plain) < 1e-3);
  const [a = 0, b = 0] = volumes([text({ on: "front", text: "Nuts" })]);
  assert.ok(a < plain - 0.5 && Math.abs(a - b) < 1e-6);
});

test("the cabinet has patterns and texts of its own", async () => {
  const s = await freshShapes();
  const shell = (over: Partial<Design> = {}) => part(s, "cabinet", cabinet(over));
  const plain = shell();
  const open = shell({ cabinetPattern: "honeycomb" });
  assert.ok(open.volume() < plain.volume() * 0.95);
  assert.equal(open.decompose().length, 1);
  assert.ok(
    shell({ marks: [text({ on: "cabinet-left", text: "Bolts" })] }).volume() < plain.volume(),
  );
  const raised = text({ on: "cabinet-right", text: "Bolts", style: "part" });
  const names = make(s, cabinet({ marks: [raised] })).map((p) => p.name);
  assert.deepEqual(names, ["cabinet", "label-text", "drawer-1", "drawer-2"]);
  const top = text({ on: "cabinet-top", text: "Top" });
  const { notes } = await build(wasm, design(cabinet({ marks: [top] })));
  assert.match(notes.join(), /no room for it on the top/);
  const free = await build(wasm, design(cabinet({ marks: [top], cabinetTop: false })));
  assert.deepEqual(free.notes, []);
  assert.equal(free.marks.length, 1);
});

test("a drawer can have any size, and holds as many units as fit", async () => {
  const s = await freshShapes();
  const over = cabinet({ customSize: true, outsideWidth: 150, outsideDepth: 100, handle: "none" });
  const { min, max } = part(s, "drawer-1", over).boundingBox();
  assert.ok(Math.abs(max[0] - min[0] - 150) < 1e-6 && Math.abs(max[1] - min[1] - 100) < 1e-6);
});

test("put together, every part is where it belongs and nothing is in the way", async () => {
  const s = await freshShapes();
  for (const over of [
    cabinet({ drawers: 3 }),
    { kind: "walls", width: 3, depth: 3, wallStart: "all" },
    { kind: "walls", width: 4, depth: 3, wallStands: "feet", floorStyle: "tiles" },
  ] satisfies Partial<Design>[]) {
    // The ribs of joints and caps press on the walls a little.
    const press = over.kind === "walls" ? 5 : 1e-3;
    const homes = make(s, over).map((p) => p.home);
    homes.forEach((a, i) => {
      assert.ok(a, "it has a place");
      for (const b of homes.slice(i + 1)) assert.ok(b && a.intersect(b).volume() < press);
    });
  }
  const spare = design({ kind: "walls", spareL: 2 });
  const shown = await build(wasm, spare, { assembled: true });
  const laid = await build(wasm, spare);
  assert.equal(shown.count, laid.count);
  assert.ok(Math.abs(shown.printed - laid.printed) < 1e-3);
  assert.equal(shown.parts.length, laid.parts.length - 2);
});

test("the outside of a cabinet counts the grid on it, as its solid does", async () => {
  const s = await freshShapes();
  for (const cabinetTop of [true, false]) {
    const over = cabinet({ cabinetTop });
    const { min, max } = part(s, "cabinet", over).boundingBox();
    const size = max.map((m, i) => m - (min[i] ?? 0)).sort((a, b) => a - b);
    const said = [...outsideSize(design(over))].sort((a, b) => a - b);
    said.forEach((n, i) => {
      assert.ok(Math.abs(n - (size[i] ?? 0)) < 0.05, `${said.join()} for ${size.join()}`);
    });
  }
});
