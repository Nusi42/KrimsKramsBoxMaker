// A click on a part has to lead to what makes it: the regions of a built part.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, type PartMesh } from "./build.ts";
import { toElement, toMark, type Design } from "./design.ts";
import { regionAt } from "../kit/view/pick.ts";
import { design, wasm } from "./testing.ts";

/** The names of what the middles of all faces belong to. */
function named(p: PartMesh | undefined): Set<string> {
  assert.ok(p);
  const at = (i: number, a: number) => p.positions[(p.triangles[i] ?? 0) * 3 + a] ?? 0;
  const names = new Set<string>();
  for (let i = 0; i < p.triangles.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map((a) => (at(i, a) + at(i + 1, a) + at(i + 2, a)) / 3);
    names.add(regionAt(p.regions, [x ?? 0, y ?? 0, z ?? 0])?.name ?? "");
  }
  return names;
}
const parts = async (over: Partial<Design>, assembled = false) =>
  (await build(wasm, design(over), { assembled })).parts;

test("the places of a bin belong to its dividers, walls, texts and elements", async () => {
  const [bin] = await parts({
    width: 3,
    depth: 2,
    columns: 2,
    rows: 2,
    scoop: true,
    label: "full",
    labelText: "A",
    marks: [toMark({ text: "Hi", on: "left" }), toMark({ text: "Lo", on: "floor", cell: 4 })],
    elements: [toElement({ is: "wall", length: 20, turn: 45, x: 30, y: 20 })],
  });
  const names = named(bin);
  for (const name of ["mark:0", "mark:1", "element:0", "label", "scoop", "lip", "feet", "inside"])
    assert.ok(names.has(name), name || "the rest");
  for (const side of ["front", "back", "left", "right"]) assert.ok(names.has(`wall:${side}`), side);
  for (const name of ["v1.0", "v1.1", "h1.0", "h1.1"])
    assert.ok(names.has(`divider:${name}`), name);
});

test("a wall from side to side ends at the sides, and one taken out has no place", async () => {
  const [bin] = await parts({
    width: 2,
    columns: 2,
    rows: 2,
    openWalls: ["v1.0"],
    elements: [toElement({ is: "wall", length: 0 })],
  });
  assert.ok(bin && !bin.regions.some((r) => r.name === "divider:v1.0"));
  const wall = bin.regions.find((r) => r.name === "element:0");
  assert.ok(wall);
  assert.ok(Math.abs(Math.hypot(...wall.half[0]) - (83.5 / 2 - 1.2)) < 1, "as long as the room");
});

test("in a cabinet they go with the drawers that stand open", async () => {
  const all = await parts(
    { kind: "cabinet", width: 2, drawers: 2, marks: [toMark({ text: "A", on: "front" })] },
    true,
  );
  for (const name of ["drawer-1", "drawer-2"]) {
    const names = named(all.find((p) => p.name === name));
    for (const one of ["mark:0", "handle", "wall:front", "wall:left", "inside"])
      assert.ok(names.has(one), `${name}: ${one}`);
  }
});

test("a text on a cabinet is found there, standing or on its back", async () => {
  const over = { kind: "cabinet", width: 2, marks: [toMark({ text: "Hi", on: "cabinet-left" })] };
  for (const assembled of [true, false]) {
    const all = await parts(over as Partial<Design>, assembled);
    const cabinet = all.find((p) => p.name === "cabinet");
    assert.ok(named(cabinet).has("mark:0"), assembled ? "standing" : "on its back");
    const region = cabinet?.regions[0];
    assert.ok(cabinet && region);
    // All of its box lies at the part, but for the room it has around it.
    for (const a of [0, 1, 2] as const) {
      const reach: number = Math.hypot(...region.half.map((h): number => h[a])) - 1;
      assert.ok(region.middle[a] - reach >= cabinet.min[a]);
      assert.ok(region.middle[a] + reach <= cabinet.max[a]);
    }
  }
});

test("walls, floors and the cells of a plate are found by their names", async () => {
  const all = await parts(
    { kind: "walls", width: 3, depth: 3, wallStands: "rim", floorStyle: "tiles" },
    true,
  );
  const walls = new Set(all.filter((p) => p.name.startsWith("wall")).flatMap((p) => [...named(p)]));
  for (const name of ["f0.0", "b0.2", "l0.1", "r0.1"])
    assert.ok(walls.has(`stretch:${name}`), name);
  assert.ok(!walls.has(""), "no place of a wall is without a name");
  const floor = named(all.find((p) => p.name.startsWith("floor")));
  assert.ok(floor.has("floor:1.1") && !floor.has(""));
  const [plate] = await parts({
    kind: "baseplate",
    width: 2,
    depth: 2,
    plateCells: ["1.1"],
    edge: 4,
  });
  const cells = named(plate);
  assert.ok(
    cells.has("cell:0.0") &&
      cells.has("cell:1.0") &&
      cells.has("edge:front") &&
      cells.has("edge:left"),
  );
});
