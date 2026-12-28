// The outside edge of a baseplate: its width, its rim, and drawers with curved sides.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bevelOf, cornerOf, plateLayout } from "./baseplate.ts";
import type { Design } from "./design.ts";
import { SOCKET_HEIGHT } from "./spec.ts";
import { design, freshShapes, make, part } from "./testing.ts";

const plate = (over: Partial<Design> = {}) =>
  design({ kind: "baseplate", width: 3, depth: 2, split: false, ...over });
const near = (a: number, b: number, by = 0.02) => {
  assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
};
const DRAWER = { fitDrawer: true, drawerWidth: 150, drawerDepth: 100 } as const;

test("the edge goes around the grid, the same or each side by itself", async () => {
  const s = await freshShapes();
  const all = part(s, "baseplate", plate({ edge: 5 })).boundingBox();
  near(all.max[0] - all.min[0], 126 + 10);
  near(all.max[1] - all.min[1], 84 + 10);
  const each = plate({ edge: 9, edgeEach: true, edgeLeft: 7, edgeBack: 3 });
  const { min, max } = part(s, "baseplate", each).boundingBox();
  assert.deepEqual(
    [min[0], max[0], min[1], max[1]].map((v) => Math.round(v * 100) / 100),
    [-70, 63, -42, 45],
  );
});

test("in a drawer the edge takes its room from the border, then from the grid", () => {
  const units = (over: Partial<Design>) => {
    const { xs, outline } = plateLayout(plate({ ...DRAWER, ...over }));
    near(outline.x1 - outline.x0, 150);
    return xs.length;
  };
  assert.equal(units({}), 3);
  assert.equal(units({ edge: 12 }), 3);
  assert.equal(units({ edge: 13 }), 2);
  const { xs, outline } = plateLayout(
    plate({ ...DRAWER, borderX: "start", edgeEach: true, edgeLeft: 4 }),
  );
  near((xs[0]?.from ?? 0) - outline.x0, 4);
});

test("a rim stands on the edge and leaves the bins their room", async () => {
  const s = await freshShapes();
  const over = plate({ edge: 4, edgeHeight: 10 });
  const solid = part(s, "baseplate", over);
  near(solid.boundingBox().max[2], SOCKET_HEIGHT + 10);
  const bin = part(s, "bin", { width: 3, depth: 2 });
  near(solid.intersect(bin).volume(), 0);
  // It is closed, however round the corners are.
  const round = part(s, "baseplate", { ...over, edgeCorner: 99 });
  assert.equal(round.slice(SOCKET_HEIGHT + 5).numContour(), 2);
  // Without an edge there is nothing for it to stand on.
  near(part(s, "baseplate", plate({ edgeHeight: 10 })).boundingBox().max[2], SOCKET_HEIGHT);
});

test("corners and the lower edge stop before they reach a socket", async () => {
  const s = await freshShapes();
  near(cornerOf(plate({ edgeCorner: 50 }), 0), 4);
  near(bevelOf(plate({ edgeBevel: 50 }), 2), 3.2);
  // Near the top, where the bars are narrowest: one outline and six closed sockets.
  for (const edge of [0, 0.5, 3, 10]) {
    const solid = part(s, "baseplate", plate({ edge, edgeCorner: 99 }));
    assert.equal(solid.slice(SOCKET_HEIGHT - 0.3).numContour(), 7, `edge ${edge}`);
  }
  const below = part(s, "baseplate", plate({ edge: 3, edgeBevel: 4 }));
  const low = below.intersect(s.box({ x0: -99, x1: 99, y0: -99, y1: 99 }, 0, 0.1)).boundingBox();
  near(low.max[0], 62);
  near(below.boundingBox().max[0], 66);
});

test("curved sides go through the drawer's corners and never cut the grid", async () => {
  const s = await freshShapes();
  const over = plate({ ...DRAWER, curved: true, curveFront: 8, curveLeft: -9, edgeCorner: 0 });
  const { xs, outline, reach, narrowest } = plateLayout(over);
  near(outline.x1 - outline.x0, 150);
  near(reach.y0, outline.y0 - 8);
  near(reach.x0, outline.x0);
  assert.ok((xs[0]?.from ?? 0) >= outline.x0 + 9 - 1e-6 && narrowest >= 0);
  const solid = part(s, "baseplate", over);
  const { min } = solid.boundingBox();
  near(min[1], outline.y0 - 8);
  // The middle of the left side lies 9 further in than its corners.
  const middle = (outline.y0 + outline.y1) / 2;
  const strip = { x0: -200, x1: 200, y0: middle - 0.5, y1: middle + 0.5 };
  near(solid.intersect(s.box(strip, 0, 9)).boundingBox().min[0], outline.x0 + 9);
});

test("a curved plate is split into pieces that hold together and fit the bed", async () => {
  const s = await freshShapes();
  const over = {
    ...DRAWER,
    drawerWidth: 500,
    drawerDepth: 380,
    curved: true,
    curveBack: 20,
    edge: 4,
    edgeHeight: 4,
    split: true,
    bedWidth: 220,
    bedDepth: 220,
  };
  const pieces = make(s, plate(over)).filter((p) => p.name.startsWith("baseplate"));
  assert.ok(pieces.length >= 6);
  for (const { name, solid } of pieces) {
    const { min, max } = solid.boundingBox();
    assert.ok(max[0] - min[0] <= 220.01 && max[1] - min[1] <= 220.01, name);
    assert.equal(solid.decompose().length, 1, name);
  }
});
