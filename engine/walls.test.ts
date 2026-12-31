// Walls and joints: which are needed, and that they fit each other and the plate.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, outsideSize } from "./build.ts";
import type { Design } from "./design.ts";
import { design, freshShapes, make, part, wasm } from "./testing.ts";
import type { Manifold } from "./shapes.ts";
import { FOOT_HEIGHT } from "./spec.ts";
import { JOINTS, jointSolid, pieces, wallPlan, wallSolid, wallTop } from "./walls.ts";

const walls = (over: Partial<Design> = {}) => design({ kind: "walls", ...over });
const shared = (a: Manifold, b: Manifold) => a.intersect(b).volume();
const near = (a: number, b: number) => {
  assert.ok(Math.abs(a - b) < 1e-3, `${a} is not ${b}`);
};

test("the walls around a rectangle need four corners", () => {
  assert.deepEqual(pieces(walls({ width: 4, depth: 3 })), {
    joints: [["L", 4]],
    walls: [
      [2, 2],
      [3, 2],
    ],
  });
});

test("inner walls bring T and cross joints, and an end where one stops", () => {
  const all = pieces(walls({ width: 3, depth: 3, wallStart: "all" }));
  assert.deepEqual(all, {
    joints: [
      ["L", 4],
      ["T", 4],
      ["cross", 1],
    ],
    walls: [[1, 12]],
  });
  const one = pieces(walls({ width: 3, depth: 3, wallsTurned: ["v1.0"] }));
  assert.deepEqual(one.joints, [
    ["end", 1],
    ["L", 4],
    ["T", 1],
  ]);
});

test("a wall taken out at a side leaves two ends", () => {
  const { joints } = pieces(walls({ width: 4, depth: 2, wallsTurned: ["f0.1"] }));
  assert.deepEqual(joints, [
    ["end", 2],
    ["L", 4],
  ]);
});

test("a long wall is split at a straight joint", () => {
  const { joints, walls: made } = pieces(walls({ width: 8, depth: 2, wallLongest: 4 }));
  assert.deepEqual(joints, [
    ["straight", 2],
    ["L", 4],
  ]);
  assert.deepEqual(made, [
    [1, 2],
    [3, 2],
    [4, 2],
  ]);
});

test("spare parts come on top, and walls of the same length are counted together", () => {
  const spare = pieces(walls({ spareT: 2, spareL: 1, spareWalls: 3 }));
  assert.deepEqual(spare, {
    joints: [
      ["L", 5],
      ["T", 2],
    ],
    walls: [[1, 7]],
  });
});

test("outer walls keep their choice when the size changes", () => {
  const stands = (width: number) =>
    wallPlan(walls({ width, wallsTurned: ["r0.0"] })).stretches.filter((s) => !s.stands);
  assert.deepEqual(
    [2, 2, 5].map((w) => stands(w).find((s) => s.name === "r0.0")?.label),
    Array(3).fill("Right wall, piece 1"),
  );
});

for (const [name, over, plate] of [
  ["on the full grid", {}, {}],
  ["on the half grid", { wallFeet: "2" }, { plateGrid: "2" }],
  ["with thick walls on the half grid", { wallFeet: "2", panel: 3 }, { plateGrid: "2" }],
] satisfies [string, Partial<Design>, Partial<Design>][]) {
  test(`joints and walls fit each other and a baseplate ${name}`, async () => {
    const s = await freshShapes();
    const d = walls({ width: 3, depth: 2, wallStart: "all", ...over });
    const p = part(s, "baseplate", { kind: "baseplate", width: 3, depth: 2, ...plate });
    const plan = wallPlan(d);
    const joints = plan.joints.map((j) => ({ ...j, wants: jointSolid(s, d, j.kind) }));
    const standing = plan.walls.map((w) => {
      const middle = w.from + (w.count * plan.step) / 2;
      const up = wallSolid(s, d, w.count * plan.units)
        .rotate([90, 0, 0])
        .translate([0, d.panel / 2, FOOT_HEIGHT]);
      return w.upright
        ? up.rotate([0, 0, 90]).translate([w.at, middle, 0])
        : up.translate([middle, w.at, 0]);
    });
    assert.ok(joints.length > 0 && standing.length > 0);
    // Each joint turned the way its walls go.
    const placed = joints.map((j) => {
      const fits = [0, 90, 180, 270].map((turn) =>
        j.wants.rotate([0, 0, turn]).translate([j.x, j.y, 0]),
      );
      const best = fits.find((f) => standing.every((w) => shared(f, w) < 0.1 * wallTop(d)));
      assert.ok(best, `no turn of a ${j.kind} joint takes its walls`);
      return best;
    });
    for (const j of placed) {
      near(shared(j, p), 0);
      assert.ok(shared(j.translate([1, 0, 0]), p) > 1);
    }
    for (const w of standing) {
      near(shared(w, p), 0);
      // It cannot leave sideways or lengthwise, only upwards.
      const touches = (by: [number, number, number]) =>
        placed.reduce((sum, j) => sum + shared(w.translate(by), j), 0);
      assert.ok(touches([1, 0, 0]) > 1);
      assert.ok(touches([0, 1, 0]) > 1);
      // Upwards only the ribs of the slots press on it.
      assert.ok(touches([0, 0, 5]) <= touches([0, 0, 0]) + 1e-3);
      assert.ok(touches([0, 0, 0]) < 0.2 * wallTop(d));
      near(w.boundingBox().max[2], wallTop(d));
    }
    placed.forEach((a, i) => {
      for (const b of placed.slice(i + 1)) near(shared(a, b), 0);
    });
  });
}

test("every joint is one body that stands on its foot", async () => {
  const s = await freshShapes();
  for (const kind of JOINTS) {
    const j = jointSolid(s, walls(), kind);
    assert.equal(j.decompose().length, 1);
    near(j.boundingBox().min[2], 0);
  }
});

test("each kind once says how many are needed, and far too many parts are made so", async () => {
  const once = await build(wasm, walls({ eachOnce: true }));
  assert.deepEqual(
    once.parts.map((p) => p.name),
    ["joint-L-x4", "wall-1-units-x4"],
  );
  const many = await build(wasm, walls({ width: 20, depth: 20, wallStart: "all" }));
  assert.equal(many.parts.length, 4);
  assert.match(many.notes.join(), /more than 300 parts/);
});

test("the size is that of the cells it needs, and nothing at all is said in words", async () => {
  assert.deepEqual(outsideSize(walls({ width: 4, depth: 2.5 })), [167.5, 83.5, 42]);
  await assert.rejects(build(wasm, walls({ wallStart: "none" })), /No wall stands/);
  await assert.rejects(build(wasm, walls({ wallFeet: "2", panel: 4, pitch: 20 })), /too thick/);
});

test("in a drawer walls touch neither the plate nor the bins and walls beside them", async () => {
  const s = await freshShapes();
  const plate = part(s, "baseplate", {
    kind: "baseplate",
    width: 4,
    depth: 2,
    plateStyle: "frame",
  });
  const bin = part(s, "bin", { width: 2, depth: 2 });
  const [low = 0, high = 0] = [0, 0].map((_, i) => bin.boundingBox()[i ? "max" : "min"][0]);
  const beside = bin.translate([42 - (low + high) / 2, 0, 0]);
  const ways: Partial<Design>[] = [
    { wallStands: "rim" },
    { wallStands: "rim", floorStyle: "flat" },
    { wallStands: "feet", wallsAt: "lines", floorStyle: "tiles" },
    { wallStands: "feet", wallsAt: "middle" },
    { wallStands: "joints" },
  ];
  for (const way of ways) {
    const name = JSON.stringify(way);
    const over = { width: 2, depth: 2, wallStart: "all", rimAround: false, ...way } as const;
    const all = s.union(
      make(s, { kind: "walls", ...over }).flatMap((p) => (p.home ? [p.home] : [])),
    );
    const { min, max } = all.boundingBox();
    assert.ok(min[0] >= -42 && max[0] <= 42 && min[1] >= -42 && max[1] <= 42, name);
    const here = all.translate([-42, 0, 0]);
    assert.ok(shared(here, beside) < 0.01, `${name} and a bin: ${shared(here, beside)}`);
    const other = all.translate([42, 0, 0]);
    assert.ok(shared(here, other) < 0.01, `${name} and walls: ${shared(here, other)}`);
    // On the rim they press a little, as they do on a plate of their own.
    assert.ok(shared(here, plate) < 1, `${name} and the plate: ${shared(here, plate)}`);
  }
});

test("walls on the half grid stand on halved cells, beside bins on whole ones", async () => {
  const s = await freshShapes();
  const size = { kind: "baseplate", width: 4, depth: 2, plateStyle: "frame" } as const;
  const halved = ["0.0", "0.1", "1.0", "1.1"];
  const plate = make(s, size, { halved })[0]?.solid;
  assert.ok(plate);
  const at = (solid: Manifold, x: number, y: number) => solid.translate([x, y, 0]);
  const whole = at(part(s, "bin", { width: 2, depth: 2 }), 42, 0);
  const narrow = at(part(s, "bin", { width: 0.5, depth: 2, feet: "2" }), -10.5, 0);
  for (const bin of [whole, narrow]) assert.ok(shared(bin, plate) < 0.01);
  // A foot for a whole cell does not go into halves.
  const large = at(part(s, "bin", { width: 0.5, depth: 2 }), -10.5, 0);
  assert.ok(shared(large, plate) > 10);
  const ways: Partial<Design>[] = [
    { wallStands: "rim" },
    { wallStands: "rim", floorStyle: "flat" },
    { wallStands: "feet", wallsAt: "lines", floorStyle: "tiles" },
    { wallStands: "joints" },
  ];
  for (const way of ways) {
    const name = JSON.stringify(way);
    const over = { width: 1.5, depth: 1.5, wallFeet: "2", wallStart: "all" } as const;
    const all = s.union(
      make(s, { kind: "walls", ...over, rimAround: false, ...way }).flatMap((p) =>
        p.home ? [p.home] : [],
      ),
    );
    const here = at(all, -52.5, -10.5);
    assert.ok(!here.isEmpty(), name);
    // On the rim they press a little, as they do on a plate of their own.
    assert.ok(shared(here, plate) < 1.5, `${name} and the plate: ${shared(here, plate)}`);
    for (const bin of [whole, narrow])
      assert.ok(shared(here, bin) < 0.01, `${name} and a bin: ${shared(here, bin)}`);
  }
});
