// A number that is cut off: the design with the used one is the same design.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "./build.ts";
import { toDesign } from "./design.ts";
import { fieldOf } from "./fields.ts";
import { wasm } from "./testing.ts";
import { isOnePiece, LIMITED, usedInstead, type Limited } from "./used.ts";

const shapesOf = async (design: object) => {
  const { parts, count } = await build(wasm, toDesign(design));
  return [count, parts.map((p) => [p.name, p.positions])];
};
const HOLES = { interior: "holes", width: 2, depth: 2 };
const GRIPS = { gripFront: true, gripBack: true };
const DRAWER = { kind: "baseplate", fitDrawer: true, cornerShape: "notch" };
/** Designs in which a number is too large, or too small. */
const CASES: Record<Limited, object[]> = {
  holeDepth: [HOLES, { ...HOLES, base: "flat", fillDrop: 5 }, { ...HOLES, lid: "sliding" }],
  holeColumns: [HOLES, { ...HOLES, holeShape: "hexagon" }],
  holeRows: [HOLES, { ...HOLES, holeShape: "rectangle", holeLength: 30 }],
  holeChamfer: [HOLES, { ...HOLES, holeSpacing: 3 }],
  fillDrop: [HOLES, { interior: "solid", base: "flat" }],
  dividerDrop: [
    { columns: 2, width: 2 },
    { columns: 2, width: 2, lid: "sliding" },
  ],
  insertSlots: [{ depth: 2 }],
  scoopRadius: [
    { scoop: true, depth: 2 },
    { scoop: true, columns: 2, heightUnits: 3 },
    { kind: "cabinet", drawerGrid: false, scoop: true },
  ],
  patternDepth: [{ wallPattern: "honeycomb", width: 2, wall: 1.6, patternDepth: 1 }],
  gripWidth: [GRIPS],
  gripHeight: [GRIPS, { ...GRIPS, width: 3, depth: 3, floorEdge: 3 }],
  cornerWidth: [DRAWER],
  cornerDepth: [DRAWER],
  plateFloor: [{ kind: "baseplate", plateStyle: "weighted" }],
};

for (const key of LIMITED)
  test(`what is used of ${key} is what the parts are built with`, async () => {
    const field = fieldOf(key);
    assert.ok(field.type === "number");
    for (const more of CASES[key]) {
      const base = { kind: "bin", ...more };
      let cut = 0;
      for (const value of [field.min, field.max]) {
        const design: object = { ...base, [key]: value };
        const used = usedInstead(key, toDesign(design));
        if (used === undefined) continue;
        cut++;
        assert.deepEqual(await shapesOf({ ...base, [key]: used }), await shapesOf(design));
        assert.equal(usedInstead(key, toDesign({ ...base, [key]: used })), undefined);
        // A corner takes whole cells, so only much less can be seen.
        const share = key.startsWith("corner") ? 0.5 : 0.9;
        // It is the limit itself: a little less is another design.
        const less = field.step >= 1 && !key.startsWith("corner") ? used - 1 : used * share;
        if (value === field.max && less >= field.min && less > 0)
          assert.notDeepEqual(await shapesOf({ ...base, [key]: less }), await shapesOf(design));
      }
      assert.ok(cut > 0, JSON.stringify(more));
    }
  });

test("a number that is used as it is needs no word", () => {
  assert.equal(
    usedInstead("holeDepth", toDesign({ kind: "bin", ...HOLES, holeDepth: 5 })),
    undefined,
  );
  assert.equal(usedInstead("holeDepth", toDesign({ kind: "bin", holeDepth: 300 })), undefined);
});

test("a plate is one piece until it has to be cut", () => {
  const plate = (more: object) => isOnePiece(toDesign({ kind: "baseplate", ...more }));
  assert.ok(plate({ width: 3 }));
  assert.ok(!plate({ width: 12 }));
  assert.ok(!plate({ width: 3, splitAt: ["x1"] }));
  assert.ok(plate({ width: 12, split: false }));
});
