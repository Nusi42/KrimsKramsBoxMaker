// The parts of the engine that need no geometry kernel.
import assert from "node:assert/strict";
import { test } from "node:test";
import { holePlaces, subdivide, unitsAlong } from "./base.ts";
import { chunks } from "./baseplate.ts";
import { blocks, compartmentBlocks, makeGrid, runs } from "./compartments.ts";
import { changes, defaults, openHash, toDesign, toHash } from "./design.ts";
import { sharpEdges } from "./edges.ts";
import { applies, FIELD_KEYS, FIELDS, fieldOf } from "./fields.ts";
import { openings, shrink } from "./patterns.ts";
import { centred, clipRings, signedArea } from "./shapes.ts";
import { design } from "./testing.ts";
import { labelWords, strokes } from "./text.ts";
import { formatLength, parseLength } from "./units.ts";

test("lengths are read the way people type them", () => {
  const cases: [string, "mm" | "in", number | undefined][] = [
    ["12.5", "mm", 12.5],
    ["12,5 mm", "in", 12.5],
    ["1", "in", 25.4],
    ["1 1/2 in", "mm", 38.1],
    ['3/4"', "mm", 19.05],
    ["1-1/2", "in", 38.1],
    ["4 cm", "in", 40],
    [".5", "in", 12.7],
    ["-3", "mm", -3],
    ["", "mm", undefined],
    ["1 5", "mm", undefined],
    ["1/0", "mm", undefined],
    ["ten", "mm", undefined],
  ];
  for (const [text, unit, mm] of cases) {
    const got = parseLength(text, unit);
    if (mm === undefined) assert.equal(got, undefined, text);
    else assert.ok(Math.abs((got ?? NaN) - mm) < 1e-9, `${text}: ${got}`);
  }
  assert.equal(formatLength(38.1, "in"), "1.5");
  assert.equal(formatLength(12.5, "mm"), "12.5");
});

test("a link brings back the design", () => {
  const d = design({
    kind: "bin",
    width: 3.5,
    wallPattern: "honeycomb",
    scoop: true,
    patternFront: false,
    columnsAt: [20, 45.5],
    openWalls: ["v1.0", "h1.2"],
    columns: 3,
    label: "full",
    labelText: "M3; ½ & Ä=1",
  });
  assert.deepEqual(openHash(`#${toHash(d)}`)?.design, d);
  assert.equal(toHash(defaults), "kind=bin");
  assert.equal(openHash("#"), undefined);
});

test("nothing from outside gets past its limits", () => {
  const d = toDesign({
    kind: "castle",
    width: 1e9,
    depth: "x",
    columns: 2.4,
    lip: "gold",
    scoop: "yes",
    openWalls: ["v1.0", "<b>", 3],
    columnsAt: [40, -1, Infinity, 20],
    extra: 1,
    labelText: 5,
  });
  assert.equal(d.kind, "bin");
  assert.equal(d.width, FIELDS.width.max);
  assert.equal(d.depth, defaults.depth);
  assert.equal(d.columns, 2);
  assert.equal(d.lip, "standard");
  assert.equal(d.scoop, false);
  assert.deepEqual(d.openWalls, ["v1.0"]);
  assert.deepEqual(d.columnsAt, [20, 40]);
  assert.equal(d.labelText, "");
  assert.ok(!("extra" in d));
  assert.deepEqual(toDesign(null), defaults);
  assert.deepEqual(changes(defaults), { kind: "bin" });
});

test("every default is a value its setting allows", () => {
  assert.deepEqual(toDesign(defaults), defaults);
  for (const key of FIELD_KEYS) {
    const f = fieldOf(key);
    if (f.type === "number") assert.ok(f.default >= f.min && f.default <= f.max, key);
    assert.ok(f.kinds.length > 0, key);
  }
  assert.ok(!applies("scoopRadius", defaults));
  assert.ok(applies("scoopRadius", design({ scoop: true })));
  assert.ok(!applies("drawers", defaults));
});

test("the largest blocks cover joined cells", () => {
  const inner = centred(90, 60);
  const closed = makeGrid(design({ columns: 3, rows: 2 }), inner);
  assert.equal(blocks(closed).length, 6);
  const all = ["v1.0", "v2.0", "v1.1", "v2.1", "h1.0", "h1.1", "h1.2"];
  const open = makeGrid(design({ columns: 3, rows: 2, openWalls: all }), inner);
  assert.deepEqual(blocks(open), [{ c0: 0, c1: 2, r0: 0, r1: 1 }]);
  const ell = makeGrid(design({ columns: 2, rows: 2, openWalls: ["v1.0", "h1.0"] }), inner);
  assert.equal(blocks(ell).length, 3);
});

test("walls are read like a page, the back row first", () => {
  const g = makeGrid(design({ columns: 2, rows: 2, openWalls: ["v1.0"] }), centred(80, 80));
  assert.deepEqual(runs(g, "back"), [
    { at: 1, from: 0, to: 0 },
    { at: 1, from: 1, to: 1 },
    { at: 0, from: 0, to: 1 },
  ]);
});

test("dividers stand where they are put, and not on each other", () => {
  const g = makeGrid(design({ columnsAt: [30, 30.5, 500] }), centred(80, 80));
  assert.deepEqual(g.x.lines, [-10]);
  const even = makeGrid(design({ columns: 2 }), centred(80, 80));
  assert.equal(even.x.lines.length, 1);
  assert.ok(Math.abs(even.x.lines[0] ?? 1) < 1e-9);
});

test("grid units and their parts line up", () => {
  assert.deepEqual(
    unitsAlong(1.5, 42, false).map((u) => u.size),
    [42, 21],
  );
  assert.deepEqual(
    unitsAlong(1.5, 42, true).map((u) => u.size),
    [21, 42],
  );
  assert.equal(subdivide(unitsAlong(1.5, 42, false), 42, 2).length, 3);
  assert.equal(subdivide(unitsAlong(1.5, 42, false), 42, 4).length, 6);
});

test("magnets sit where the grid has them, whatever the feet", () => {
  const places = holePlaces(design({ width: 1, depth: 1, magnets: "glue" }));
  assert.deepEqual(places, [
    [-13, -13],
    [-13, 13],
    [13, -13],
    [13, 13],
  ]);
  assert.deepEqual(holePlaces(design({ width: 1, depth: 1, magnets: "glue", feet: "2" })), places);
  assert.equal(holePlaces(design({ magnets: "glue" })).length, 4);
  assert.equal(holePlaces(design({ magnets: "glue", holesAtCornersOnly: false })).length, 16);
  assert.equal(holePlaces(design({ magnets: "glue", feet: "4" })).length, 0);
});

test("a plate is cut into as few even pieces as fit", () => {
  const units = unitsAlong(8, 42, false);
  assert.deepEqual(chunks(units, -168, 168, 400), [[0, 8]]);
  assert.deepEqual(chunks(units, -168, 168, 180), [
    [0, 4],
    [4, 8],
  ]);
  // A border counts too.
  assert.equal(chunks(units, -178, 178, 170).length, 3);
  // Tabs take room on the bed too, but for the last piece.
  assert.equal(chunks(units, -168, 168, 170).length, 2);
  assert.equal(chunks(units, -168, 168, 170, 5).length, 3);
  assert.deepEqual(chunks(units, -168, 168, 336, 5), [[0, 8]]);
});

test("openings keep their bar and stay inside the border", () => {
  const area = centred(80, 40);
  for (const { value } of FIELDS.wallPattern.options) {
    if (value === "none") continue;
    for (const crop of [false, true]) {
      const found = openings(value, area, { cell: 8, rib: 1.6, crop });
      assert.ok(found.length >= 5, `${value}: ${found.length}`);
      for (const p of found) {
        assert.ok(
          p.every(([x, y]) => Math.abs(x) <= 40.001 && Math.abs(y) <= 20.001),
          value,
        );
        assert.ok(signedArea(p) > 0, value);
      }
    }
  }
  assert.deepEqual(openings("honeycomb", centred(5, 5), { cell: 8, rib: 1.6, crop: false }), []);
  const avoid = [centred(20, 100)];
  const kept = openings("squares", area, { cell: 8, rib: 1.6, crop: false, avoid });
  assert.ok(kept.length > 0 && kept.every((p) => p.every(([x]) => Math.abs(x) >= 10)));
});

test("compartments are counted like the words of a page, an L-shape as one", () => {
  const d = { ...defaults, columns: 3, rows: 2, openWalls: ["v1.0", "h1.0"] };
  const g = makeGrid(d, centred(120, 60));
  assert.deepEqual(
    compartmentBlocks(g).map(({ c0, c1, r0, r1 }) => [c0, c1, r0, r1]),
    [
      [0, 0, 0, 1],
      [1, 1, 1, 1],
      [2, 2, 1, 1],
      [2, 2, 0, 0],
    ],
  );
});

test("a shape shrinks evenly, down to nothing", () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ] as [number, number][];
  assert.equal(signedArea(shrink(square, 1)) / 2, 64);
  assert.equal(shrink(square, 6).length, 0);
});

test("a profile is cut at any height", () => {
  const rings = [
    { z: 0, inset: 2 },
    { z: 2, inset: 0 },
  ];
  assert.deepEqual(clipRings(rings, 1, 3), [
    { z: 1, inset: 1 },
    { z: 2, inset: 0 },
    { z: 3, inset: 0 },
  ]);
});

test("the font draws every letter a label needs", () => {
  const unknown = JSON.stringify(strokes("\u4e00"));
  const letters =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:;-_+=/()#%&'\"!?*<>°Ø×½¼ÄÖÜäöüß";
  for (const c of letters) {
    const lines = strokes(c);
    assert.notEqual(JSON.stringify(lines), unknown, c);
    for (const [x, y] of lines.flat())
      assert.ok(x >= 0 && x <= 4 && y >= -2 && y <= 6, `${c}: ${x}, ${y}`);
  }
  assert.deepEqual(strokes(" "), []);
});

test("label texts are separated by semicolons, and \\; is one", () => {
  const cases: [string, string[]][] = [
    ["M3; M4 ;", ["M3", "M4", ""]],
    ["a\\;b;c", ["a;b", "c"]],
    ["a\\\\;b", ["a\\", "b"]],
    ["1\\2\\", ["1\\2\\"]],
    ["Ä½", ["Ä½"]],
    ["", [""]],
  ];
  for (const [text, words] of cases) assert.deepEqual(labelWords(text), words, text);
});

test("only sharp edges are drawn", () => {
  // A square of two triangles, folded up along a third.
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1]);
  const triangles = new Uint32Array([0, 1, 2, 0, 2, 3, 0, 4, 1]);
  // Three sides of the square, the fold and two edges of the flap; not the diagonal.
  assert.equal(sharpEdges({ positions, triangles }).length / 6, 6);
});
