// The drawer plan's rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  drawerParts,
  emptyPlan,
  freePlace,
  isFree,
  misplaced,
  planChanges,
  planGrid,
  plateOf,
  printList,
  toPlan,
  type PlanItem,
} from "../app/plan-model.ts";
import { bedOf, PRINTERS } from "../app/printers.ts";
import { reachOf } from "../engine/base.ts";
import { toDesign, type Design } from "../engine/design.ts";
import { counted, distinctNames } from "../engine/parts.ts";

const bin = (x: number, y: number, width: number, depth: number, more = {}): PlanItem => ({
  x,
  y,
  design: toDesign({ kind: "bin", width, depth, ...more }),
});
const plan = { ...emptyPlan, width: 170, depth: 100 };
const roomFor = (width: number, depth: number, more = {}) =>
  reachOf(bin(0, 0, width, depth, more).design);

test("the grid is what fits into the drawer", () => {
  assert.deepEqual(planGrid(plan), { cols: 4, rows: 2 });
  assert.deepEqual(planGrid({ ...plan, half: true, width: 189 }), { cols: 4.5, rows: 2 });
  assert.equal(plateOf(plan).drawerWidth, 170);
  // 170 leaves 1 on each side of four units, a joint may reach 1.2 under the plate.
  assert.deepEqual(planGrid({ ...plan, cove: 2 }), { cols: 4, rows: 2 });
  assert.deepEqual(planGrid({ ...plan, cove: 10 }), { cols: 3, rows: 1 });
  assert.equal(plateOf({ ...plan, cove: 10 }).coveRadius, 10);
});

test("the plan's baseplate has its own sides, print bed and joints", () => {
  const p = toPlan({
    ...plan,
    width: 176,
    cove: 7,
    coveLeft: false,
    bedWidth: 330,
    joining: "click",
  });
  assert.deepEqual(planGrid(p), { cols: 4, rows: 2 });
  assert.deepEqual(planGrid({ ...p, coveLeft: true }), { cols: 3, rows: 2 });
  const { bedWidth, bedDepth, joining } = plateOf(p);
  assert.deepEqual([bedWidth, bedDepth, joining], [330, 250, "click"]);
  // Only what was chosen is written, so older versions still know all of an ordinary plan.
  assert.deepEqual(Object.keys(planChanges(plan)), ["width", "depth", "cove", "half", "items"]);
  assert.deepEqual(toPlan(planChanges(p)), p);
});

test("every printer of the list has a bed that can be set", () => {
  const all = Object.entries(PRINTERS).flatMap(([maker, printers]) =>
    printers.map((p) => `${maker} ${p.name}`),
  );
  assert.equal(new Set(all).size, all.length);
  for (const id of all) {
    const bed = bedOf(id);
    assert.ok(bed, id);
    const { bedWidth, bedDepth } = toDesign({ kind: "baseplate", ...bed });
    assert.deepEqual({ bedWidth, bedDepth }, bed, id);
  }
  assert.deepEqual(bedOf("Bambu Lab H3C"), { bedWidth: 330, bedDepth: 320 });
  assert.equal(bedOf(""), undefined);
});

test("bins get only free places", () => {
  const p = { ...plan, items: [bin(0, 0, 2, 2), bin(2, 1, 2, 1)] };
  assert.ok(isFree(p, 2, 0, roomFor(2, 1)));
  assert.ok(!isFree(p, 1, 0, roomFor(2, 1)));
  assert.ok(isFree(p, 1, 0, roomFor(1, 1), 0));
  assert.ok(!isFree(p, 3, 0, roomFor(2, 1)));
  assert.deepEqual(freePlace(p, roomFor(2, 1)), { x: 2, y: 0 });
  assert.equal(freePlace(p, roomFor(2, 2)), undefined);
  assert.deepEqual(
    [...misplaced({ ...p, items: [...p.items, bin(1, 1, 1, 1), bin(4, 0, 1, 1)] })].sort(
      (a, b) => a - b,
    ),
    [0, 2, 3],
  );
});

test("a bin of another grid unit is refused only where it would overlap", () => {
  // Two units of 50 are 100 wide, which is more than two cells and less than three.
  const other = { pitch: 50 };
  const wide = { ...emptyPlan, width: 210, depth: 126 };
  const p = { ...wide, items: [bin(0, 0, 2, 2, other)] };
  assert.equal(misplaced(p).size, 0, "nothing wrong with it alone");
  assert.ok(!isFree(p, 2, 0, roomFor(1, 1)));
  assert.ok(isFree(p, 3, 0, roomFor(1, 1)));
  assert.deepEqual([...misplaced({ ...wide, items: [...p.items, bin(2, 0, 1, 1)] })], [0, 1]);
  assert.equal(misplaced({ ...wide, items: [...p.items, bin(3, 0, 1, 1)] }).size, 0);
  assert.ok(!isFree(wide, 3, 0, roomFor(2, 1, other)), "out of the drawer");
  // Smaller units take fewer cells.
  assert.ok(isFree({ ...wide, items: [bin(2, 0, 1, 1)] }, 0, 0, roomFor(4, 1, { pitch: 21 })));
  // A free size is as large as it says, whatever its unit.
  const free = { ...other, customSize: true, outsideWidth: 83.5, outsideDepth: 41.5 };
  assert.ok(
    isFree(
      { ...wide, items: [bin(2, 0, 1, 1)] },
      0,
      0,
      roomFor(1, 1, { ...free, alignment: "left" }),
    ),
  );
  // In 3D it stands where the plan has it: from the left edge of its first cell.
  assert.equal(drawerParts(p)[1]?.x, 50 - 105);
});

test("equal bins are listed once, different ones of a size get letters", () => {
  const items = [bin(0, 0, 1, 1), bin(1, 0, 1, 1), bin(2, 0, 1, 1, { scoop: true })];
  assert.deepEqual(
    printList({ ...plan, items }).map((j) => j.name),
    ["1x-baseplate", "2x-bin-1x1x6", "1x-bin-1x1x6-b"],
  );
});

test("equal things are counted, and no name comes twice, however many there are", () => {
  assert.deepEqual(
    counted(["a", "b", "a"], (x) => x),
    [
      { one: "a", count: 2 },
      { one: "b", count: 1 },
    ],
  );
  const named = distinctNames();
  const names = Array.from({ length: 30 }, () => named("bin"));
  assert.deepEqual(names.slice(0, 3), ["bin", "bin-b", "bin-c"]);
  assert.equal(new Set(names).size, 30);
});

test("a plan from a file is checked", () => {
  const p = toPlan({
    width: 1e9,
    depth: "x",
    half: 1,
    items: [{ x: -4, y: 1.3, design: { kind: "cabinet", width: 2 } }, 7],
  });
  assert.ok(p.width < 1e6);
  assert.equal(p.depth, emptyPlan.depth);
  assert.equal(p.half, false);
  assert.deepEqual(
    [p.items[0]?.x, p.items[0]?.y, p.items[0]?.design.kind, p.items[0]?.design.width],
    [0, 1.5, "bin", 2],
  );
  assert.deepEqual(toPlan(null), emptyPlan);
});

test("a bin of a free size fills the drawer's border, but not its neighbour", () => {
  // Three units and 20 mm of border on each side.
  const p = { ...emptyPlan, width: 166, depth: 126 };
  const custom = (alignment: Design["alignment"], outsideWidth: number, more = {}) =>
    reachOf(
      toDesign({
        kind: "bin",
        customSize: true,
        outsideWidth,
        outsideDepth: 41.5,
        alignment,
        ...more,
      }),
    );
  assert.ok(isFree(p, 2, 0, custom("left", 61)));
  assert.ok(!isFree(p, 2, 0, custom("left", 63)), "wider than the border");
  assert.ok(!isFree(p, 2, 0, custom("left", 61, { restFeet: true })), "feet on the border");
  assert.ok(isFree(p, 0, 0, custom("right", 61)));
  assert.ok(!isFree(p, 1, 0, roomFor(2.5, 1)));
  const beside = { ...p, items: [bin(1, 0, 1, 1)] };
  assert.ok(!isFree(beside, 0, 0, custom("left", 61)));
  assert.ok(isFree(beside, 0, 0, custom("right", 61)));
});
