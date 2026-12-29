// The outside edge of a baseplate: its width, its rim, and drawers with rounded joints.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cornerOf, plateLayout } from "./baseplate.ts";
import type { Design } from "./design.ts";
import type { Manifold } from "./shapes.ts";
import { SOCKET_HEIGHT } from "./spec.ts";
import { design, freshShapes, part } from "./testing.ts";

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

test("corners stop before they reach a socket", async () => {
  const s = await freshShapes();
  const sharp = plate({ edgeCorner: 50 });
  near(cornerOf(sharp, plateLayout(sharp)), 4);
  // Near the top, where the bars are narrowest: one outline and six closed sockets.
  for (const edge of [0, 0.5, 3, 10]) {
    const solid = part(s, "baseplate", plate({ edge, edgeCorner: 99 }));
    assert.equal(solid.slice(SOCKET_HEIGHT - 0.3).numContour(), 7, `edge ${edge}`);
  }
});

test("round corners never take the whole plate", async () => {
  const s = await freshShapes();
  // The corner is wider than half the plate.
  const small = part(
    s,
    "baseplate",
    plate({ width: 1, depth: 1, edge: 50, edgeCorner: 100 }),
  ).boundingBox();
  near(small.max[0] - small.min[0], 142);
  // A ring around a cell left out keeps its bars.
  const ring = part(
    s,
    "baseplate",
    plate({ depth: 3, edge: 10, edgeCorner: 35, plateCells: ["1.1"] }),
  );
  near(ring.boundingBox().max[0], 73);
  assert.equal(ring.slice(1).numContour(), 1 + 9);
});

test("a screw's head below a magnet leaves the floor whole", async () => {
  const s = await freshShapes();
  for (const mountHoles of ["countersunk", "counterbore"] as const) {
    const over = plate({ plateStyle: "solid", plateMagnets: true, mountHoles });
    const solid = part(s, "baseplate", over);
    const low = solid.slice(0.3);
    // At the bottom only the screws themselves go through: four holes of their width.
    const { outline } = plateLayout(over);
    const whole = (outline.x1 - outline.x0) * (outline.y1 - outline.y0);
    const screws = 4 * Math.PI * (over.mountDiameter / 2) ** 2;
    assert.ok(whole - low.area() < screws + 20, `${mountHoles}: ${whole - low.area()}`);
  }
});

/** The outermost point of a plate above each height, on the right. */
const right = (solid: Manifold, z: number) =>
  Math.max(
    ...solid
      .slice(z)
      .toPolygons()
      .flat()
      .map(([x]) => x),
  );

test("a plate lies on the drawer's rounded joint without touching it", async () => {
  const s = await freshShapes();
  for (const radius of [1, 6, 12, 40]) {
    for (const edgeHeight of [0, 15]) {
      const over = plate({ ...DRAWER, drawerWidth: 250, coveRadius: radius, edgeHeight });
      const solid = part(s, "baseplate", over);
      const { max } = solid.boundingBox();
      // The drawer's side.
      const { x1 } = plateLayout(over).outline;
      for (let z = 0.05; z < max[2]; z += 0.23) {
        const joint = z < radius ? radius - Math.sqrt(radius ** 2 - (radius - z) ** 2) : 0;
        const free = x1 - right(solid, z) - joint;
        assert.ok(free > -0.01, `radius ${radius}, height ${z}: ${free}`);
      }
      // All sockets are whole: one outline and one hole for each.
      const { xs, ys } = plateLayout(over);
      assert.equal(solid.slice(0.1).numContour(), 1 + xs.length * ys.length, `radius ${radius}`);
    }
  }
});

test("the joint takes room from the border first, then from the grid", () => {
  const units = (coveRadius: number) => plateLayout(plate({ ...DRAWER, coveRadius })).xs.length;
  // 150 wide leaves 12 on each side of three units.
  assert.deepEqual([0, 13, 14].map(units), [3, 3, 2]);
  // Without a drawer the plate grows around the grid.
  const { outline } = plateLayout(plate({ coveRadius: 11.2 }));
  near(outline.x1 - outline.x0, 126 + 20);
});

test("the edge is not rounded below where a cell was left out", async () => {
  const s = await freshShapes();
  const over = plate({ coveRadius: 8, plateCells: ["2.1"] });
  const solid = part(s, "baseplate", over);
  // Inside the plate's outline, the bar beside the missing cell is whole down to the floor.
  assert.equal(solid.slice(0.1).numContour(), 1 + 5);
  near(right(solid.trimByPlane([0, 1, 0], 15), 0.1), 21);
});

test("a drawer can have the joint on some sides only", async () => {
  const s = await freshShapes();
  const all = plate({ ...DRAWER, drawerWidth: 250, coveRadius: 8 });
  const some = { ...all, coveLeft: false, coveBack: false };
  // The plate gives way only where the joint is.
  const { outline } = plateLayout(some);
  const low = part(s, "baseplate", some).slice(0.05).bounds();
  near(low.min[0], outline.x0);
  near(low.max[1], outline.y1);
  near(low.max[0], outline.x1 - 8, 0.05);
  near(low.min[1], outline.y0 + 8, 0.05);
  // Only those sides need the room: 134 leaves 4 on both sides, or 8 on one.
  const units = (over: Partial<Design>) =>
    plateLayout(plate({ ...DRAWER, drawerWidth: 134, coveRadius: 9, ...over })).xs.length;
  assert.equal(units({}), 2);
  assert.equal(units({ coveLeft: false }), 3);
  // Without a side there is no joint.
  const none = { coveFront: false, coveBack: false, coveLeft: false, coveRight: false };
  near(
    part(s, "baseplate", { ...all, ...none }).volume(),
    part(s, "baseplate", { ...all, coveRadius: 0 }).volume(),
  );
});
