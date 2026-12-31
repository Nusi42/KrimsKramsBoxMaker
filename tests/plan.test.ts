// The drawer plan's rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closedIn,
  drawerParts,
  emptyPlan,
  fillings,
  footed,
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
  replated,
  roomOf,
  toPlan,
  unfooted,
  type PlanItem,
} from "../app/plan-model.ts";
import { bedOf, PRINTERS } from "../kit/print/printers.ts";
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
  assert.ok(isFree(p, 1, 0, roomFor(1, 1), { but: 0 }));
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
  // What is made new there gets smaller feet, a copy another place.
  const p = { ...plan, half: true, items: [walls] };
  assert.equal(footed(p, bin(0, 0, 0.5, 1).design, 1.5, 0, 0).feet, "2");
  assert.equal(footed(p, bin(0, 0, 1, 1).design, 2, 0, 0).feet, "1");
  // It does not matter what the bin or the walls had that they are made like.
  const half = bin(0, 0, 1, 1, { feet: "2" }).design;
  assert.equal(footed(p, half, 2, 0, 0).feet, "1");
  assert.equal(footed(p, half, 2.5, 0, 0).feet, "2");
  assert.equal(footed(p, { ...half, feet: "4" }, 2, 0, 0).feet, "4");
  assert.equal(newWalls({ wallFeet: "2" }, 2, 1, 1, 0).wallFeet, "1");
  assert.equal((freePlace(p, roomOf(bin(0, 0, 1, 1).design))?.x ?? NaN) % 1, 0);
});

test("a plate with other half cells has to be printed again", () => {
  const p = {
    ...plan,
    half: true,
    platePrinted: true,
    items: [area(0, 0, 1, 1, { wallFeet: "2" })],
  };
  const moved = (x: number) =>
    replated(p, { ...p, items: [{ ...area(0, 0, 1, 1), ...p.items[0], x }] });
  assert.equal(moved(0).platePrinted, true);
  assert.equal(moved(1).platePrinted, false);
  assert.equal(replated(p, { ...p, items: [...p.items, bin(2, 0, 1, 1)] }).platePrinted, true);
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
    ["1x-baseplate", "1x-walls-2x1x6"],
  );
  assert.deepEqual(
    drawerParts(p).map(({ x, y }) => [x, y]),
    [
      [0, 0],
      [-42, -21],
    ],
  );
});
