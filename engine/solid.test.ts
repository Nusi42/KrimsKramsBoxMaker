// Every kind of design is one closed body.
import { toElement } from "./design.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { toMark, type Design } from "./design.ts";
import { FIELDS } from "./fields.ts";
import { freshShapes, make } from "./testing.ts";

const ALL_SIDES = { cutFront: true, cutBack: true, cutLeft: true, cutRight: true };
const DESIGNS: Record<string, Partial<Design>> = {
  "a plain bin": {},
  "one unit": { width: 1, depth: 1, heightUnits: 3 },
  "half units": { width: 1.5, depth: 0.5 },
  "half units first": { width: 1.5, depth: 2.5, halfAt: "start" },
  "the lowest bin": { heightUnits: 1 },
  "no lip": { lip: "none" },
  "a slim lip": { lip: "slim" },
  "walls thicker than the lip": { wall: 4 },
  compartments: { columns: 3, rows: 2 },
  "an L-shaped compartment": { columns: 3, rows: 2, openWalls: ["v1.0", "h1.0"] },
  "low dividers, scoop and labels": {
    columns: 3,
    rows: 2,
    dividerDrop: 10,
    scoop: true,
    label: "left",
  },
  "text on every label": {
    columns: 2,
    rows: 2,
    scoop: true,
    label: "full",
    labelText: "M3x8;M4;Mutter ß;Ä12",
  },
  "text on the floor and the walls": {
    columns: 3,
    rows: 2,
    openWalls: ["v1.0", "h1.0"],
    floorPattern: "honeycomb",
    wallPattern: "honeycomb",
    scoop: true,
    magnets: "glue",
    marks: [
      toMark({ text: "A;Long word;C;D;E" }),
      ...["front", "back", "left", "right"].map((on) => toMark({ on, text: "Side", font: "slab" })),
    ],
  },
  "raised text on a thin floor": {
    base: "flat",
    floor: 0.4,
    marks: [toMark({ text: "Thin", style: "raised" })],
  },
  "engraved text on a thin floor": {
    base: "flat",
    floor: 0.4,
    marks: [toMark({ text: "Thin", deep: 5 })],
  },
  "text on the walls of a solid block": {
    interior: "solid",
    marks: [toMark({ on: "front", text: "Block", style: "raised" })],
  },
  "raised text": { label: "center", labelText: "M3", labelStyle: "raised" },
  "patterned dividers and cutouts": {
    wallPattern: "honeycomb",
    columns: 2,
    patternDividers: true,
    scoop: true,
    label: "full",
    cutFront: true,
    cutDividers: true,
  },
  "an engraved pattern": { wallPattern: "honeycomb", patternDepth: 0.4 },
  "finger cutouts": ALL_SIDES,
  "a patterned floor": { floorPattern: "honeycomb", magnets: "glue" },
  "a lite base": { base: "lite", columns: 2 },
  "a lite base on half feet": { base: "lite", feet: "2" },
  "a flat base": { base: "flat" },
  "a riser": { base: "riser" },
  "quarter feet": { feet: "4" },
  "magnets and screws": { magnets: "glue", screws: true, magnetRelease: true },
  "ribbed magnet holes": { magnets: "press" },
  "enclosed magnets": { magnets: "enclosed" },
  "magnets from the side": { magnets: "side" },
  "a thumbscrew": { thumbscrew: true, magnets: "glue" },
  "corner discs": { ears: true },
  "removable dividers": { insertSlots: 5, insertCount: 2 },
  "a sliding lid": { lid: "sliding" },
  "a sliding lid without a lip": {
    lid: "sliding",
    lip: "none",
    columns: 2,
    scoop: true,
    label: "full",
  },
  "a flat lid": { lid: "flat" },
  "a stackable lid": { lid: "stackable" },
  "round holes": { interior: "holes" },
  "hexagon holes": { interior: "holes", holeShape: "hexagon", holeSize: 6.35 },
  "card slots": { interior: "holes", holeShape: "rectangle", holeSize: 2.1, holeLength: 24 },
  "a solid block": { interior: "solid", fillDrop: 5 },
  "another grid": { pitch: 50, unitHeight: 10, magnets: "glue" },
  "a free size": { customSize: true, outsideWidth: 94, outsideDepth: 77, magnets: "glue" },
  "a free size with cut feet and a stackable lid": {
    customSize: true,
    restFeet: true,
    alignment: "center",
    lid: "stackable",
    base: "lite",
  },
  "own walls, a ledge and a scoop": {
    columns: 2,
    elements: [
      toElement({ turn: 30, x: 5 }),
      toElement({ is: "ledge", align: "back-left", length: 30 }),
      toElement({ is: "scoop", align: "front", turn: 180 }),
    ],
  },
  "walls and joints": { kind: "walls", width: 3, depth: 3, wallStart: "all" },
  "patterned walls on the half grid": {
    kind: "walls",
    width: 2.5,
    wallFeet: "2",
    wallsTurned: ["v2.0", "f0.1"],
    wallPattern: "honeycomb",
    spareStraight: 1,
    spareWalls: 2,
  },
  "a baseplate": { kind: "baseplate" },
  "a half-grid baseplate": { kind: "baseplate", width: 2.5, plateGrid: "2" },
  "an L-shaped baseplate": { kind: "baseplate", width: 3, depth: 3, plateCells: ["2.2", "1.2"] },
  "a solid baseplate": {
    kind: "baseplate",
    plateStyle: "solid",
    plateMagnets: true,
    mountHoles: "countersunk",
  },
  "a skeleton baseplate": {
    kind: "baseplate",
    plateStyle: "skeleton",
    plateMagnets: true,
    mountHoles: "counterbore",
  },
  "a weighted baseplate": { kind: "baseplate", plateStyle: "weighted", plateMagnets: true },
  "a baseplate for a drawer": {
    kind: "baseplate",
    fitDrawer: true,
    drawerWidth: 560,
    drawerDepth: 300,
    drawerHalf: true,
  },
  "a baseplate with a strong edge": {
    kind: "baseplate",
    edge: 6,
    edgeHeight: 5,
    edgeCorner: 12,
    coveRadius: 5,
  },
  "a baseplate for a drawer with rounded joints": {
    kind: "baseplate",
    fitDrawer: true,
    drawerWidth: 240,
    drawerDepth: 200,
    edgeHeight: 9,
    edgeCorner: 12,
    coveRadius: 12,
    plateCells: ["0.0"],
    split: false,
  },
  "a cabinet": { kind: "cabinet" },
};

function patterns(): Record<string, Partial<Design>> {
  return Object.fromEntries(
    FIELDS.wallPattern.options
      .filter((o) => o.value !== "none")
      .flatMap((o) =>
        [false, true].map((patternCrop) => [
          `${o.label}${patternCrop ? ", cut off" : ""}`,
          { wallPattern: o.value, patternCrop },
        ]),
      ),
  );
}

test("thumbscrew threads stay light enough for a slicer", async () => {
  const [bin] = make(await freshShapes(), { thumbscrew: true });
  assert.ok((bin?.solid.numTri() ?? Infinity) < 25_000);
});

test("holes stay open at the top when their bevels meet", async () => {
  const s = await freshShapes();
  for (const holeShape of ["circle", "hexagon", "rectangle"] as const)
    for (const [holeSpacing, holeChamfer] of [
      [2, 1],
      [2, 5],
      [0.4, 5],
    ] as const) {
      const [bin] = make(s, { interior: "holes", holeShape, holeSpacing, holeChamfer });
      // Holes from above change nothing about how the surface hangs together.
      assert.equal(bin?.solid.genus(), 0, `${holeShape} ${holeSpacing} ${holeChamfer}`);
      assert.equal(bin.solid.decompose().length, 1);
    }
});

for (const [name, over] of Object.entries({ ...DESIGNS, ...patterns() })) {
  test(`${name} is closed and in one piece`, async () => {
    const parts = make(await freshShapes(), over);
    assert.ok(parts.length > 0);
    for (const { name: part, solid } of parts) {
      assert.equal(solid.status(), "NoError", part);
      assert.ok(solid.volume() > 1, part);
      assert.equal(solid.decompose().length, 1, `${part} falls apart`);
    }
  });
}
