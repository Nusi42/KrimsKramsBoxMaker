// Designs to start from, and the sizes of things people put into holes.
import type { Design } from "../engine/design.ts";

export const STARTS: { label: string; values: Partial<Design> }[] = [
  {
    label: "Small parts: scoop and labels",
    values: { width: 2, depth: 2, heightUnits: 3, columns: 2, rows: 2, scoop: true, label: "full" },
  },
  {
    label: "Screw assortment, 1 × 4",
    values: {
      width: 1,
      depth: 4,
      heightUnits: 4,
      rows: 4,
      scoop: true,
      label: "full",
      labelText: "M5;M4;M3;M2.5",
    },
  },
  {
    label: "Honeycomb basket",
    values: { width: 3, depth: 2, heightUnits: 8, wallPattern: "honeycomb", base: "lite" },
  },
  {
    label: "Open tray with finger cutouts",
    values: { width: 3, depth: 2, heightUnits: 3, cutLeft: true, cutRight: true, cutDepth: 70 },
  },
  {
    label: "Filament saver",
    values: { width: 2, depth: 2, heightUnits: 6, base: "lite", lip: "slim" },
  },
  {
    label: "Box with a sliding lid",
    values: { width: 2, depth: 1, heightUnits: 5, lid: "sliding" },
  },
  { label: "Magnetic bin", values: { width: 2, depth: 2, heightUnits: 6, magnets: "press" } },
  {
    label: "AA battery holder",
    values: {
      width: 2,
      depth: 2,
      heightUnits: 5,
      interior: "holes",
      holeShape: "circle",
      holeSize: 14.5,
      holeDepth: 25,
    },
  },
  {
    label: "Walls and joints for a drawer",
    values: {
      kind: "walls",
      width: 6,
      depth: 5,
      heightUnits: 6,
      wallsTurned: ["v2.0", "v2.1", "v2.2", "v2.3", "h2.2", "h2.3", "h2.4"],
    },
  },
  {
    label: "Walls clamped onto the baseplate",
    values: {
      kind: "walls",
      width: 5,
      depth: 4,
      heightUnits: 5,
      wallStands: "rim",
      wallsTurned: ["v2.0", "v2.1", "v2.2", "v2.3", "h2.2", "h2.3", "h2.4"],
    },
  },
  {
    label: "Walls with feet and floors",
    values: {
      kind: "walls",
      width: 5,
      depth: 4,
      heightUnits: 5,
      wallStands: "feet",
      wallsAt: "lines",
      floorStyle: "tiles",
      wallsTurned: ["v2.0", "v2.1", "v2.2", "v2.3", "h2.2", "h2.3", "h2.4"],
    },
  },
  {
    label: "Baseplate with magnets",
    values: { kind: "baseplate", width: 4, depth: 4, plateStyle: "skeleton", plateMagnets: true },
  },
  {
    label: "Baseplate for a drawer, in pieces",
    values: { kind: "baseplate", fitDrawer: true, drawerWidth: 400, drawerDepth: 450, edge: 3 },
  },
  {
    label: "Cabinet for bins",
    values: { kind: "cabinet", width: 3, depth: 2, drawers: 3 },
  },
  {
    label: "Cabinet for small parts",
    values: {
      kind: "cabinet",
      width: 3,
      depth: 2,
      drawers: 4,
      drawerUnits: 2,
      drawerGrid: false,
      columns: 4,
      rows: 2,
      scoop: true,
      cabinetPattern: "honeycomb",
    },
  },
  {
    label: "Hex bit holder",
    values: {
      width: 2,
      depth: 1,
      heightUnits: 3,
      interior: "holes",
      holeShape: "hexagon",
      holeSize: 6.35,
      holeDepth: 12,
      holeSpacing: 3,
    },
  },
  {
    label: "SD card holder",
    values: {
      width: 1,
      depth: 1,
      heightUnits: 4,
      interior: "holes",
      holeShape: "rectangle",
      holeSize: 24,
      holeLength: 2.1,
      holeDepth: 18,
      holeSpacing: 2.4,
    },
  },
];

type Hole = Pick<Design, "holeShape" | "holeSize" | "holeLength" | "holeDepth">;
const round = (holeSize: number, holeDepth: number): Hole => ({
  holeShape: "circle",
  holeSize,
  holeLength: holeSize,
  holeDepth,
});
const slot = (holeSize: number, holeLength: number, holeDepth: number): Hole => ({
  holeShape: "rectangle",
  holeSize,
  holeLength,
  holeDepth,
});

/** Nominal sizes; the clearance is added on top. */
export const ITEMS: { label: string; values: Hole }[] = [
  { label: "AAA battery", values: round(10.5, 25) },
  { label: "AA battery", values: round(14.5, 25) },
  { label: "C battery", values: round(26.2, 25) },
  { label: "D battery", values: round(34.2, 30) },
  { label: "9 V battery", values: slot(26.5, 17.5, 25) },
  { label: "18650 cell", values: round(18.6, 32) },
  { label: "21700 cell", values: round(21.4, 35) },
  { label: "CR2032 coin cell, upright", values: slot(20, 3.2, 12) },
  { label: "SD card", values: slot(24, 2.1, 18) },
  { label: "microSD card", values: slot(11, 1, 8) },
  { label: "USB-A stick", values: slot(12, 4.5, 12) },
  {
    label: "1/4″ hex bit",
    values: { holeShape: "hexagon", holeSize: 6.35, holeLength: 6.35, holeDepth: 12 },
  },
  {
    label: "4 mm hex bit",
    values: { holeShape: "hexagon", holeSize: 4, holeLength: 4, holeDepth: 12 },
  },
  { label: "ER11 collet", values: round(11.5, 12) },
  { label: "ER20 collet", values: round(21, 20) },
];
