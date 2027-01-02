// The drawer plan's rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closedIn,
  drawerParts,
  emptyPlan,
  fillings,
  mostGrid,
  freePlace,
  grown,
  halvedCells,
  isFree,
  misplaced,
  planChanges,
  planGrid,
  plateOf,
  printList,
  lostInPlan,
  standings,
  newWalls,
  resized,
  settled,
  snapped,
  snappedWithin,
  stepFor,
  roomOf,
  toPlan,
  unfooted,
  widened,
  freed,
  withinLimits,
  type Plan,
  type PlanItem,
} from "../app/plan-model.ts";
import { bedOf, PRINTERS } from "../kit/print/printers.ts";
import { reachOf } from "../engine/base.ts";
import { toDesign, type Design } from "../engine/design.ts";
import { counted, distinctNames } from "../engine/parts.ts";
import { edited } from "../app/state.ts";
import { wallPlan } from "../engine/walls.ts";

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
  assert.ok(isFree(p, 1, 0, roomFor(1, 1), { but: 0 }));
  assert.ok(!isFree(p, 3, 0, roomFor(2, 1)));
  assert.deepEqual(freePlace(p, bin(0, 0, 2, 1)), { x: 2, y: 0 });
  assert.equal(freePlace(p, bin(0, 0, 2, 2)), undefined);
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
    ["baseplate", "bin-1x1x6", "bin-1x1x6-b"],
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
  // Feet there get half a cell of the plate, where the drawer has room for it.
  assert.ok(isFree(p, 2, 0, custom("left", 61, { restFeet: true })));
  const narrow = { ...p, width: 146 };
  assert.ok(!isFree(narrow, 2, 0, custom("left", 51, { restFeet: true })), "feet on the border");
  assert.ok(isFree(p, 0, 0, custom("right", 61)));
  assert.ok(isFree(p, 1, 0, roomFor(2.5, 1)));
  assert.ok(!isFree(p, 1, 0, roomFor(3, 1)));
  const beside = { ...p, items: [bin(1, 0, 1, 1)] };
  assert.ok(!isFree(beside, 0, 0, custom("left", 61)));
  assert.ok(isFree(beside, 0, 0, custom("right", 61)));
});

test("bins stand on bins, as high as those below them", () => {
  const up = (item: PlanItem, layer: number): PlanItem => ({ ...item, layer });
  const p = {
    ...plan,
    items: [
      bin(0, 0, 1, 2),
      bin(1, 0, 1, 2),
      up(bin(0, 0, 2, 2, { heightUnits: 3 }), 1),
      up(bin(0, 0, 1, 1, { heightUnits: 2 }), 2),
    ],
  };
  const { z, loose, high } = standings(p);
  assert.deepEqual(z, [0, 0, 42, 63]);
  assert.equal(loose.size, 0);
  assert.ok(Math.abs(high - (63 + 14 + 3.8)) < 1e-6);
  assert.equal(misplaced(p).size, 0, "one above the other is no overlap");
  assert.equal(drawerParts(p)[3]?.z, 42);
  assert.equal(drawerParts(p)[1]?.z, undefined);
  // A new one is only in the way of those in its own layer.
  assert.ok(!isFree(p, 0, 0, roomFor(1, 1)));
  assert.ok(isFree(p, 0, 0, roomFor(1, 1), { layer: 3 }));
});

test("a bin over a gap, over a step or on a plain edge does not stand firmly", () => {
  const above = (...below: PlanItem[]) =>
    standings({ ...plan, items: [...below, { ...bin(0, 0, 2, 1), layer: 1 }] }).loose.size;
  assert.equal(above(bin(0, 0, 1, 1), bin(1, 0, 1, 1)), 0);
  assert.equal(above(bin(0, 0, 1, 1)), 1);
  assert.equal(above(bin(0, 0, 1, 1), bin(1, 0, 1, 1, { heightUnits: 3 })), 1);
  assert.equal(above(bin(0, 0, 2, 1, { lip: "none" })), 1);
  assert.equal(above(bin(0, 0, 2, 1, { lid: "flat" })), 1);
  assert.equal(above(bin(0, 0, 2, 1, { lid: "stackable" })), 0);
});

test("layers, the drawer's height and what is printed are kept, and only when there are any", () => {
  const p = toPlan({
    ...plan,
    height: 90,
    platePrinted: true,
    items: [{ ...bin(0, 0, 1, 1), layer: 2, printed: true }, bin(1, 0, 1, 1)],
  });
  const written = JSON.parse(JSON.stringify(planChanges(p))) as { items: object[] };
  assert.deepEqual(toPlan(written), p);
  assert.deepEqual(lostInPlan(written), []);
  assert.deepEqual(Object.keys(written.items[1] ?? {}), ["x", "y", "design"]);
  assert.deepEqual(
    lostInPlan({ ...planChanges(plan), items: [{ x: 0, y: 0, design: {}, layer: 99 }] }),
    ["Place"],
  );
});

test("a bin at the edge grows up to the drawer's sides, and stays clear of a rounded joint", () => {
  // Four by two units, 11 mm of border left and right, 8 at the front and back.
  const p = { ...emptyPlan, width: 190, depth: 100, items: [bin(0, 0, 1, 1), bin(1, 1, 2, 1)] };
  const corner = grown(p, 0);
  assert.ok(corner);
  assert.equal(corner.design.alignment, "back-right");
  assert.deepEqual([corner.design.outsideWidth, corner.design.outsideDepth], [52, 49]);
  const back = grown(p, 1);
  assert.equal(back?.design.alignment, "front");
  assert.deepEqual([back?.design.outsideWidth, back?.design.outsideDepth], [83.5, 49]);
  const both = { ...p, items: [corner, back].flatMap((i) => (i ? [i] : [])) };
  assert.equal(misplaced(both).size, 0);
  assert.equal(grown(both, 0), undefined, "once is enough");
  const small = { bedWidth: 60, bedDepth: 60 };
  assert.equal(grown({ ...p, ...small, bedWidth: 43, bedDepth: 43 }, 0), undefined, "no room");
  assert.equal(grown({ ...p, items: [bin(1, 0, 1, 1)], depth: 85 }, 0), undefined);
  // All of the width: it grows on both sides alike.
  const wide = grown({ ...p, items: [bin(0, 0, 4, 1)] }, 0);
  assert.equal(wide?.design.outsideWidth, 4 * 42 - 0.5 + 2 * 10.5);
  assert.equal(wide.design.alignment, "back");
  // A joint of 15 mm reaches further in where the bin's wall begins.
  const cove = grown({ ...p, width: 200, cove: 15, items: [bin(0, 0, 1, 1)] }, 0);
  const reach = 15 - Math.sqrt(15 ** 2 - (15 - 4.75) ** 2);
  assert.ok(cove && Math.abs(cove.design.outsideWidth - (41.5 + 16 - reach)) < 0.01);
});

test("free cells are filled with bins no larger than wanted", () => {
  const p = { ...plan, items: [bin(0, 0, 1, 1), bin(3, 1, 1, 1)] };
  const all = fillings(p, { width: 2, depth: 2 });
  assert.equal(
    all.reduce((sum, f) => sum + f.width * f.depth, 0),
    6,
  );
  assert.ok(all.every((f) => f.width <= 2 && f.depth <= 2));
  const items = [...p.items, ...all.map((f) => bin(f.x, f.y, f.width, f.depth))];
  assert.equal(misplaced({ ...p, items }).size, 0);
  assert.deepEqual(fillings({ ...p, items }, { width: 1, depth: 1 }), []);
  assert.equal(fillings({ ...plan, half: true, width: 189 }, { width: 1, depth: 1 }).length, 10);
});

test("no bin goes where the drawer has lost a corner", () => {
  const p = { ...plan, cornerShape: "slanted" as const, cornerWidth: 40, cornerDepth: 40 };
  assert.equal(closedIn(p).length, 4);
  assert.ok(!isFree(p, 0, 0, roomFor(1, 1)));
  assert.ok(isFree(p, 1, 0, roomFor(2, 2)));
  assert.equal(misplaced({ ...p, items: [bin(0, 0, 2, 1)] }).size, 1);
});

test("the list knows what is printed", () => {
  const items: PlanItem[] = [
    { ...bin(0, 0, 1, 1), printed: true },
    bin(1, 0, 1, 1),
    { ...bin(2, 0, 2, 1), printed: true },
  ];
  assert.deepEqual(
    printList({ ...plan, platePrinted: true, items }).map((p) => p.printed),
    [true, false, true],
  );
});

const area = (x: number, y: number, width: number, depth: number, more = {}): PlanItem => ({
  x,
  y,
  design: { ...newWalls(undefined, width, depth), ...more },
});

test("walls stand in a drawer beside bins", () => {
  const both = { ...plan, items: [area(0, 0, 2, 2), bin(2, 0, 2, 2)] };
  assert.deepEqual([...misplaced(both)], []);
  assert.deepEqual([...misplaced({ ...both, items: [area(1, 0, 2, 2), bin(2, 0, 2, 2)] })], [0, 1]);
});

test("below walls on the half grid the plate has half cells", () => {
  // Pulled over a cell and a half, or from the middle of one on, walls get that grid.
  assert.equal(newWalls(undefined, 2, 1).wallFeet, "1");
  assert.equal(newWalls(undefined, 1.5, 1).wallFeet, "2");
  assert.equal(newWalls(undefined, 1, 1, 0.5, 0).wallFeet, "2");
  const p = { ...plan, half: true, items: [area(0.5, 0, 2, 1.5, { wallFeet: "2" })] };
  assert.deepEqual(halvedCells(p), ["0.0", "0.1", "1.0", "1.1", "2.0", "2.1"]);
  assert.deepEqual([misplaced(p).size, unfooted(p).size], [0, 0]);
  assert.deepEqual(roomOf(p.items[0]?.design ?? toDesign({})).y.to, 1.5);
  assert.deepEqual(printList(p)[0]?.halved, halvedCells(p));
  assert.deepEqual(drawerParts(p)[0]?.halved, halvedCells(p));
  // With a plate of whole cells nothing is said about them.
  const whole = { ...plan, items: [area(0, 0, 2, 2)] };
  assert.deepEqual(halvedCells(whole), []);
  assert.ok(!("halved" in (printList(whole)[0] ?? {})));
});

test("large feet and clamps need whole cells", () => {
  const walls = area(0, 0, 1.5, 1, { wallFeet: "2" });
  const wrong = (item: PlanItem, more: PlanItem[] = [walls]) =>
    unfooted({ ...plan, half: true, items: [...more, item] }).has(more.length);
  // Beside the walls in a cell that is halved: half a cell is wide enough for a part of a foot only.
  assert.equal(wrong(bin(1.5, 0, 0.5, 1)), true);
  assert.equal(wrong(bin(1.5, 0, 0.5, 0.5)), false);
  assert.equal(wrong(bin(1.5, 0, 0.5, 1, { feet: "2" })), false);
  assert.equal(wrong(bin(1.5, 0, 0.5, 1, { base: "flat" })), false);
  assert.equal(wrong(bin(2, 0, 1, 1)), false);
  // Across the line between two cells.
  assert.equal(wrong(bin(0.5, 0, 1, 1), []), true);
  assert.equal(wrong(bin(0.5, 0, 1, 1, { feet: "2" }), []), false);
  assert.equal(wrong(bin(0.5, 0, 1.5, 1, { halfAt: "start" }), []), false);
  assert.equal(wrong(area(0.5, 0, 1, 1), []), true);
  // On other bins there is no plate.
  assert.equal(wrong({ ...bin(0.5, 0, 1, 1), layer: 1 }, []), false);
  // One of a free size that hangs over at one side.
  const free = { customSize: true, outsideWidth: 60, outsideDepth: 41.5, alignment: "left" };
  assert.equal(wrong(bin(0, 0, 1, 1, free), []), false);
  assert.equal(wrong(bin(0.5, 0, 1, 1, free), []), true);
  // A copy goes to whole cells while there are some.
  const p = { ...plan, half: true, items: [walls] };
  assert.equal((freePlace(p, bin(0, 0, 1, 1))?.x ?? NaN) % 1, 0);
});

test("a plate with other half cells has to be printed again", () => {
  const p = {
    ...plan,
    half: true,
    platePrinted: true,
    items: [{ ...area(0, 0, 1, 1, { wallFeet: "2" }), fixed: true as const }],
  };
  const moved = (x: number) =>
    settled(p, { ...p, items: [{ ...area(0, 0, 1, 1), ...p.items[0], x }] });
  assert.equal(moved(0).platePrinted, true);
  assert.equal(moved(1).platePrinted, false);
  assert.equal(settled(p, { ...p, items: [...p.items, bin(2, 0, 1, 1)] }).platePrinted, true);
});

test("walls stand on the plate only, and carry nothing", () => {
  const above = { ...plan, items: [bin(0, 0, 2, 2), { ...area(0, 0, 2, 2), layer: 1 }] };
  assert.deepEqual([...misplaced(above)], [1]);
  const below = { ...plan, items: [area(0, 0, 2, 2), { ...bin(0, 0, 2, 2), layer: 1 }] };
  assert.deepEqual([...standings(below).loose], [1]);
  // Six units of height, and the caps on them.
  assert.ok(Math.abs(standings({ ...plan, items: [area(0, 0, 2, 2)] }).high - 43.2) < 1e-6);
  assert.equal(grown({ ...plan, items: [area(0, 0, 2, 2)] }, 0), undefined);
});

test("walls of a plan are kept in its file, as they can be in a drawer", () => {
  const p = { ...plan, items: [area(0, 0, 2, 1, { wallsTurned: ["v1.0"] })] };
  const again = toPlan(JSON.parse(JSON.stringify(planChanges(p))));
  assert.deepEqual(again, p);
  assert.deepEqual(lostInPlan(planChanges(p)), []);
  const raw = { ...area(0, 0, 2, 1).design, rimAround: true, wallFeet: "2" };
  const { design } = toPlan({ items: [{ x: 0, y: 0, design: raw }] }).items[0] ?? {};
  assert.deepEqual([design?.rimAround, design?.wallFeet], [false, "2"]);
  assert.deepEqual(
    printList(p).map(({ name }) => name),
    ["baseplate", "walls-2x1x6"],
  );
  assert.deepEqual(
    drawerParts(p).map(({ x, y }) => [x, y]),
    [
      [0, 0],
      [-42, -21],
    ],
  );
});

test("feet and clamps get the grid that their place needs", () => {
  const p = {
    ...plan,
    items: [area(0, 0, 1.5, 1), bin(1.5, 0, 0.5, 1), bin(2, 0, 1, 1), bin(2.5, 1, 1, 1)],
  };
  const grids = (of: typeof p) =>
    settled(plan, of).items.map(({ design: d }) => (d.kind === "walls" ? d.wallFeet : d.feet));
  assert.deepEqual(grids(p), ["2", "2", "1", "2"]);
  assert.equal(unfooted(settled(plan, p)).size, 0);
  // Beside whole walls the same bin has a cell for itself, whatever it had before.
  const moved = settled(plan, p).items.map((i, n) => (n === 0 ? area(0, 0, 1, 1) : i));
  assert.deepEqual(grids({ ...p, items: moved.with(1, { ...bin(1, 0, 1, 1, { feet: "2" }) }) }), [
    ...["1", "1", "1", "2"],
  ]);
  // What the user chose stays, and what is printed with other feet has to be printed again.
  const fixed = { ...bin(0, 0, 1, 1, { feet: "4" }), fixed: true as const, printed: true as const };
  const kept = settled(plan, { ...plan, items: [fixed, { ...fixed, x: 1 }] });
  assert.deepEqual(kept.items, [fixed, { ...fixed, x: 1 }]);
  const { fixed: _, ...free } = fixed;
  assert.ok(!("printed" in (settled(plan, { ...plan, items: [free] }).items[0] ?? {})));
});

test("a file from before this keeps every grid as it was", () => {
  const items = [bin(0, 0, 1, 1), bin(1, 0, 1, 1, { feet: "2" }), bin(2.5, 0, 1, 1, { feet: "2" })];
  const opened = toPlan({ ...plan, items });
  assert.deepEqual(
    opened.items.map((i) => [i.design.feet, i.fixed === true]),
    [
      ["1", false],
      ["2", true],
      ["2", false],
    ],
  );
  assert.deepEqual(settled(opened, opened).items, opened.items);
  assert.deepEqual(toPlan(planChanges(opened)), opened);
  assert.deepEqual(lostInPlan(planChanges(opened)), []);
});

test("the plate gets half cells at its edge once something stands there", () => {
  const p = { ...plan, width: 189, platePrinted: true };
  assert.deepEqual([planGrid(p).cols, mostGrid(p).cols], [4, 4.5]);
  assert.ok(isFree(p, 4, 0, roomFor(0.5, 1)));
  assert.ok(!isFree(p, 4, 0, roomFor(1, 1)));
  const next = settled(p, { ...p, items: [bin(3.5, 0, 1, 1)] });
  assert.equal(planGrid(next).cols, 4.5);
  assert.equal(next.platePrinted, false);
  assert.equal(next.items[0]?.design.feet, "2");
  assert.equal(misplaced(next).size, 0);
  assert.equal(planGrid({ ...next, items: [] }).cols, 4);
  // The half cells at the edge are never filled by themselves.
  assert.equal(fillings(p, { width: 1, depth: 1 }).length, 8);
  assert.equal(fillings({ ...p, items: [bin(4, 0, 0.5, 1)] }, { width: 1, depth: 1 }).length, 8);
});

test("sides snap to whole cells, and to half a one near its middle", () => {
  assert.deepEqual(
    [2.1, 2.3, 2.4, 2.5, 2.6, 2.7].map((n) => snapped(n, 0.5)),
    [2, 2, 2.5, 2.5, 2.5, 3],
  );
  assert.equal(snapped(2.4, 1), 2);
  assert.equal(stepFor(bin(0, 0, 1, 1)), 0.5);
  assert.equal(stepFor({ ...bin(0, 0, 1, 1), fixed: true }), 1);
});

test("a side is pulled, and the others stay", () => {
  const still = { left: 0, right: 0, front: 0, back: 0 };
  const from = { ...bin(1, 1, 2, 1), printed: true as const };
  const wider = resized(from, { ...still, left: -0.5, back: 1 });
  assert.deepEqual([wider?.x, wider?.y], [0.5, 1]);
  assert.deepEqual([wider?.design.width, wider?.design.depth], [2.5, 2]);
  assert.ok(wider && !("printed" in wider));
  assert.equal(resized(from, { ...still, right: -2 }), undefined);
  assert.equal(resized(from, { ...still, left: -2 }), undefined);
  // One in millimetres keeps what it has beyond whole units.
  const free = bin(1, 0, 1, 1, { customSize: true, outsideWidth: 50, outsideDepth: 45 });
  const larger = resized(free, { ...still, left: -1 });
  assert.equal(larger?.design.outsideWidth, 92);
  const right = (i: PlanItem) => i.x + roomOf(i.design).x.to;
  assert.ok(larger && Math.abs(right(larger) - right(free)) < 1e-6);
});

test("walls stay where they are when a side of their area is pulled", () => {
  const still = { left: 0, right: 0, front: 0, back: 0 };
  const walls = area(1, 1, 3, 2, { wallsTurned: ["v1.0", "b0.2"], floorsOut: ["0.1"] });
  const wider = resized(walls, { ...still, left: -1, front: -1 });
  assert.deepEqual(wider?.design.wallsTurned, ["v2.1", "b0.3"]);
  assert.deepEqual(wider.design.floorsOut, ["1.2"]);
  // Half a cell more needs the half grid, where each piece is two.
  const half = resized(walls, { ...still, left: -0.5 });
  assert.equal(half?.design.wallFeet, "2");
  assert.deepEqual([...half.design.wallsTurned].sort(), ["b0.5", "b0.6", "v3.0", "v3.1"]);
  // What is pulled away is gone, the rest stays.
  assert.deepEqual(resized(walls, { ...still, left: 1 })?.design.wallsTurned, ["b0.1"]);
});

test("a copy on a layer goes where something carries it", () => {
  const p = { ...plan, items: [bin(3, 0, 1, 1), { ...bin(3, 0, 1, 1), layer: 1 }] };
  const one = p.items[1];
  assert.ok(one);
  // Nothing else is carried: then it is any free place.
  assert.ok(freePlace(p, one, 1));
  const more = { ...p, items: [...p.items, bin(1, 0, 1, 1)] };
  assert.deepEqual(freePlace(more, one, 1), { x: 1, y: 0 });
});

test("half a cell at the edge counts wherever an edge lies on it", () => {
  assert.equal(snappedWithin(4.2, 4, 4.5, 0.5), 4.5);
  assert.equal(snappedWithin(4.05, 4, 4.5, 0.5), 4);
  assert.equal(snappedWithin(9, 4, 4.5, 0.5), 4.5);
  assert.equal(snappedWithin(9, 4, 4, 0.5), 4);
  assert.equal(snappedWithin(4.2, 4, 4.5, 1), 4);
});

/** 8.5 units wide, so half cells at its edge make the border narrower. */
const oddDrawer = { ...emptyPlan, width: 360, depth: 252 };

test("half cells at the edge are free only where the others can stay", () => {
  const p = { ...oddDrawer, items: [bin(0, 0, 1, 1)] };
  const edge = grown(p, 0);
  assert.ok(edge);
  const full = { ...p, items: [edge] };
  assert.equal(misplaced(full).size, 0);
  const half = bin(8, 3, 0.5, 0.5);
  const after = settled(full, { ...full, items: [edge, half] });
  const free = isFree(full, 8, 3, roomOf(half.design));
  assert.equal(free, misplaced(after).size === 0);
  assert.equal(free, false);
  assert.ok(isFree({ ...p, items: [bin(0, 0, 1, 1)] }, 8, 3, roomOf(half.design)));
});

test("a half cell in a corner that is cut away is not free", () => {
  const p = {
    ...oddDrawer,
    cornerShape: "notch" as const,
    cornerWidth: 40,
    cornerDepth: 40,
    cornerBackLeft: false,
    cornerFrontLeft: false,
    cornerFrontRight: false,
    cornerBackRight: true,
  };
  const half = bin(8, 5, 0.5, 1);
  const after = settled(p, { ...p, items: [half] });
  assert.equal(misplaced(after).size, 1);
  assert.equal(isFree(p, 8, 5, roomOf(half.design)), false);
});

test("a bin of a free size keeps the side that is not pulled", () => {
  const edge = grown({ ...oddDrawer, items: [bin(0, 0, 1, 1)] }, 0);
  assert.ok(edge);
  const sides = (i: PlanItem) => {
    const { x } = roomOf(i.design);
    return [i.x + x.from, i.x + x.to] as const;
  };
  const [low, high] = sides(edge);
  for (const right of [0.5, 1, 1.5, 2]) {
    const to = resized(edge, { left: 0, right, front: 0, back: 0 });
    if (!to) continue;
    assert.ok(Math.abs(sides(to)[0] - low) < 0.03, `${right}: ${sides(to).join()}`);
    assert.ok(Math.abs(sides(to)[1] - high - right) < 0.03, `${right}: ${sides(to).join()}`);
  }
  assert.ok(resized(edge, { left: 0, right: 1, front: 0, back: 0 }));
});

test("what stays on the full grid does not snap to a half cell at the end", () => {
  assert.equal(snappedWithin(9.2, 8, 8.5, 1, 1), 8);
  assert.equal(snappedWithin(9.2, 8, 8.5, 0.5, 1), 8.5);
});

test("a pull that ends where it began changes nothing", () => {
  const one: PlanItem = { ...bin(0, 0, 1, 1), printed: true };
  assert.equal(resized(one, { left: 0, right: 0, front: 0, back: 0 }), one);
});

test("another drawer does not make an automatic grid the user's", () => {
  const p = { ...oddDrawer, items: [{ ...bin(0, 0, 1, 1), design: toDesign({ feet: "2" }) }] };
  assert.equal(withinLimits(p).items[0]?.fixed, undefined);
  // In a file of an old version it was the user's.
  assert.equal(toPlan(p).items[0]?.fixed, true);
});

const walls = (x: number, y: number, width: number, depth: number, more = {}): PlanItem => ({
  x,
  y,
  design: toDesign({ kind: "walls", wallStands: "rim", width, depth, ...more }),
});
const moved = (item: PlanItem, x: number) => {
  const p = { ...emptyPlan, items: [item] };
  const after = settled(p, { ...p, items: [{ ...item, x }] }).items[0];
  assert.ok(after);
  return after;
};
const standing = (i: PlanItem) =>
  wallPlan(i.design)
    .stretches.filter((s) => s.stands)
    .map((s) => [s.upright, s.at.toFixed(1), s.from.toFixed(1), s.to.toFixed(1)].join());

test("walls that were clicked on half lines outlast a move to whole cells", () => {
  const item = walls(0.5, 0, 2, 1, { wallFeet: "2", wallsTurned: ["v1.0", "v1.1", "v2.0"] });
  const there = moved(item, 1);
  assert.equal(there.design.wallFeet, "2");
  assert.deepEqual(standing(there), standing(item));
  assert.deepEqual(moved(there, 0.5).design, item.design);
});

test("a move by half a cell divides no compartment of walls, and back it is as before", () => {
  for (const wallStart of ["all", "outer", "none"]) {
    const item = walls(0, 0, 3, 2, { wallStart, wallsTurned: ["v1.0", "h1.2"] });
    const half = moved(item, 0.5);
    assert.equal(half.design.wallFeet, "2");
    const count = (i: PlanItem) => standing(i).length;
    assert.equal(count(half), 2 * count(item), wallStart);
    const back = moved(half, 1);
    assert.equal(back.design.wallFeet, "1");
    assert.deepEqual(standing(back), standing(item));
  }
});

test("walls that are pulled smaller do not turn others at their new end", () => {
  const item = walls(0, 0, 2.5, 1, { wallFeet: "2", wallsTurned: ["f0.4", "v4.0", "v4.1"] });
  const small = resized(item, { left: 0, right: -0.5, front: 0, back: 0 });
  assert.ok(small);
  const p = { ...emptyPlan, items: [item] };
  const after = settled(p, { ...p, items: [small] }).items[0];
  assert.deepEqual(after?.design.wallsTurned, []);
});

test("a copy goes where the plate stays as it is, and fast on an upper layer", () => {
  const p = { ...emptyPlan, width: 189, depth: 273, items: [bin(0, 0, 1, 0.5)] };
  const at = freePlace(p, bin(0, 0, 1, 0.5));
  assert.ok(at && at.y < 6, JSON.stringify(at));
  const items = Array.from({ length: 360 }, (_, i) => ({
    ...bin(i % 24, Math.floor(i / 24), 1, 1, { lip: "none" }),
  }));
  const large = { ...emptyPlan, width: 1010, depth: 700, items };
  // The time of the processor: what else the computer does meanwhile does not count.
  const begun = process.cpuUsage();
  freePlace(large, bin(0, 0, 1, 1), 1);
  const { user, system } = process.cpuUsage(begun);
  assert.ok((user + system) / 1000 < 2000);
});

test("a bin that sticks out does not change the plate", () => {
  const p = { ...oddDrawer, items: [bin(12, 0, 1, 1)] };
  assert.equal(planGrid(p).cols, 8);
  assert.equal(planGrid({ ...p, items: [bin(8, 0, 0.5, 1)] }).cols, 8.5);
});

test("a foot does not stand on two bins of the layer below", () => {
  const below = [bin(0, 0, 1, 1), bin(1, 0, 1, 1)];
  const on = (x: number) => {
    const p = { ...emptyPlan, items: below };
    const top = { ...bin(x, 0, 1, 1), layer: 1 };
    return settled(p, { ...p, items: [...below, top] }).items[2]?.design.feet;
  };
  assert.equal(on(0), "1");
  assert.equal(on(0.5), "2");
});

test("a bin with a thumbscrew keeps the grid that has the thread", () => {
  const item = bin(0, 0, 1, 1, { thumbscrew: true });
  assert.equal(moved(item, 0.5).design.feet, "1");
});

test("free cells are filled with bins no larger than the chosen half one", () => {
  const all = fillings(emptyPlan, { width: 0.5, depth: 1 });
  assert.ok(all.length > 0 && all.every((b) => b.width <= 0.5 && b.depth <= 1));
});

/** The same walls as new ones of this size have. */
const likeNew = (i: PlanItem) => {
  const { wallStart, width, depth } = i.design;
  return standing({ ...i, design: newWalls({ wallStands: "rim", wallStart }, width, depth, i.x) });
};

test("walls that are pulled or typed larger and smaller again are like new ones", () => {
  let seed = 7;
  const any = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (const wallStart of ["all", "outer"] as const)
    for (let round = 0; round < 150; round++) {
      let p: Plan = { ...emptyPlan, width: 420, depth: 420 };
      p = settled(p, { ...p, items: [walls(3, 3, 2, 2, { wallStart })] });
      const steps: string[] = [];
      const go = (next: PlanItem | undefined, what: string) => {
        if (!next || next.design.width < 1 || next.design.depth < 1) return;
        steps.push(what);
        p = settled(p, { ...p, items: [next] });
        const is = p.items[0];
        assert.ok(is);
        const outer = wallPlan(is.design).stretches.filter((s) => /^[lrfb]/.test(s.name));
        assert.ok(
          outer.every((s) => s.stands),
          `${wallStart}: ${steps.join(", ")}: an outer wall is gone`,
        );
      };
      const item = () => p.items[0] as PlanItem;
      for (let n = 0; n < 4; n++) {
        const [side, by] = [["left", "right", "front", "back"][any(4)] ?? "", (any(5) - 2) / 2];
        if (any(3) > 0)
          go(
            resized(item(), { left: 0, right: 0, front: 0, back: 0, [side]: by }),
            `${side} ${by}`,
          );
        else {
          const key = side === "left" || side === "right" ? "width" : "depth";
          const { design } = item();
          const to = toDesign({ ...design, [key]: design[key] + by });
          go({ ...item(), design: widened(design, to) }, `${key} ${by}`);
        }
      }
      // On whole cells again.
      const { x, y, design } = item();
      go(
        resized(item(), {
          left: -(x % 1),
          right: Math.ceil(x + design.width) - x - design.width,
          front: -(y % 1),
          back: Math.ceil(y + design.depth) - y - design.depth,
        }),
        "whole",
      );
      assert.equal(item().design.wallFeet, "1", `${wallStart}: ${steps.join(", ")}`);
      assert.deepEqual(standing(item()), likeNew(item()), steps.join(", "));
    }
});

test("a full foot on two bins below is marked", () => {
  const below = [bin(0, 0, 1, 1), bin(1, 0, 1, 1)];
  const top = (more: Partial<PlanItem>, x = 0.5): PlanItem => ({
    ...bin(x, 0, 1, 1),
    layer: 1,
    ...more,
  });
  const marked = (i: PlanItem) => unfooted({ ...emptyPlan, items: [...below, i] }).size;
  assert.equal(marked(top({ fixed: true })), 1);
  assert.equal(marked(top({ fixed: true }, 1)), 0);
  assert.equal(marked(top({ design: { ...bin(0, 0, 1, 1).design, feet: "2" } })), 0);
});

test("a copy with a thumbscrew goes only where its thread fits", () => {
  const p = { ...emptyPlan, width: 126, depth: 42 };
  const items = [bin(0, 0, 1.5, 1), bin(2.5, 0, 0.5, 1)];
  assert.equal(freePlace({ ...p, items }, bin(0, 0, 1, 1, { thumbscrew: true })), undefined);
  assert.deepEqual(freePlace({ ...p, items }, bin(0, 0, 1, 1)), { x: 1.5, y: 0 });
});

test("walls that were clicked stay when half a cell less is typed", () => {
  for (const [wallStart, name] of [
    ["outer", "v2.0"],
    ["all", "v2.0"],
    ["outer", "f0.2"],
  ] as const) {
    const item = walls(0, 0, 3, 1, { wallStart, wallsTurned: [name] });
    const p = { ...emptyPlan, items: [item] };
    const to = widened(item.design, toDesign({ ...item.design, width: 2.5 }));
    const typed = settled(p, { ...p, items: [{ ...item, design: to }] }).items[0];
    const pulled = resized(item, { left: 0, right: -0.5, front: 0, back: 0 });
    assert.ok(typed && pulled);
    assert.equal(typed.design.wallFeet, "2");
    assert.deepEqual(standing(typed), standing(pulled), `${wallStart} ${name}`);
  }
});

test("walls get the full grid again once nobody chooses the half one", () => {
  const item = walls(0, 0, 3, 3, { wallStart: "all" });
  const half = { ...item, design: edited(item.design, { wallFeet: "2" }) };
  assert.ok(standing(half).length > 3 * standing(item).length);
  assert.deepEqual(standing(freed(half)), standing(item));
  // On half cells they need it.
  assert.equal(freed({ ...half, x: 0.5 }).design.wallFeet, "2");
});
