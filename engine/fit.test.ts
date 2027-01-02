// The parts fit into each other, and into everybody else's Gridfinity.
import assert from "node:assert/strict";
import { test } from "node:test";
import { holePlaces } from "./base.ts";
import { binSize, buildBin, insideOfBin } from "./bin.ts";
import { build } from "./build.ts";
import { cabinetSize } from "./cabinet.ts";
import { toMark, type Design } from "./design.ts";
import { centred, type Manifold } from "./shapes.ts";
import { FOOT_HEIGHT, LIP_HEIGHT, SOCKET_HEIGHT } from "./spec.ts";
import { design, freshShapes, make, part, wasm } from "./testing.ts";

/** What two solids share, in mm³. Touching faces share nothing. */
const shared = (a: Manifold, b: Manifold) => a.intersect(b).volume();
const near = (a: number, b: number, by = 0.01) =>
  assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
const sizeOf = (m: Manifold) => {
  const { min, max } = m.boundingBox();
  return max.map((v, i) => v - (min[i] ?? 0));
};

test("a bin has the size the standard gives it", async () => {
  const [w = 0, d = 0, h = 0] = sizeOf(
    part(await freshShapes(), "bin", { width: 3, depth: 2, heightUnits: 6 }),
  );
  near(w, 125.5);
  near(d, 83.5);
  near(h, 42 + LIP_HEIGHT);
});

test("each way to give the height gives that height", async () => {
  const height = 50;
  const total = part(await freshShapes(), "bin", { heightMode: "total", height });
  near(sizeOf(total)[2] ?? 0, height);
  const plain = part(await freshShapes(), "bin", { heightMode: "body", height, lip: "none" });
  near(sizeOf(plain)[2] ?? 0, height);
  const inside = binSize(design({ heightMode: "inside", height }));
  near(inside.body - inside.floor, height);
  const snapped = binSize(design({ heightMode: "body", height, heightSnap: true }));
  near(snapped.body, 56);
});

for (const [name, bin, plate] of [
  ["a bin", {}, {}],
  ["a bin with half feet on a full grid", { feet: "2" }, {}],
  ["a bin with half feet on a half grid", { feet: "2" }, { plateGrid: "2" }],
  ["a lite bin", { base: "lite" }, {}],
  ["a one and a half unit bin", { width: 1.5 }, { width: 1.5 }],
] satisfies [string, Partial<Design>, Partial<Design>][]) {
  test(`${name} sits in a baseplate`, async () => {
    const s = await freshShapes();
    const b = part(s, "bin", bin);
    const p = part(s, "baseplate", { kind: "baseplate", ...plate });
    // The plate stands on the table; the foot goes to its bottom.
    near(shared(b, p), 0);
    // It holds: 1 mm to the side is already too far.
    assert.ok(shared(b.translate([1, 0, 0]), p) > 1);
  });
}

test("a bin sits half a unit off the grid on half feet only", async () => {
  const s = await freshShapes();
  const p = part(s, "baseplate", { kind: "baseplate", width: 3 });
  const moved = (feet: Design["feet"]) => part(s, "bin", { feet, width: 1 }).translate([21, 0, 0]);
  near(shared(moved("2"), p), 0);
  assert.ok(shared(moved("1"), p) > 100);
});

for (const lip of ["standard", "slim"] as const) {
  test(`bins stack on a ${lip} lip`, async () => {
    const s = await freshShapes();
    const lower = part(s, "bin", { lip });
    const upper = part(s, "bin").translate([0, 0, 42]);
    near(shared(lower, upper), 0);
    assert.ok(shared(lower, upper.translate([1, 0, 0])) > 1);
  });
}

test("a label and raised text stay clear of the bin above", async () => {
  const s = await freshShapes();
  const lower = part(s, "bin", {
    label: "full",
    labelText: "M3",
    labelStyle: "raised",
    scoop: true,
  });
  near(shared(lower, part(s, "bin").translate([0, 0, 42])), 0);
});

test("a flat lid sits in the lip", async () => {
  const s = await freshShapes();
  // It is made upside down.
  const lid = part(s, "lid", { lid: "flat" }).rotate([180, 0, 0]);
  near(shared(part(s, "bin"), lid.translate([0, 0, 42])), 0);
});

test("a stackable lid carries a bin", async () => {
  const s = await freshShapes();
  const lid = part(s, "lid", { lid: "stackable", lidThickness: 2 });
  near(shared(part(s, "bin"), lid.translate([0, 0, 42])), 0);
  near(shared(part(s, "bin").translate([0, 0, FOOT_HEIGHT + 2]), lid), 0);
});

test("a sliding lid slides out to the front, and only there", async () => {
  const s = await freshShapes();
  const over = { lid: "sliding", columns: 2, label: "full", scoop: true } as const;
  const bin = part(s, "bin", over);
  const lid = part(s, "lid", over);
  for (const out of [0, 20, 60]) near(shared(bin, lid.translate([0, -out, 0])), 0);
  assert.ok(shared(bin, lid.translate([0, 0, 2])) > 1, "the lid lifts out");
  assert.ok(shared(bin, lid.translate([0, 3, 0])) > 1, "the lid goes through the back");
  // And a bin still stacks on top.
  near(shared(lid, part(s, "bin").translate([0, 0, 42])), 0);
});

test("a loose divider goes down into its slot", async () => {
  const s = await freshShapes();
  const over = { insertSlots: 1 } as const;
  const bin = part(s, "bin", over);
  const m = binSize(design(over));
  const [, high = 0, thick = 0] = sizeOf(part(s, "divider-1", over));
  const upright = part(s, "divider-1", over)
    .rotate([90, 0, 0])
    .translate([0, thick / 2, high / 2 + m.floor + 0.1]);
  for (const up of [0, 10, 45]) near(shared(bin, upright.translate([0, 0, up])), 0);
  assert.ok(shared(bin, upright.translate([0, 1, 0])) > 1, "the slot does not hold it");
});

test("a drawer goes into its cabinet and takes a bin", async () => {
  const s = await freshShapes();
  const over = { kind: "cabinet", drawers: 2, drawerUnits: 3 } as const;
  const d = design(over);
  const size = cabinetSize(d);
  const cabinet = part(s, "cabinet", over).rotate([90, 0, 0]);
  const y = -size.depth / 2 + size.drawer.depth / 2;
  const drawer = part(s, "drawer-2", over).translate([0, y, d.cabinetWall + d.drawerClearance]);
  for (const out of [0, 30, 90]) near(shared(cabinet, drawer.translate([0, -out, 0])), 0);
  const bin = part(s, "bin", { heightUnits: 3 }).translate([
    0,
    y,
    d.cabinetWall + d.drawerClearance + 1.2,
  ]);
  near(shared(drawer, bin), 0);
  near(shared(cabinet, bin), 0);
});

test("pieces of a split baseplate fit the bed and their keys fit the seams", async () => {
  const s = await freshShapes();
  const over = { kind: "baseplate", width: 8, depth: 7, bedWidth: 180, bedDepth: 200 } as const;
  const parts = make(s, over);
  const pieces = parts.filter((p) => p.name.startsWith("baseplate"));
  assert.equal(pieces.length, 4);
  for (const { solid } of pieces) {
    const [w = 0, d = 0] = sizeOf(solid);
    assert.ok(w <= 180.01 && d <= 200.01, `${w} x ${d}`);
  }
  const plate = s.union(pieces.map((p) => p.solid));
  near(sizeOf(plate)[0] ?? 0, 8 * 42);
  const keys = parts.filter((p) => p.name.startsWith("key"));
  // Six bars cross the upright seam, seven the other, and where the seams cross one key lies.
  assert.equal(keys.length, 6 + 7 - 1);
  for (const [i, { home }] of keys.entries())
    for (const other of keys.slice(i + 1))
      assert.ok(home && other.home && shared(home, other.home) < 1e-6, other.name);
  const key = keys[0]?.solid;
  assert.ok(key);
  // Somewhere on the upright seam (x = 0) there is a pocket of its shape.
  const bars = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((n) => n * 42);
  for (const y of bars) near(shared(plate, key.translate([0, y, 0])), 0);
  assert.ok(shared(plate, key.translate([0, 10, 0])) > 1);
});

test("every two pieces beside each other have a key of their own", async () => {
  const s = await freshShapes();
  const bed = { bedWidth: 60, bedDepth: 60 } as const;
  for (const [over, long, short] of [
    // Upright the crossing holds both pairs; across it each pair gets a short one.
    [{ width: 2, depth: 2 }, 1, 2],
    [{ width: 3, depth: 3 }, 4, 6],
    // A cell left out parts the first piece in two, and each part has one.
    [{ width: 2, depth: 4, splitAt: ["x1", "y3"], plateCells: ["0.1"] }, 1, 3],
    // Beside the key at the crossing half a cell of a small grid has no room for another.
    [{ width: 1.5, depth: 1.5, pitch: 30, splitAt: ["x1", "y1"] }, 1, 1],
  ] as const) {
    const parts = make(s, { kind: "baseplate", ...bed, ...over });
    const named = (name: string) => parts.filter((p) => p.name.startsWith(name));
    assert.deepEqual([named("key").length, named("short-key").length], [long, short]);
    for (const key of [...named("key"), ...named("short-key")])
      for (const piece of named("baseplate"))
        assert.ok(key.home && shared(piece.solid, key.home) < 1e-3, key.name);
    const keys = parts.flatMap((p) => (p.name.includes("key") && p.home ? [p.home] : []));
    for (const [i, one] of keys.entries())
      for (const other of keys.slice(i + 1)) assert.ok(shared(one, other) < 1e-6);
  }
});

test("pieces with tabs click together, hold and need no other part", async () => {
  const s = await freshShapes();
  const over = { kind: "baseplate", joining: "click", bedWidth: 180, bedDepth: 200 } as const;
  for (const plateStyle of ["frame", "skeleton"] as const) {
    const parts = make(s, { ...over, width: 8, depth: 7, plateStyle });
    // Four pieces, and each of them hangs together with its tabs.
    assert.deepEqual(
      parts.map((p) => p.name),
      ["baseplate-1-1", "baseplate-1-2", "baseplate-2-1", "baseplate-2-2"],
    );
    for (const { solid } of parts) {
      const [w = 0, d = 0] = sizeOf(solid);
      assert.ok(w <= 180.01 && d <= 200.01, `${w} x ${d}`);
      assert.equal(solid.decompose().length, 1);
      near(solid.boundingBox().min[2], 0);
    }
    const [a, b, c, d] = parts.map((p) => p.solid);
    assert.ok(a && b && c && d);
    near(sizeOf(a)[0] ?? 0, 4 * 42 + 5);
    // They leave a gap between them, a wider one in the first layer.
    near(sizeOf(b)[0] ?? 0, 4 * 42 - 0.1);
    const wide = (z: number) => {
      const { min, max } = b.slice(z).bounds();
      return max[0] - min[0];
    };
    near(wide(1), 4 * 42 - 0.1);
    near(wide(0.1), 4 * 42 - 0.4);
    for (const [one, other] of [
      [a, b],
      [a, c],
      [b, d],
      [c, d],
      [b, c],
      [a, d],
    ] as const)
      near(shared(one, other), 0);
    // Sideways they hold: with half a millimetre the tabs meet the pockets.
    for (const way of [
      [0.5, 0, 0],
      [0, 0.5, 0],
      [0, -0.5, 0],
    ] as const)
      assert.ok(shared(a, b.translate(way)) > 0.5, way.join());
    // From above the bump has to give way, by a little, and then nothing is in the way.
    const lifted = (z: number) => shared(a, b.translate([0, 0, z]));
    assert.ok(lifted(0.5) > 0.02 && lifted(0.5) < 5, `${lifted(0.5)}`);
    near(lifted(2.3), 0);
  }
  // With more room than the bump has, they only lie in each other.
  const loose = make(s, { ...over, width: 8, depth: 2, jointClearance: 0.3 }).map((p) => p.solid);
  assert.ok(loose[0] && loose[1]);
  near(shared(loose[0], loose[1].translate([0, 0, 0.5])), 0);
  // One row of cells has short tabs.
  const row = make(s, { ...over, width: 8, depth: 1 }).map((p) => p.solid);
  assert.ok(row[0] && row[1]);
  near(shared(row[0], row[1]), 0);
  assert.ok(shared(row[0], row[1].translate([0.6, 0, 0])) > 0.05);
});

test("tabs near both ends keep a seam from twisting, wherever there is plate for them", async () => {
  const s = await freshShapes();
  const base = { kind: "baseplate", joining: "click", splitAt: ["x1"] } as const;
  for (const [over, ends] of [
    [{ width: 2, depth: 1 }, true],
    [{ width: 2, depth: 2 }, true],
    [{ width: 2, depth: 4 }, true],
    [{ width: 2, depth: 2, plateGrid: "2" }, true],
    [{ width: 2, depth: 2, coveFront: true, coveBack: true, coveRadius: 6 }, true],
    // Here the joint of the drawer takes the lower edge away as far as the first bar.
    [{ width: 2, depth: 2, coveFront: true, coveBack: true, coveRadius: 40 }, false],
    [{ width: 3, depth: 3, plateCells: ["0.0"] }, true],
  ] satisfies [Partial<Design>, boolean][]) {
    const name = JSON.stringify(over);
    const parts = make(s, { ...base, ...over }).map((p) => p.solid);
    const [a, b] = parts;
    assert.ok(a && b);
    for (const p of parts) assert.equal(p.decompose().length, 1, name);
    parts.forEach((p, i) => {
      for (const q of parts.slice(i + 1)) near(shared(p, q), 0);
    });
    const { min, max } = a.boundingBox();
    // Within half a cell of both ends the pieces hold each other.
    for (const [y0, y1] of [
      [min[1], min[1] + 20],
      [max[1] - 20, max[1]],
    ] as const) {
      const end = s.box({ x0: -500, x1: 500, y0, y1 }, -1, 20);
      const held: boolean = shared(a.intersect(end), b.translate([0.6, 0, 0])) > 0.05;
      assert.equal(held, ends, `${name} at ${y0}`);
    }
  }
});

test("only one tab per bar or lone cell has to snap, the ones at the ends go in freely", async () => {
  const s = await freshShapes();
  for (const depth of [1, 2, 4]) {
    const over = { kind: "baseplate", joining: "click", splitAt: ["x1"], width: 2, depth } as const;
    const [a, b] = make(s, over).map((p) => p.solid);
    assert.ok(a && b);
    const { min, max } = a.boundingBox();
    const near9 = (y0: number, y1: number) =>
      a.intersect(s.box({ x0: -500, x1: 500, y0, y1 }, -1, 20));
    for (const end of [near9(min[1], min[1] + 14), near9(max[1] - 14, max[1])]) {
      // All the way down there is room on every side, a bit out of place as well.
      for (let z = 0; z <= 2.4; z += 0.2)
        for (const y of [-0.15, 0, 0.15]) near(shared(end, b.translate([0, y, z])), 0);
      // But the seam cannot open there by more than a third of a millimetre.
      assert.ok(shared(end, b.translate([0.35, 0, 0])) > 0.01);
    }
    assert.ok(shared(a, b.translate([0, 0, 0.5])) > 0.01);
  }
});

test("tabs click below a clearance of 0.2, as the setting says", async () => {
  const s = await freshShapes();
  const over = {
    kind: "baseplate",
    joining: "click",
    splitAt: ["x1"],
    width: 2,
    depth: 2,
  } as const;
  for (const [jointClearance, clicks] of [
    [0.1, true],
    [0.15, true],
    [0.2, false],
  ] as const) {
    const [a, b] = make(s, { ...over, jointClearance }).map((p) => p.solid);
    assert.ok(a && b);
    near(shared(a, b), 0);
    assert.equal(shared(a, b.translate([0, 0, 0.3])) > 1e-4, clicks, `${jointClearance}`);
  }
});

test("a baseplate fills its drawer to the millimetre", async () => {
  const s = await freshShapes();
  for (const borderX of ["start", "center", "end"] as const) {
    const plate = part(s, "baseplate", {
      kind: "baseplate",
      fitDrawer: true,
      drawerWidth: 200,
      drawerDepth: 100,
      borderX,
      split: false,
    });
    const [w = 0, d = 0, h = 0] = sizeOf(plate);
    near(w, 200);
    near(d, 100);
    near(h, SOCKET_HEIGHT);
  }
});

test("a magnet fits its hole in the bin and in the plate, face to face", async () => {
  const s = await freshShapes();
  const magnet = s.cylinder(13, 13, 0, 2, 3);
  const one = { width: 1, depth: 1 };
  near(shared(part(s, "bin", { ...one, magnets: "glue" }), magnet), 0);
  assert.ok(shared(part(s, "bin", one), magnet) > 50);
  const over = { kind: "baseplate", ...one, plateStyle: "solid", plateMagnets: true } as const;
  const plate = part(s, "baseplate", over);
  const floor = (sizeOf(plate)[2] ?? 0) - SOCKET_HEIGHT;
  near(shared(plate, magnet.translate([0, 0, floor - 2])), 0);
});

test("a model leaves its shape in a solid bin", async () => {
  const s = await freshShapes();
  const block = s.box(centred(20, 10), 0, 10);
  const over = { interior: "solid", cutterScale: 100, cutterSink: 5 } as const;
  const bare = part(s, "bin", over).volume();
  const cut = make(s, over, { cutter: block })[0]?.solid.volume() ?? 0;
  near(bare - cut, 20 * 10 * 5, 0.5);
});

test("lowering dividers changes nothing in a bin without any", async () => {
  const s = await freshShapes();
  const over = { scoop: true, label: "full" } as const;
  near(
    part(s, "bin", { ...over, dividerDrop: 25 }).volume(),
    part(s, "bin", { ...over, dividerDrop: 0 }).volume(),
  );
});

test("a wall pattern goes through the thicker wall above a scoop", async () => {
  const s = await freshShapes();
  const over = { scoop: true, heightUnits: 9 } as const;
  const pattern = {
    wallPattern: "honeycomb",
    patternFront: true,
    patternBack: false,
    patternLeft: false,
    patternRight: false,
  } as const;
  const cut = part(s, "bin", over).subtract(part(s, "bin", { ...over, ...pattern }));
  const { min, max } = cut.boundingBox();
  assert.ok(max[1] - min[1] > 2.5, `${max[1] - min[1]}`);
});

test("a floor pattern stays clear of wide screw holes", async () => {
  const s = await freshShapes();
  // The screw is wider than what is set for the magnet, and not deep enough to reach the test's ring.
  const over = { screws: true, magnetDiameter: 2, screwDiameter: 6, screwDepth: 2 } as const;
  const [x, y] = holePlaces(design(over))[0] ?? [0, 0];
  const around = s.cylinder(x, y, 5, 5.2, 3.9);
  const solid = part(s, "bin", { ...over, floorPattern: "honeycomb", patternCell: 3 });
  near(shared(solid, around), around.volume());
});

test("what a bin holds is the room between its walls, without what stands in it", async () => {
  const inside = async (over: Partial<Design>) => (await build(wasm, design(over))).inside;
  // A sliding lid may leave no height above the floor.
  for (const base of ["standard", "lite"] as const)
    assert.equal(await inside({ heightUnits: 1, lid: "sliding", base }), undefined);
  const plain = await inside({ floorEdge: 0, lip: "none" });
  assert.ok(plain);
  const [wide, deep, high] = plain.size;
  const d = design();
  assert.ok(Math.abs(wide - (binSize(d).outer.x1 - binSize(d).outer.x0 - 2 * d.wall)) < 1e-6);
  // Only its round corners are missing.
  const box = wide * deep * high;
  assert.ok(plain.volume < box && plain.volume > box * 0.995, `${plain.volume} of ${box}`);
  for (const less of [{ columns: 3 }, { scoop: true }, { label: "full" as const }]) {
    const one = await inside({ floorEdge: 0, lip: "none", ...less });
    assert.ok(one && one.volume < plain.volume - 100, JSON.stringify(less));
  }
  const open = await inside({ floorEdge: 0, lip: "none", wallPattern: "honeycomb" });
  assert.ok(open && Math.abs(open.volume - plain.volume) < 1);
  const lite = await inside({ base: "lite" });
  assert.ok(lite && lite.volume > lite.size[0] * lite.size[1] * lite.size[2] * 0.9);
  for (const none of [{ interior: "solid" as const }, { base: "riser" as const }])
    assert.equal(await inside(none), undefined);
});

test("the room told is what the finished bin leaves free", async () => {
  const s = await freshShapes();
  for (const over of [
    { columns: 2, scoop: true, label: "full" },
    { lid: "magnetic" },
    { lid: "hinged" },
    { lid: "sliding" },
    { insertSlots: 2 },
    { marks: [toMark({ kind: "text", text: "A", on: "floor", style: "raised" })] },
    { marks: [toMark({ kind: "text", text: "A", on: "floor", style: "part", deep: 20 })] },
  ] as Partial<Design>[]) {
    const d = design(over);
    const { parts, room } = buildBin(s, d);
    assert.ok(room);
    // Also what is on it in another filament.
    const fixed = parts.filter((p) => p.name === "bin" || p.inPlace);
    assert.equal(fixed.length, d.marks.some((m) => m.style === "part") ? 2 : 1);
    for (const { solid } of fixed) near(shared(room, solid), 0, 1);
    assert.ok((insideOfBin(d, room)?.volume ?? 0) > 1e5);
  }
});

test("dividers that do not reach above the floor divide nothing", async () => {
  const s = await freshShapes();
  const inside = (dividerDrop: number) => {
    const d = design({ columns: 2, dividerDrop });
    return insideOfBin(d, buildBin(s, d).room)?.compartments;
  };
  assert.deepEqual([0, 10, 200].map(inside), [2, 2, 1]);
});
