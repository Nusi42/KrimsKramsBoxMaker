// The drawer plan's rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  emptyPlan,
  freePlace,
  isFree,
  misplaced,
  planGrid,
  plateOf,
  printList,
  toPlan,
  type PlanItem,
} from "../app/plan-model.ts";
import { toDesign } from "../engine/design.ts";

const bin = (x: number, y: number, width: number, depth: number, more = {}): PlanItem => ({
  x,
  y,
  design: toDesign({ kind: "bin", width, depth, ...more }),
});
const plan = { ...emptyPlan, width: 170, depth: 100 };

test("the grid is what fits into the drawer", () => {
  assert.deepEqual(planGrid(plan), { cols: 4, rows: 2 });
  assert.deepEqual(planGrid({ ...plan, half: true, width: 189 }), { cols: 4.5, rows: 2 });
  assert.equal(plateOf(plan).drawerWidth, 170);
  // 170 leaves 1 on each side of four units, a joint may reach 1.2 under the plate.
  assert.deepEqual(planGrid({ ...plan, cove: 2 }), { cols: 4, rows: 2 });
  assert.deepEqual(planGrid({ ...plan, cove: 10 }), { cols: 3, rows: 1 });
  assert.equal(plateOf({ ...plan, cove: 10 }).coveRadius, 10);
});

test("bins get only free places", () => {
  const p = { ...plan, items: [bin(0, 0, 2, 2), bin(2, 1, 2, 1)] };
  assert.ok(isFree(p, 2, 0, 2, 1));
  assert.ok(!isFree(p, 1, 0, 2, 1));
  assert.ok(isFree(p, 1, 0, 1, 1, 0));
  assert.ok(!isFree(p, 3, 0, 2, 1));
  assert.deepEqual(freePlace(p, 2, 1), { x: 2, y: 0 });
  assert.equal(freePlace(p, 2, 2), undefined);
  assert.deepEqual(
    [...misplaced({ ...p, items: [...p.items, bin(1, 1, 1, 1), bin(4, 0, 1, 1)] })].sort(
      (a, b) => a - b,
    ),
    [0, 2, 3],
  );
});

test("equal bins are listed once, different ones of a size get letters", () => {
  const items = [bin(0, 0, 1, 1), bin(1, 0, 1, 1), bin(2, 0, 1, 1, { scoop: true })];
  assert.deepEqual(
    printList({ ...plan, items }).map((j) => j.name),
    ["1x-baseplate", "2x-bin-1x1x6", "1x-bin-1x1x6-b"],
  );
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
