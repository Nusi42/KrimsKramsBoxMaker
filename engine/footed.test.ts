// Walls on feet of their own: every piece is put where it belongs on a
// baseplate, and nothing may be in the way of anything else.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build } from "./build.ts";
import type { Design } from "./design.ts";
import {
  capSolid,
  floorLevel,
  floorSolid,
  footedPieces,
  footedPlan,
  footedWall,
  type Placed,
} from "./footed.ts";
import type { Manifold } from "./shapes.ts";
import { design, freshShapes, part, wasm } from "./testing.ts";
import { ARMS, movedWalls, pieceCount, wallTop } from "./walls.ts";

const footed = (over: Partial<Design> = {}) =>
  design({ kind: "walls", wallStands: "feet", floorStyle: "tiles", ...over });
const shared = (a: Manifold, b: Manifold) => a.intersect(b).volume();
/** Whether their boxes come within 2 mm of each other. */
const close = (a: Manifold, b: Manifold) => {
  const [p, q] = [a.boundingBox(), b.boundingBox()];
  return ([0, 1] as const).every((k) => p.min[k] < q.max[k] + 2 && q.min[k] < p.max[k] + 2);
};
const put = (m: Manifold, p: Placed<unknown>) => m.rotate([0, 0, p.turn]).translate([p.x, p.y, 0]);

const inner = { width: 5, depth: 4, wallsTurned: ["v2.0", "v2.1", "h1.2", "h2.0"] };
const cases: [string, Partial<Design>, Partial<Design>][] = [
  ["around", { width: 4, depth: 3 }, {}],
  ["everywhere", { width: 3, depth: 3, wallStart: "all" }, {}],
  ["here and there", inner, {}],
  ["thick, with a pattern", { ...inner, panel: 3, wallPattern: "honeycomb" }, {}],
  ["split", { width: 5, depth: 2, wallLongest: 2 }, {}],
  ["on the half grid", { width: 2, depth: 2, wallFeet: "0.5" }, { plateGrid: "2" }],
  ["in a single cell", { width: 1, depth: 1 }, {}],
];

for (const wallsAt of ["middle", "lines"] as const) {
  for (const [name, over, plate] of cases) {
    if (wallsAt === "middle" && over.width === 1) continue;
    test(`walls with feet fit: ${name}, ${wallsAt}`, async () => {
      const s = await freshShapes();
      const d = footed({ ...over, wallsAt });
      const plan = footedPlan(d);
      const p = part(s, "baseplate", {
        kind: "baseplate",
        width: d.width,
        depth: d.depth,
        ...plate,
      });
      const walls = plan.walls.map((w) => put(footedWall(s, d, w.shape), w));
      const floors = plan.floors.map((f) => put(floorSolid(s, d, f.shape), f));
      const standing = [...walls, ...floors];
      assert.ok(walls.length > 0);
      standing.forEach((a, i) => {
        assert.equal(a.decompose().length, 1, `piece ${i} is one body`);
        assert.ok(Math.abs(a.boundingBox().min[2]) < 1e-6, `piece ${i} stands on the plate`);
        assert.ok(shared(a, p) < 1e-3, `piece ${i} and the plate`);
        // Only neighbours can hold it, and the plate.
        const near = s.union([p, ...standing.filter((o, j) => j !== i && close(a, o))]);
        for (const [x, y] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const)
          assert.ok(shared(a.translate([x, y, 0]), near) > 0.2, `piece ${i} is held`);
        standing.slice(i + 1).forEach((b, j) => {
          assert.ok(shared(a, b) < 1e-3, `pieces ${i} and ${i + 1 + j}`);
        });
      });
      // Every cell has a foot of something, and all is level.
      const plane = s.box(
        { x0: -400, x1: 400, y0: -400, y1: 400 },
        floorLevel(d) - 0.1,
        floorLevel(d),
      );
      const covered = standing.reduce((sum, m) => sum + shared(m, plane), 0) / 0.1;
      const all = d.width * d.depth * 42 * 42;
      assert.ok(covered > all * 0.93, `${covered} of ${all} is covered`);
      // Each cap finds a turn in which it takes the walls, holds them and is flush with them.
      for (const c of plan.caps) {
        const turns = [0, 90, 180, 270].map((q) =>
          capSolid(s, d, c.kind).rotate([0, 0, q]).translate([c.x, c.y, 0]),
        );
        const best = turns.find((cap) => walls.every((w) => shared(cap, w) < 1e-3));
        assert.ok(best, `no turn of a ${c.kind} cap takes its walls`);
        const touched = walls.filter((w) =>
          [
            [0.5, 0],
            [-0.5, 0],
            [0, 0.5],
            [0, -0.5],
          ].some(([x = 0, y = 0]) => shared(best, w.translate([x, y, 0])) > 0.1),
        );
        assert.equal(touched.length, ARMS[c.kind].length, `a ${c.kind} cap holds all its walls`);
        assert.ok(Math.abs(best.boundingBox().max[2] - wallTop(d)) < 1e-6);
        const { min, max } = best.boundingBox();
        assert.ok(Math.max(max[0], -min[0]) <= d.width * 21 - 0.25 + 1e-6);
        assert.ok(Math.max(max[1], -min[1]) <= d.depth * 21 - 0.25 + 1e-6);
      }
    });
  }
}

test("equal pieces are counted together, however they stand", () => {
  const square = footedPieces(footed({ width: 3, depth: 3 }));
  assert.deepEqual(square.caps, [["L", 4]]);
  assert.deepEqual(
    square.walls.map((w) => [w.name, w.count]),
    [["wall-2-units", 4]],
  );
  assert.deepEqual(
    square.floors.map((f) => [f.name, f.count]),
    [["floor-1x1", 1]],
  );
});

test("a floor can be left out, has any shape, and is split when it is too large", () => {
  const names = (over: Partial<Design>) =>
    footedPieces(footed({ width: 6, depth: 6, ...over })).floors.map((f) => [f.name, f.count]);
  assert.deepEqual(names({}), [["floor-4x4", 1]]);
  assert.deepEqual(names({ floorsOut: ["1.1"] }), [["floor-15-cells", 1]]);
  assert.deepEqual(names({ floorLargest: 2 }), [["floor-2x2", 4]]);
  assert.deepEqual(names({ floorStyle: "none" }), []);
});

test("flat floors have no feet, and a pattern opens them", async () => {
  const s = await freshShapes();
  const shape = { cells: [[0, 0]] as [number, number][], cols: 1, rows: 1 };
  const flat = floorSolid(s, footed({ floorStyle: "flat" }), shape);
  const { min, max } = flat.boundingBox();
  assert.ok(Math.abs(max[2] - min[2] - 1.2) < 1e-6);
  const open = floorSolid(s, footed({ floorStyle: "flat", floorPattern: "squares" }), shape);
  assert.ok(open.volume() < flat.volume() * 0.9);
  assert.ok(open.genus() > 3);
});

test("spare walls and caps come on top, and the whole set is built", async () => {
  const d = footed({ width: 4, depth: 3, spareWalls: 2, spareT: 1, spareEnd: 5 });
  assert.equal(pieceCount(d), 4 + 2 + 4 + 1 + 1);
  const { parts } = await build(wasm, d);
  assert.equal(parts.length, pieceCount(d));
  for (const p of parts) assert.ok(p.volume > 0);
});

test("walls that were clicked stay where they are when all go to the lines", () => {
  const cells = design({
    kind: "walls",
    width: 4,
    depth: 3,
    wallStands: "feet",
    wallsTurned: ["v1.1", "h1.0"],
  });
  const lines = design({ ...cells, wallsAt: "lines", wallsTurned: movedWalls(cells, "lines") });
  // The one at the back still reaches the back wall.
  assert.deepEqual([...lines.wallsTurned].sort(), ["h1.0", "v1.1", "v1.2"]);
  assert.deepEqual([...movedWalls(lines, "middle")].sort(), ["h1.0", "v1.1"]);
});
