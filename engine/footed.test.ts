// Walls on feet of their own: every piece is put where it belongs on a
// baseplate, and nothing may be in the way of anything else.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, outsideSize } from "./build.ts";
import type { Design } from "./design.ts";
import {
  capSolid,
  floorLevel,
  floorSolid,
  footedPieces,
  footedPlan,
  standingWall,
  type Placed,
} from "./footed.ts";
import type { Manifold } from "./shapes.ts";
import { design, freshShapes, part, wasm } from "./testing.ts";
import { ARMS, movedLayout, movedWalls, pieceCount, wallPlan, wallTop } from "./walls.ts";

const footed = (over: Partial<Design> = {}) =>
  design({ kind: "walls", wallStands: "feet", floorStyle: "tiles", ...over });
/** What the ribs of a slot may press into one wall. */
const pressed = (d: Design) => 0.1 * wallTop(d);
const shared = (a: Manifold, b: Manifold) => a.intersect(b).volume();
/** Whether their boxes come within 2 mm of each other. */
const close = (a: Manifold, b: Manifold) => {
  const [p, q] = [a.boundingBox(), b.boundingBox()];
  return ([0, 1] as const).every((k) => p.min[k] < q.max[k] + 2 && q.min[k] < p.max[k] + 2);
};
const put = (m: Manifold, p: Pick<Placed<unknown>, "x" | "y" | "turn">) =>
  m.rotate([0, 0, p.turn]).translate([p.x, p.y, 0]);

const inner = { width: 5, depth: 4, wallsTurned: ["v2.0", "v2.1", "h1.2", "h2.0"] };
const cases: [string, Partial<Design>, Partial<Design>][] = [
  ["around", { width: 4, depth: 3 }, {}],
  ["everywhere", { width: 3, depth: 3, wallStart: "all" }, {}],
  ["here and there", inner, {}],
  ["thick, with a pattern", { ...inner, panel: 3, wallPattern: "honeycomb" }, {}],
  ["split", { width: 5, depth: 2, wallLongest: 2 }, {}],
  ["on the half grid", { width: 2, depth: 2, wallFeet: "2" }, { plateGrid: "2" }],
  ["in a single cell", { width: 1, depth: 1 }, {}],
];

const modes: [string, Partial<Design>][] = [
  ["middle", { wallsAt: "middle" }],
  ["lines", { wallsAt: "lines" }],
  ["rim", { wallStands: "rim", rimPlay: 0 }],
  ["rim, inside only", { wallStands: "rim", rimPlay: 0, rimAround: false }],
];
for (const [mode, how] of modes) {
  const rim = how.wallStands === "rim";
  for (const [name, over, plate] of cases) {
    if (mode === "middle" && over.width === 1) continue;
    test(`walls without joints fit: ${name}, ${mode}`, async () => {
      const s = await freshShapes();
      const d = footed({ ...over, ...how });
      const plan = footedPlan(d);
      const p = part(s, "baseplate", {
        kind: "baseplate",
        width: d.width,
        depth: d.depth,
        ...plate,
      });
      const walls = plan.walls.map((w) => put(standingWall(s, d, w.shape), w));
      const floors = plan.floors.map((f) => put(floorSolid(s, d, f.shape), f));
      const standing = [...walls, ...floors];
      assert.ok(walls.length > 0);
      standing.forEach((a, i) => {
        assert.equal(a.decompose().length, 1, `piece ${i} is one body`);
        const low = rim && i < walls.length ? 0.8 : 0;
        assert.ok(
          Math.abs(a.boundingBox().min[2] - low) < 1e-6,
          `piece ${i} reaches down into the plate`,
        );
        // A clamp lies on the top of the rim, so it goes no deeper.
        if (low > 0) assert.ok(shared(a.translate([0, 0, -0.2]), p) > 0.05, `${i} rests`);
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
      if (!rim) assert.ok(covered > all * 0.93, `${covered} of ${all} is covered`);
      // Each cap finds a turn in which it takes the walls, holds them and is flush with them.
      for (const c of plan.caps) {
        const turns = [0, 90, 180, 270].map((q) =>
          capSolid(s, d, c.kind).rotate([0, 0, q]).translate([c.x, c.y, 0]),
        );
        const best = turns.find((cap) => walls.every((w) => shared(cap, w) < pressed(d)));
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
        // Not beyond the plate, so it can stand in a drawer.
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
  const shape = {
    cells: [[0, 0]] as [number, number][],
    clamps: [{ sides: [], corners: [] }],
    cols: 1,
    rows: 1,
  };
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

test("walls on the rims stand on the lines, and floors end at them", async () => {
  const d = design({
    kind: "walls",
    width: 4,
    depth: 3,
    heightUnits: 4,
    wallStands: "rim",
    floorStyle: "flat",
    wallsTurned: ["v2.0", "v2.1", "v2.2"],
  });
  const plan = footedPlan(d);
  // The one inside is exactly between the second and the third column.
  assert.ok(plan.walls.some((w) => Math.abs(w.x) < 1e-9 && w.units === 3));
  assert.equal(plan.free.length, 12);
  assert.deepEqual(
    footedPieces(d).floors.map((f) => [f.name, f.count]),
    [["floor-2x3", 2]],
  );
  // The jaws outside make it larger than the plate, unless they are left out.
  assert.deepEqual(outsideSize(d), [170.4, 128.4, 28]);
  assert.deepEqual(outsideSize({ ...d, rimAround: false }), [168, 126, 28]);
  const { parts } = await build(wasm, { ...d, spareWalls: 1 });
  assert.equal(parts.length, pieceCount(d) + 1);
  for (const p of parts) assert.ok(p.volume > 0);
});

test("caps and floors fit low walls too, and a hidden setting changes nothing", async () => {
  const s = await freshShapes();
  for (const over of [
    { wallStands: "rim", heightUnits: 1, floorStyle: "none" },
    { wallStands: "rim", heightUnits: 2 },
    { wallStands: "rim", heightUnits: 1, wallFloor: 10 },
    { wallStands: "feet", heightUnits: 1, wallFloor: 10 },
  ] as const) {
    const d = footed({ width: 3, depth: 3, wallStart: "all", ...over });
    const plan = footedPlan(d);
    const walls = plan.walls.map((w) => put(standingWall(s, d, w.shape), w));
    const floors = plan.floors.map((f) => put(floorSolid(s, d, f.shape), f));
    for (const f of floors) assert.ok(f.boundingBox().max[2] < wallTop(d), JSON.stringify(over));
    assert.ok(plan.caps.length > 0);
    for (const c of plan.caps) {
      const cap = put(capSolid(s, d, c.kind), c);
      for (const other of [...walls, ...floors])
        if (close(cap, other))
          assert.ok(
            shared(cap, other) < (floors.includes(other) ? 1e-3 : pressed(d)),
            JSON.stringify(over),
          );
    }
  }
  const low = footed({ wallStands: "rim", heightUnits: 1, floorStyle: "none" });
  assert.equal(wallTop({ ...low, wallFloor: 10 }), wallTop(low));
});

test("caps close together and floors at the corners of clamped walls keep apart", async () => {
  const s = await freshShapes();
  const all = { width: 2, depth: 2, wallStart: "all", wallFeet: "2" } as const;
  // Two walls that meet between four cells go around the corner of the fourth.
  const corner = { width: 3, depth: 3, wallStands: "rim", wallStart: "none" } as const;
  const turned = [
    ["h1.0", "v1.0"],
    ["h1.1", "v1.0"],
    ["h1.1", "v1.1"],
    ["h1.0", "v1.1"],
  ];
  for (const over of [
    { ...all, wallStands: "feet", wallsAt: "lines", panel: 4, floorStyle: "none" },
    { ...all, wallStands: "rim", panel: 4, floorStyle: "none" },
    ...turned.map((wallsTurned) => ({ ...corner, wallsTurned })),
    ...turned.map((wallsTurned) => ({ ...corner, wallsTurned, panel: 0.8 })),
  ] as const) {
    const d = footed(over);
    const plan = footedPlan(d);
    const caps = plan.caps.map((c) => put(capSolid(s, d, c.kind), c));
    const pieces = [
      ...plan.walls.map((w) => put(standingWall(s, d, w.shape), w)),
      ...plan.floors.map((f) => put(floorSolid(s, d, f.shape), f)),
      ...caps,
    ];
    pieces.forEach((a, i) => {
      for (const b of pieces.slice(i + 1))
        if (close(a, b))
          assert.ok(
            shared(a, b) < (caps.includes(a) !== caps.includes(b) ? pressed(d) : 1e-3),
            JSON.stringify(over),
          );
    });
  }
});

test("the longest wall on the widest grid is as long as the plate", async () => {
  const s = await freshShapes();
  const d = footed({
    width: 20,
    depth: 1,
    pitch: 100,
    wallLongest: 20,
    wallStands: "rim",
    floorStyle: "none",
  });
  const long = footedPlan(d).walls.find((w) => w.units === 20);
  assert.ok(long);
  const { min, max } = standingWall(s, d, long.shape).boundingBox();
  // The points at its ends are cut a little shorter, to leave room for the next wall.
  assert.ok(outsideSize(d)[0] - (max[0] - min[0]) < 0.3, `${max[0] - min[0]}`);
});

test("a click on the outside of a clamp means its wall, however thick that is", async () => {
  const d = footed({
    width: 2,
    depth: 2,
    wallStands: "rim",
    panel: 4,
    wallPlay: 0.5,
    rimPlay: 0.5,
  });
  const { parts } = await build(wasm, d, { assembled: true });
  const outside = -outsideSize(d)[1] / 2;
  const region = parts[0]?.regions.find((r) => r.name === "stretch:f0.0");
  assert.ok(region && region.middle[1] - region.half[1][1] <= outside);
});

test("a flat floor lies on the clamps on every side, so it does not rock", async () => {
  const s = await freshShapes();
  for (const over of [
    { width: 2, depth: 1 },
    { width: 1, depth: 1 },
    { panel: 4 },
    { panel: 0.8 },
  ]) {
    const d = footed({ width: 2, depth: 2, wallStands: "rim", floorStyle: "flat", ...over });
    const plan = footedPlan(d);
    const floors = plan.floors.map((f) => put(floorSolid(s, d, f.shape), f));
    assert.equal(floors.length, 1);
    for (const w of plan.walls) {
      const wall = put(standingWall(s, d, w.shape), w);
      for (const f of floors) {
        // Only its ribs touch the wall. Printed, a floor that pressed half as much still moved.
        const press = shared(f, wall);
        assert.ok(press > 0.12 && press < 0.5, `${press}`);
        // Nor does it slide about.
        const pushed = ([x, y]: [number, number]) => shared(f.translate([x, y, 0]), wall) > 0.2;
        assert.ok(
          (
            [
              [0.1, 0],
              [-0.1, 0],
              [0, 0.1],
              [0, -0.1],
            ] as [number, number][]
          ).some(pushed),
        );
        const ledge = shared(f.translate([0, 0, -0.15]), wall) / 0.1;
        assert.ok(ledge > 20, `${ledge}`);
        // The first layer is pressed wide, and has room for that.
        const first = f.trimByPlane([0, 0, -1], -(f.boundingBox().min[2] + 0.02));
        const wider = [0.2, -0.2].flatMap((n) => [
          first.translate([n, 0, 0]),
          first.translate([0, n, 0]),
        ]);
        for (const one of wider) assert.ok(shared(one, wall) < 1e-3);
      }
    }
  }
});

test("caps and joints hold a wall by their ribs, also a thick one", async () => {
  const s = await freshShapes();
  for (const over of [{}, { panel: 4 }, { wallPlay: 0 }, { wallPlay: 0.15 }]) {
    const d = footed({ width: 3, depth: 3, ...over });
    const plan = footedPlan(d);
    const [cap] = plan.caps;
    assert.ok(cap);
    const solid = put(capSolid(s, d, cap.kind), cap);
    assert.equal(solid.decompose().length, 1);
    const press = plan.walls.map((w) => shared(solid, put(standingWall(s, d, w.shape), w)));
    assert.equal(press.filter((v) => v > 0.05).length, ARMS[cap.kind].length, press.join());
  }
  // With more play than the ribs stand out, nothing presses.
  const loose = footed({ width: 3, depth: 3, wallPlay: 0.3 });
  const plan = footedPlan(loose);
  for (const c of plan.caps)
    for (const w of plan.walls)
      assert.ok(
        shared(put(capSolid(s, loose, c.kind), c), put(standingWall(s, loose, w.shape), w)) < 1e-3,
      );
});

test("less play makes a clamp tighter", async () => {
  const s = await freshShapes();
  const plate = part(s, "baseplate", { kind: "baseplate", width: 2, depth: 2 });
  const press = (rimPlay: number) => {
    const d = design({ kind: "walls", width: 2, depth: 2, wallStands: "rim", rimPlay });
    return footedPlan(d).walls.reduce(
      (sum, w) => sum + shared(put(standingWall(s, d, w.shape), w), plate),
      0,
    );
  };
  assert.ok(press(0) < 1e-3);
  assert.ok(press(-0.1) > 1);
});

test("walls and floors that were clicked stay where they are on another grid", () => {
  const places = (d: Design) =>
    wallPlan(d).walls.map((w) => [w.upright, ...[w.at, w.from, w.to].map(Math.round)].join(" "));
  const full = design({
    kind: "walls",
    width: 6,
    depth: 4,
    wallStands: "rim",
    wallStart: "none",
    wallsTurned: ["v2.0", "v2.1", "h1.3", "f0.2"],
    floorsOut: ["1.2"],
  });
  const halved = design({ ...full, wallFeet: "2" });
  const half = design({ ...halved, ...movedLayout(full, halved) });
  assert.deepEqual(places(half), places(full));
  assert.deepEqual([...half.floorsOut].sort(), ["2.4", "2.5", "3.4", "3.5"]);
  const back = movedLayout(half, full);
  assert.deepEqual([...back.wallsTurned].sort(), [...full.wallsTurned].sort());
  assert.deepEqual(back.floorsOut, full.floorsOut);

  // On cells a wall still reaches the outer ones.
  const cells = design({ ...full, wallStands: "joints", wallsTurned: ["v2.0", "v2.1", "v2.2"] });
  const small = design({ ...cells, wallFeet: "2" });
  const all = movedLayout(cells, small);
  const wall = wallPlan(design({ ...small, ...all })).walls;
  assert.equal(
    wall.reduce((sum, w) => sum + w.count, 0),
    7,
  );
  assert.deepEqual([...movedLayout(design({ ...small, ...all }), cells).wallsTurned].sort(), [
    "v2.0",
    "v2.1",
    "v2.2",
  ]);
});

test("walls that were clicked stay where they are when all go to the lines", () => {
  const cells = design({
    kind: "walls",
    width: 4,
    depth: 3,
    wallStands: "feet",
    wallsTurned: ["v1.1", "h1.0"],
  });
  const lines = design({
    ...cells,
    wallsAt: "lines",
    wallsTurned: movedWalls(cells, design({ ...cells, wallsAt: "lines" })),
  });
  // The one at the back still reaches the back wall.
  assert.deepEqual([...lines.wallsTurned].sort(), ["h1.0", "v1.1", "v1.2"]);
  assert.deepEqual([...movedWalls(lines, cells)].sort(), ["h1.0", "v1.1"]);
});
