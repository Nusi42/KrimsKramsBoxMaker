// Texts and pictures: where they go, what they cut, and pictures as outlines.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBin } from "./bin.ts";
import { build } from "./build.ts";
import { bestOf, paletteOf, parseColour } from "../kit/print/colour.ts";
import { changes, defaults, openHash, toDesign, toHash, toMark, type Design } from "./design.ts";
import { newMark, type Mark } from "./marks.ts";
import { contours, simplified, trace, type Pixels } from "./picture.ts";
import { signedArea, type Manifold } from "./shapes.ts";
import { design, freshShapes, make, wasm } from "./testing.ts";
import { FONTS, textArt } from "./text.ts";

const PICTURE = "data:image/png;base64,AAAA";

/** A picture from a drawing: `#` is black, `+` grey, a point white, a space see-through. */
function pixels(rows: string[], zoom = 1): Pixels {
  const [height, width] = [rows.length * zoom, (rows[0] ?? "").length * zoom];
  const data = Array.from({ length: width * height }, (_, i) => {
    const c = rows[Math.floor(Math.floor(i / width) / zoom)]?.[Math.floor((i % width) / zoom)];
    const v = c === "#" ? 0 : c === "+" ? 128 : 255;
    return [v, v, v, c === " " ? 0 : 255];
  }).flat();
  return { width, height, data };
}
const picture = (over: Partial<Mark> = {}) =>
  toMark({ kind: "picture", picture: PICTURE, blur: 0, speck: 0, ...over });
const RING = ["......", ".####.", ".#..#.", ".#..#.", ".####.", "......"];

const areaOf = (p: Pixels, m: Mark) =>
  (trace(p, m)?.layers ?? []).map((l) =>
    l.polygons.reduce((sum, loop) => sum + signedArea(loop) / 2, 0),
  );
const near = (a: number | undefined, b: number, by = 0.01) => {
  assert.ok(a !== undefined && Math.abs(a - b) < by, `${a} is not ${b}`);
};

/** What the marks take away from the bin and add to it. */
async function changed(over: Partial<Design>, art?: Pixels) {
  const s = await freshShapes();
  const pictures = new Map(art ? [[PICTURE, art]] : []);
  const [plain] = make(s, { ...over, marks: [] });
  const [bin, own] = make(s, over, { pictures });
  assert.ok(plain && bin);
  const size = (m: Manifold) => ({ volume: m.volume(), ...m.boundingBox() });
  return {
    cut: size(plain.solid.subtract(bin.solid)),
    added: size(bin.solid.subtract(plain.solid)),
    own: own && size(own.solid),
  };
}

test("text is cut into the floor, lengthwise in a long, narrow compartment", async () => {
  const marks = [toMark({ text: "Forks" })];
  const { cut } = await changed({ width: 3, depth: 1, marks });
  near(cut.max[2], 7);
  near(cut.min[2], 6.6);
  assert.ok(cut.max[1] - cut.min[1] <= 15.01 && cut.max[0] - cut.min[0] > 20, "across");
  const { cut: long } = await changed({ width: 1, depth: 4, marks });
  assert.ok(long.max[0] - long.min[0] <= 15.01 && long.max[1] - long.min[1] > 20, "along");
});

test("a mark is moved and turned, and stops at the edge", async () => {
  const at = async (over: Partial<Mark>) =>
    (await changed({ width: 3, depth: 3, marks: [toMark({ text: "H", size: 10, ...over })] })).cut;
  const middle = (b: { min: readonly number[]; max: readonly number[] }, k: number) =>
    ((b.min[k] ?? 0) + (b.max[k] ?? 0)) / 2;
  const moved = await at({ x: 20, y: -10 });
  near(middle(moved, 0), 20);
  near(middle(moved, 1), -10);
  const turned = await at({ turn: 90 });
  assert.ok(turned.max[0] - turned.min[0] > turned.max[1] - turned.min[1]);
  const far = await at({ x: 900 });
  assert.ok(far.max[0] < 62 && far.max[0] > 50);
});

test("text stays clear of the scoop and the removable dividers", async () => {
  const marks = [toMark({ text: "M3" })];
  const { cut } = await changed({ scoop: true, scoopRadius: 20, marks });
  assert.ok(cut.min[1] > -42 + 20);
  assert.ok((await changed({ insertSlots: 1, marks })).cut.max[1] < -1);
});

test("on a wall it reads from outside and goes neither through nor far out", async () => {
  // An L: its foot is on the right for whoever looks at it.
  const L = ["#..", "#..", "###"];
  const sides = { front: [1, 1], back: [1, -1], left: [0, -1], right: [0, 1] } as const;
  for (const [on, [axis, right]] of Object.entries(sides)) {
    const s = await freshShapes();
    const over = { marks: [picture({ on: on as Mark["on"], size: 20, deep: 3 })] };
    const [bin] = make(s, over, { pictures: new Map([[PICTURE, pixels(L, 8)]]) });
    const [plain] = make(s);
    assert.ok(bin && plain);
    const cut = plain.solid.subtract(bin.solid);
    const { min, max } = cut.boundingBox();
    const along = axis === 1 && (on === "front" || on === "back") ? 0 : 1;
    const thick = 1 - along;
    near((max[thick] ?? 0) - (min[thick] ?? 0), 0.55);
    // More of it lies to the left, seen from outside.
    const middle = (min[along] + max[along]) / 2;
    const box = (from: number, to: number) => {
      const b = { x0: -100, x1: 100, y0: -100, y1: 100 };
      return s.box(along === 0 ? { ...b, x0: from, x1: to } : { ...b, y0: from, y1: to }, 0, 99);
    };
    const low = cut.intersect(box(-100, middle)).volume();
    const high = cut.intersect(box(middle, 100)).volume();
    assert.ok(right === 1 ? low > high : high > low, `${on} is mirrored`);
  }
  const { added } = await changed({ marks: [toMark({ on: "front", text: "A", style: "raised" })] });
  near(added.max[1] - added.min[1], 0.2);
});

test("an inlay fills its pocket exactly", async () => {
  const { cut, own } = await changed({ marks: [toMark({ text: "Red", style: "inlay" })] });
  assert.ok(own);
  near(own.volume, cut.volume, 0.1);
  near(own.max[2], 7);
});

test("every font draws every compartment's word", async () => {
  for (const { value } of FONTS) {
    const s = await freshShapes();
    const art = textArt("Größe 8;&", value);
    assert.ok(art, value);
    for (const { polygons } of art.layers)
      assert.ok(new s.k.CrossSection(polygons).area() > 0, value);
  }
  // The hole of an O stays open.
  const s = await freshShapes();
  const o = textArt("O", "sans");
  assert.equal(new s.k.CrossSection(o?.layers[0]?.polygons ?? []).numContour(), 2);
});

test("a bin without room says so", async () => {
  const notes = async (over: Partial<Design>) => (await build(wasm, design(over))).notes.join(" ");
  const marks = [toMark({ text: "M3" })];
  assert.match(await notes({ base: "lite", marks }), /no room for it on the floor/);
  assert.match(await notes({ marks: [toMark({ on: "ledge", text: "x" })] }), /label ledge/);
  assert.match(await notes({ marks: [toMark({ cell: 9, text: "x" })] }), /only 1/);
  assert.match(await notes({ marks: [picture()] }), /cannot be read/);
  // Growing takes all the room there is.
  const grown = [toMark({ on: "ledge", text: "x", grow: 3 })];
  assert.match(await notes({ label: "full", labelDepth: 5, marks: grown }), /on a label ledge/);
  assert.equal(await notes({ marks }), "");
});

test("a text grown thicker keeps the floor closed around it", async () => {
  const s = await freshShapes();
  const marks = [toMark({ text: "M", size: 30, grow: 3 })];
  const [bin] = make(s, { width: 2, depth: 2, floorPattern: "honeycomb", marks });
  assert.ok(bin);
  // The letter's box with what it was grown by, below the engraving.
  const under = s.box({ x0: -13, x1: 13, y0: -17.5, y1: 17.5 }, 4.8, 5);
  near(under.intersect(bin.solid).volume(), under.volume());
});

test("a picture becomes shapes with holes", () => {
  const ring = pixels(RING, 10);
  const all = trace(ring, picture());
  assert.equal(all?.layers[0]?.polygons.length, 2);
  near(areaOf(ring, picture())[0], 1200, 15);
  near(areaOf(ring, picture({ fillHoles: true }))[0], 1600, 15);
  near(areaOf(ring, picture({ invert: true, trim: false }))[0], 3600 - 1200, 60);
  // Trimmed to the ink; cut off by hand; nothing left.
  near((all?.x1 ?? 0) - (all?.x0 ?? 0), 40, 0.1);
  near(areaOf(ring, picture({ cropLeft: 50 }))[0], 600, 15);
  assert.equal(trace(pixels(["...", "..."], 9), picture()), undefined);
});

test("see-through counts as white, or is what is drawn", () => {
  const p = pixels(["    ", " .. ", " .. ", "    "], 10);
  assert.equal(trace(p, picture({ autoThreshold: false })), undefined);
  near(areaOf(p, picture({ channel: "opacity" }))[0], 400, 10);
});

test("specks go, and the limit can be set by hand", () => {
  const p = pixels(["########", "########", "........", "......+.", "........"], 4);
  const one = (over: Partial<Mark>) => trace(p, picture(over))?.layers[0]?.polygons.length;
  const low = { autoThreshold: false, threshold: 70 };
  assert.equal(one(low), 2);
  assert.equal(one({ ...low, speck: 6 }), 1);
  assert.equal(one({ autoThreshold: false, threshold: 30 }), 1);
});

test("lines, dots and steps", () => {
  const p = pixels(["++++####", "++++####", "++++####", "++++####"], 10);
  // One upright line in the middle.
  const lines = trace(p, picture({ convert: "edges" }));
  assert.ok(lines && lines.x0 > 30 && lines.x1 < 50);
  const dots = trace(p, picture({ convert: "dots", dots: 8 }));
  assert.equal(dots?.layers[0]?.polygons.length, 32);
  const size = (i: number) => signedArea(dots?.layers[0]?.polygons[i] ?? []);
  assert.ok(size(7) > size(0) * 1.5);
  const steps = trace(p, picture({ convert: "steps", steps: 4 }));
  assert.deepEqual(
    steps?.layers.map((l) => l.depth),
    [0.25, 0.5, 0.75, 1],
  );
  const [first = 0, , , last = 0] = areaOf(p, picture({ convert: "steps", steps: 4 }));
  near(first, 3200, 60);
  near(last, 1600, 60);
});

test("contours are closed and keep the ink on their left", () => {
  // Two corners that touch: once apart, once joined.
  const ink = { width: 2, height: 2, at: new Float64Array([1, 0, 0, 1]) };
  assert.equal(contours(ink, 0.6).length, 2);
  assert.equal(contours(ink, 0.4).length, 1);
  for (const loop of contours(ink, 0.6)) assert.ok(signedArea(loop) > 0);
  const long = Array.from({ length: 40 }, (_, i): [number, number] =>
    i < 20 ? [i, 0] : [39 - i, 10],
  );
  assert.equal(simplified(long, 0.1).length, 4);
});

test("a picture is cut in as deep as it is dark", async () => {
  const p = pixels(["++++####", "++++####"], 10);
  const { cut } = await changed(
    { marks: [picture({ convert: "steps", steps: 2, deep: 1, size: 20 })] },
    p,
  );
  near(cut.max[2] - cut.min[2], 1);
  assert.ok(cut.volume > 1);
});

test("marks go into files, and all but the pictures into links", () => {
  const text = toMark({ text: "a;b&c=d", turn: 20, font: "hand" });
  const d = { ...defaults, marks: [text, picture()] };
  assert.deepEqual(toDesign(changes(d)), d);
  assert.deepEqual(openHash(toHash(d))?.design.marks, [text]);
  assert.equal(openHash("kind=bin&marks=nonsense")?.design.marks.length, 0);
  const odd = toMark({ font: "?", size: -4, picture: "https://example.com/a.png", x: "7" });
  assert.deepEqual(odd, { ...newMark, size: 1, x: 7 });
});

test("a long line that is no colour is refused at once", () => {
  const before = performance.now();
  assert.equal(parseColour(`${"1".repeat(200)}x`), undefined);
  assert.equal(parseColour(`${"1 ".repeat(200)}x`), undefined);
  assert.ok(performance.now() - before < 200);
});

test("colours are read as hex, RGB and CMYK", () => {
  const cases: [string, string | undefined][] = [
    ["#E8743B", "#e8743b"],
    ["fff", "#ffffff"],
    ["232 116 59", "#e8743b"],
    ["rgb(232, 116, 59)", "#e8743b"],
    ["cmyk(0, 50, 75, 9)", "#e8743a"],
    ["C0 M50 Y75 K9", "#e8743a"],
    ["0% 0% 0% 100%", "#000000"],
    ["300 0 0", undefined],
    ["0 0 0 101", undefined],
    ["orange", undefined],
    ["1 2", undefined],
  ];
  for (const [text, colour] of cases) assert.equal(parseColour(text), colour, text);
});

/** A picture whose letters are colours. */
function painted(rows: string[], colours: Record<string, number[]>, zoom = 10): Pixels {
  const p = pixels(rows, zoom);
  const data = Array.from({ length: p.width * p.height }, (_, i) => {
    const row = rows[Math.floor(Math.floor(i / p.width) / zoom)] ?? "";
    return colours[row[Math.floor((i % p.width) / zoom)] ?? ""] ?? [255, 255, 255, 0];
  }).flat();
  return { ...p, data };
}
const FLAG = painted([".....", ".rrr.", ".rbr.", ".gyg.", "....."], {
  ".": [250, 250, 250, 255],
  r: [200, 30, 40, 255],
  b: [30, 40, 180, 255],
  g: [30, 150, 60, 255],
  y: [240, 220, 40, 255],
});
const split = (over: Partial<Mark> = {}) => picture({ convert: "colours", ...over });
const coloursOf = (m: Mark, filaments: string[] = []) =>
  (trace(FLAG, m, filaments)?.layers ?? []).map((l) => l.colour);

test("a picture is split into the filaments that look closest", () => {
  const mine = ["#111111", "#ffffff", "#d01020", "#2030b0", "#108040", "#ffe020"];
  assert.deepEqual(
    new Set(coloursOf(split({ colours: 8 }), mine)),
    new Set(["#d01020", "#2030b0", "#108040", "#ffe020"]),
  );
  // The white around it stays when asked for; fewer colours are the best ones.
  assert.ok(coloursOf(split({ colours: 8, background: false }), mine).includes("#ffffff"));
  assert.equal(coloursOf(split({ colours: 2, background: false }), mine).length, 2);
  assert.deepEqual(
    bestOf(
      [
        [250, 0, 0],
        [240, 0, 0],
        [0, 0, 0],
      ],
      ["#00ff00", "#ff0000", "#000000"],
      2,
    ),
    ["#ff0000", "#000000"],
  );
});

test("without filaments the picture's own colours are found", () => {
  assert.equal(coloursOf(split({ colours: 5 })).length, 4);
  const [a, b] = paletteOf(
    [...Array<[number, number, number]>(9).fill([200, 0, 0]), [0, 0, 200]],
    2,
  );
  assert.deepEqual([a, b], ["#c80000", "#0000c8"]);
  assert.equal(paletteOf([[1, 2, 3]], 4).length, 1);
});

test("coloured parts lie side by side without a gap or an overlap", async () => {
  const s = await freshShapes();
  const mine = ["#e8743b", "#d01020", "#2030b0", "#108040", "#ffe020"];
  for (const style of ["inlay", "engraved", "part"] as const) {
    const over = { filaments: mine, marks: [split({ colours: 8, size: 30, style })] };
    const [bin, ...own] = make(s, over, { pictures: new Map([[PICTURE, FLAG]]) });
    assert.ok(bin);
    assert.deepEqual(
      own.map((p) => p.name).sort((a, b) => a.localeCompare(b)),
      ["colour-108040", "colour-2030b0", "colour-d01020", "colour-ffe020"],
    );
    const sum = own.reduce((n, p) => n + p.solid.volume(), 0);
    const all = s.union(own.map((p) => p.solid));
    near(all.volume(), sum, 0.01);
    near(bin.solid.intersect(all).volume(), 0);
    if (style !== "part") {
      const [plain] = make(s);
      near(bin.solid.volume() + sum, plain?.solid.volume() ?? 0, 0.05);
    }
    // Three rows of three squares, one in the middle of each other's.
    near(sum, 30 * 30 * 0.4, 12);
  }
});

test("the bin's own colour is no part, and every part knows its filament", async () => {
  const over = {
    filaments: ["#d01020", "#ffffff", "#2030b0"],
    marks: [
      split({ colours: 3, style: "inlay" }),
      toMark({ text: "A", y: -30, size: 5, style: "part", colour: "#00ff00" }),
    ],
  };
  const { parts } = await build(wasm, design(over), { pictures: new Map([[PICTURE, FLAG]]) });
  const slots = Object.fromEntries(parts.map((p) => [p.name, [p.filament, p.colour]]));
  assert.deepEqual(slots.bin, [1, "#d01020"]);
  assert.deepEqual(slots["colour-2030b0"], [3, "#2030b0"]);
  assert.deepEqual(slots["colour-00ff00"], [4, "#00ff00"]);
  assert.equal(slots["colour-d01020"], undefined);
});

test("soft edges between two colours make no rim in a third", () => {
  // From red to white over four points: the mixtures look like the pink filament.
  const row = [200, 200, 200, 200, 200, 200, 211, 222, 233, 244, 255, 255, 255, 255, 255, 255];
  const data = Array.from({ length: 12 }, () =>
    row.flatMap((r) => [r, ((r - 200) * 255) / 55, ((r - 200) * 255) / 55, 255]),
  ).flat();
  const colours = trace({ width: 16, height: 12, data }, split({ colours: 3, background: false }), [
    "#c80000",
    "#e48080",
    "#ffffff",
  ])?.layers.map((l) => l.colour);
  assert.deepEqual(new Set(colours), new Set(["#c80000", "#ffffff"]));
});

test("a picture becomes a pocket as large as the thing in it", async () => {
  const s = await freshShapes();
  // A dark bar, 60 by 20 of 100 by 50 pixels.
  const data = new Uint8ClampedArray(100 * 50 * 4).fill(255);
  for (let y = 15; y < 35; y++)
    for (let x = 20; x < 80; x++) data.set([0, 0, 0, 255], (y * 100 + x) * 4);
  const pictures = new Map([["bar", { width: 100, height: 50, data }]]);
  const pocket = (more: Partial<Mark>, over: Partial<Design> = {}) => {
    const mark = { ...newMark, kind: "picture", picture: "bar", on: "block", blur: 0, ...more };
    const d = design({ width: 3, interior: "solid", marks: [mark as Mark], ...over });
    return buildBin(s, d, { pictures });
  };
  // 100 mm wide in all: the bar is 60 by 20 mm.
  const { decor, parts } = pocket({ pictureWidth: 100, deep: 10 });
  assert.deepEqual(decor.notes, []);
  assert.ok(Math.abs((decor.placed[0]?.width ?? 0) - 60) < 0.5);
  assert.ok(Math.abs((decor.placed[0]?.height ?? 0) - 20) < 0.5);
  const plain = pocket({ picture: "" }).parts[0]?.solid.volume() ?? 0;
  const cut = plain - (parts[0]?.solid.volume() ?? 0);
  assert.ok(Math.abs(cut - 60 * 20 * 10) < 300, `${cut}`);
  // Wider by the clearance on every side, and with room for two fingers.
  assert.ok(
    plain - (pocket({ pictureWidth: 100, deep: 10, grow: 0.5 }).parts[0]?.solid.volume() ?? 0) >
      cut + 700,
  );
  const gripped =
    plain - (pocket({ pictureWidth: 100, deep: 10, notch: 20 }).parts[0]?.solid.volume() ?? 0);
  assert.ok(gripped > cut + 4000 && gripped < cut + 6000, `${gripped - cut}`);
  // Never through the floor, and what is too large is told.
  assert.equal(pocket({ pictureWidth: 100, deep: 300 }).parts[0]?.solid.genus(), 0);
  assert.equal(pocket({ pictureWidth: 400 }).decor.notes.length, 1);
  assert.equal(pocket({}, { interior: "compartments" }).decor.notes.length, 1);
});
