// Every setting of a design, once: its type, default, limits, wording and when
// it applies. The page's controls, the share links, the saved files and the
// checks on loaded values are all made from this table.

import { type Finish, type Spool } from "../kit/print/colour.ts";
import type { Element } from "./elements.ts";
import type { Mark } from "./marks.ts";
import { PITCH, UNIT_HEIGHT } from "./spec.ts";
import { FONTS } from "../kit/print/text.ts";

export const KINDS = [
  { value: "bin", label: "Bin" },
  { value: "walls", label: "Bin walls" },
  { value: "baseplate", label: "Baseplate" },
  { value: "cabinet", label: "Drawer cabinet" },
] as const;
export type Kind = (typeof KINDS)[number]["value"];

interface Base {
  label: string;
  /** Where it lies among others of its table. */
  group?: string;
  /** The kinds of part the setting is for. */
  kinds: readonly Kind[];
  help?: string;
}
interface NumberField extends Base {
  /** What 0 means, to show in its place. */
  zero?: string;
  type: "number";
  default: number;
  min: number;
  max: number;
  step: number;
  /** `length`: shown in millimetres or inches; otherwise a count or a ratio. */
  unit?: "length" | "grid" | "height" | "degrees" | "percent";
  /** The buttons go to the next whole number. */
  whole?: true;
  /** Values between the steps are fine too. */
  free?: true;
}
interface BoolField extends Base {
  type: "bool";
  default: boolean;
}
interface ChoiceField extends Base {
  type: "choice";
  default: string;
  options: readonly { value: string; label: string }[];
}
interface TextField extends Base {
  type: "text";
  default: string;
  max: number;
}
/** Lengths in a row, e.g. the places of the dividers. */
interface LengthsField extends Base {
  type: "lengths";
  default: readonly number[];
}
/** Names of cells or walls, set in a drawing. */
interface SetField extends Base {
  type: "set";
  default: readonly string[];
  editor: "walls" | "cells" | "joined" | "floors" | "splits";
}
/** Texts and pictures, each with settings of its own (engine/marks.ts). */
interface MarksField extends Base {
  type: "marks";
  default: readonly unknown[];
}
/** Walls, ledges and scoops, each with settings of its own (engine/elements.ts). */
interface ElementsField extends Base {
  type: "elements";
  default: readonly unknown[];
}
/** A picture as a `data:` address. */
interface PictureField extends Base {
  type: "picture";
  default: string;
}
/** Colours as `#rrggbb`. */
interface ColoursField extends Base {
  type: "colours";
  default: readonly string[];
}
/** What the colours of the setting before it are called, "" where nobody said. */
interface NamesField extends Base {
  type: "names";
  default: readonly string[];
}
/** What the surface of the filaments is like; matt where nobody said. */
interface FinishesField extends Base {
  type: "finishes";
  default: readonly Finish[];
}
/** How each filament changes its colour along the spool: `cycle` is empty where it does not. */
export type Turns = Omit<Spool, "colour">;
interface SpoolsField extends Base {
  type: "spools";
  default: readonly Turns[];
}
/** One of the filaments, counted from 1; 0 where nobody chose one. */
interface FilamentField extends Base {
  type: "filament";
  default: number;
}
interface ColourField extends Base {
  type: "colour";
  default: string;
}
export type Field =
  | NumberField
  | BoolField
  | ChoiceField
  | TextField
  | LengthsField
  | SetField
  | FinishesField
  | MarksField
  | ElementsField
  | PictureField
  | ColoursField
  | NamesField
  | SpoolsField
  | FilamentField
  | ColourField;

const BIN = ["bin"] as const;
const PLATE = ["baseplate"] as const;
const CABINET = ["cabinet"] as const;
const WALLS = ["walls"] as const;
const EVERY = [...BIN, ...PLATE, ...CABINET, ...WALLS] as const;
/** What has an inside: bins, and the drawers of a cabinet. */
const BOXES = ["bin", "cabinet"] as const;

const PATTERNS = [
  { value: "none", label: "None" },
  { value: "honeycomb", label: "Honeycomb" },
  { value: "squares", label: "Squares" },
  { value: "diamonds", label: "Diamonds" },
  { value: "circles", label: "Circles" },
  { value: "triangles", label: "Triangles" },
  { value: "bricks", label: "Bricks" },
  { value: "slats", label: "Slats" },
  { value: "star", label: "Star lattice (asanoha)" },
  { value: "voronoi", label: "Voronoi" },
] as const;
export type Pattern = (typeof PATTERNS)[number]["value"];

/** The sides and corners something can lie at, like on the page: the back first. */
export const ANCHORS = [
  { value: "back-left", label: "Back left" },
  { value: "back", label: "Back" },
  { value: "back-right", label: "Back right" },
  { value: "left", label: "Left" },
  { value: "center", label: "Middle" },
  { value: "right", label: "Right" },
  { value: "front-left", label: "Front left" },
  { value: "front", label: "Front" },
  { value: "front-right", label: "Front right" },
] as const;
export type Anchor = (typeof ANCHORS)[number]["value"];

/** -1 for the left or front, 1 for the right or back, 0 for the middle. */
export const sideOfAnchor = (a: Anchor): { x: -1 | 0 | 1; y: -1 | 0 | 1 } => ({
  x: a.endsWith("left") ? -1 : a.endsWith("right") ? 1 : 0,
  y: a.startsWith("front") ? -1 : a.startsWith("back") ? 1 : 0,
});

/** `as const` for the choices, checked against `Field`. */
export const table = <const T extends Record<string, Field>>(t: T): T => t;

export const FIELDS = table({
  // ---- size ---------------------------------------------------------------
  width: {
    type: "number",
    unit: "grid",
    label: "Width",
    kinds: EVERY,
    default: 2,
    min: 0.5,
    max: 20,
    step: 0.5,
    whole: true,
    help: "In grid units. Half units work, too: type 1.5 for one and a half.",
  },
  depth: {
    type: "number",
    unit: "grid",
    label: "Depth",
    kinds: EVERY,
    default: 2,
    min: 0.5,
    max: 20,
    step: 0.5,
    whole: true,
  },
  customSize: {
    type: "bool",
    label: "Custom size",
    kinds: BOXES,
    default: false,
    help: "Any outside width and depth in mm or inches instead of grid units, to fill a drawer up to its side. The feet lie where whole units fit.",
  },
  outsideWidth: outside("Width"),
  outsideDepth: outside("Depth"),
  alignment: {
    type: "choice",
    label: "Feet lie at the",
    kinds: BIN,
    default: "front-left",
    options: ANCHORS,
    help: "What is more than whole grid units hangs over on the other side.",
  },
  restFeet: {
    type: "bool",
    label: "Cut feet below the rest",
    kinds: BIN,
    default: false,
    help: "Prints without supports, but the rest then needs cells below it and not the solid border of a baseplate.",
  },
  halfAt: {
    type: "choice",
    label: "Half unit sits",
    kinds: BIN,
    default: "end",
    options: [
      { value: "end", label: "Right / back" },
      { value: "start", label: "Left / front" },
    ],
  },
  heightMode: {
    type: "choice",
    label: "Height is",
    kinds: BIN,
    default: "units",
    options: [
      { value: "units", label: "Height units" },
      { value: "body", label: "Outside, without lip" },
      { value: "total", label: "Outside, with lip" },
      { value: "inside", label: "Usable depth inside" },
    ],
    help: "Height units are the usual 7 mm steps. The others take a length in mm or inches.",
  },
  heightUnits: {
    type: "number",
    unit: "height",
    label: "Height",
    kinds: [...BIN, ...WALLS],
    default: 6,
    min: 1,
    max: 40,
    step: 1,
  },
  height: {
    type: "number",
    unit: "length",
    label: "Height",
    kinds: BIN,
    default: 42,
    min: 5,
    max: 400,
    step: 1,
  },
  heightSnap: {
    type: "bool",
    label: "Round up to full height units",
    kinds: BIN,
    default: false,
    help: "Keeps the bin level with others when stacked.",
  },
  lip: {
    type: "choice",
    label: "Top edge",
    kinds: BIN,
    default: "standard",
    options: [
      { value: "standard", label: "Stacking lip" },
      { value: "slim", label: "Slim stacking lip" },
      { value: "none", label: "Plain: no lip" },
    ],
    help: "The lip is the ledge around the top that holds the bin stacked on it. The slim one leaves a wider opening; a plain edge has none, and nothing stacks.",
  },

  // ---- walls and joints in place of a bin ------------------------------------
  wallStands: {
    type: "choice",
    label: "Walls are held by",
    kinds: WALLS,
    default: "joints",
    options: [
      { value: "joints", label: "Joints" },
      { value: "rim", label: "Baseplate rims" },
      { value: "feet", label: "Own feet" },
    ],
    help: "Joints stand on the baseplate and the walls slide into them. On the rims, walls are clamped right onto the raised lines between cells. With feet they stand in the cells. Without joints, caps on top only hold the walls together.",
  },
  wallsAt: {
    type: "choice",
    label: "Walls stand",
    kinds: WALLS,
    default: "middle",
    options: [
      { value: "middle", label: "On cells" },
      { value: "lines", label: "Between cells" },
    ],
    help: "On cells a wall takes a row of them and stands firmest. Between cells the room beside it is made of whole cells; its feet reach to one side.",
  },
  rimAround: {
    type: "bool",
    label: "Clamp around the plate's edge",
    kinds: WALLS,
    default: true,
    help: "The outer walls hold the plate from outside too, which takes 1.3 mm more on each side. Off for a plate that fills its drawer or has an edge around it: they then only sit on the rim.",
  },
  rimPlay: {
    type: "number",
    unit: "length",
    label: "Clearance at the rim",
    kinds: WALLS,
    default: 0,
    min: -0.3,
    max: 0.5,
    step: 0.05,
    help: "On each side. Less holds tighter; below 0 the walls press on the rim.",
  },
  wallFeet: {
    type: "choice",
    label: "Grid",
    kinds: WALLS,
    default: "1",
    options: [
      { value: "1", label: "Full grid" },
      { value: "2", label: "Half grid" },
    ],
    help: "The half grid gives more places for walls. It needs a baseplate with half cells.",
  },
  wallStart: {
    type: "choice",
    label: "Start with",
    kinds: WALLS,
    default: "outer",
    options: [
      { value: "outer", label: "Walls around it" },
      { value: "all", label: "Every wall" },
      { value: "none", label: "No walls" },
    ],
  },
  wallsTurned: {
    type: "set",
    editor: "joined",
    label: "Walls",
    kinds: WALLS,
    default: [],
    help: "Click a wall to add it or take it out. The joints or caps follow by themselves.",
  },
  floorStyle: {
    type: "choice",
    label: "Floors between the walls",
    kinds: WALLS,
    default: "none",
    options: [
      { value: "none", label: "None" },
      { value: "tiles", label: "Tiles with feet" },
      { value: "flat", label: "Flat plates" },
    ],
    help: "Tiles sit in the baseplate; flat plates only lie on it and print faster. Both are level with the feet of the walls.",
  },
  floorsOut: {
    type: "set",
    editor: "floors",
    label: "Floors",
    kinds: WALLS,
    default: [],
    help: "Click a cell to leave its floor out or put it back.",
  },
  floorLargest: {
    type: "number",
    unit: "grid",
    label: "Largest floor",
    kinds: WALLS,
    default: 4,
    min: 0.5,
    max: 20,
    step: 0.5,
    help: "In grid units each way. A larger area is made of several floors.",
  },
  wallFloor: {
    type: "number",
    unit: "length",
    label: "Floor thickness",
    kinds: WALLS,
    default: 1.2,
    min: 0.4,
    max: 10,
    step: 0.1,
    help: "Measured above the feet; the feet of the walls are as thick.",
  },
  panel: {
    type: "number",
    unit: "length",
    label: "Wall thickness",
    kinds: WALLS,
    default: 1.6,
    min: 0.8,
    max: 4,
    step: 0.1,
  },
  wallPlay: {
    type: "number",
    unit: "length",
    label: "Clearance in joints and caps",
    kinds: WALLS,
    default: 0.15,
    min: 0,
    max: 0.5,
    step: 0.05,
    help: "On each side of a wall. More makes it slide in more easily.",
  },
  wallLongest: {
    type: "number",
    unit: "grid",
    label: "Longest wall",
    kinds: WALLS,
    default: 4,
    min: 0.5,
    max: 20,
    step: 0.5,
    help: "In grid units. A straight joint connects what is longer.",
  },
  eachOnce: {
    type: "bool",
    label: "Each kind only once",
    kinds: WALLS,
    default: false,
    help: "The name of a part then says how many of it you need, such as joint-T-x4.",
  },
  spareEnd: spare("End joints"),
  spareStraight: spare("Straight joints or caps"),
  spareL: spare("L joints or caps"),
  spareT: spare("T joints or caps"),
  spareCross: spare("Cross joints or caps"),
  spareWalls: spare("Walls"),
  spareWallLength: {
    type: "number",
    unit: "grid",
    label: "Length of these walls",
    kinds: WALLS,
    default: 1,
    min: 0.5,
    max: 20,
    step: 0.5,
    help: "In grid units.",
  },

  // ---- cabinet --------------------------------------------------------------
  drawers: {
    type: "number",
    label: "Drawers",
    kinds: CABINET,
    default: 3,
    min: 1,
    max: 12,
    step: 1,
  },
  drawerUnits: {
    type: "number",
    unit: "height",
    label: "Drawer height, in units",
    kinds: CABINET,
    default: 3,
    min: 1,
    max: 20,
    step: 1,
    help: "The tallest bin, in height units, that fits into a drawer.",
  },
  cabinetTop: {
    type: "bool",
    label: "Baseplate grid on top",
    kinds: CABINET,
    default: true,
  },
  cabinetWall: {
    type: "number",
    unit: "length",
    label: "Cabinet wall",
    kinds: CABINET,
    default: 2,
    min: 1.2,
    max: 8,
    step: 0.1,
  },
  drawerWall: {
    type: "number",
    unit: "length",
    label: "Drawer wall",
    kinds: CABINET,
    default: 1.6,
    min: 0.8,
    max: 6,
    step: 0.1,
  },
  drawerClearance: {
    type: "number",
    unit: "length",
    label: "Gap around a drawer",
    kinds: CABINET,
    default: 0.4,
    min: 0.1,
    max: 2,
    step: 0.05,
  },

  drawerFloor: {
    type: "number",
    unit: "length",
    label: "Drawer floor",
    kinds: CABINET,
    default: 1.2,
    min: 0.6,
    max: 10,
    step: 0.1,
  },
  handle: {
    type: "choice",
    label: "Handle",
    kinds: CABINET,
    default: "center",
    options: [
      { value: "center", label: "In the middle" },
      { value: "left", label: "On the left" },
      { value: "right", label: "On the right" },
      { value: "none", label: "None" },
    ],
    help: "At a side it leaves more room for a text on the front. A finger cutout in the front takes its place.",
  },
  cabinetPattern: {
    type: "choice",
    label: "Cabinet wall pattern",
    kinds: CABINET,
    default: "none",
    options: PATTERNS,
    help: "Openings in the sides and the back of the cabinet, as large as set below.",
  },

  // ---- inside ---------------------------------------------------------------
  drawerGrid: {
    type: "bool",
    label: "Grid for bins in the drawers",
    kinds: CABINET,
    default: true,
    help: "Off: the drawers get compartments, scoops, labels and everything else a bin can have.",
  },
  interior: {
    type: "choice",
    label: "Filled with",
    kinds: BOXES,
    default: "compartments",
    options: [
      { value: "compartments", label: "Compartments" },
      { value: "holes", label: "Item holder: holes" },
      { value: "solid", label: "Solid block" },
    ],
  },
  columns: {
    type: "number",
    label: "Columns",
    kinds: BOXES,
    default: 1,
    min: 1,
    max: 20,
    step: 1,
  },
  rows: {
    type: "number",
    label: "Rows",
    kinds: BOXES,
    default: 1,
    min: 1,
    max: 20,
    step: 1,
  },
  columnsAt: {
    type: "lengths",
    label: "Dividers at, from the left",
    kinds: BOXES,
    default: [],
    help: "For compartments of different widths: distances from the left inner wall, separated by semicolons. Empty: evenly spaced columns.",
  },
  rowsAt: {
    type: "lengths",
    label: "Dividers at, from the front",
    kinds: BOXES,
    default: [],
  },
  openWalls: {
    type: "set",
    editor: "walls",
    label: "Layout",
    kinds: BOXES,
    default: [],
    help: "Click a divider to take it out and join two compartments.",
  },
  dividerThickness: {
    type: "number",
    unit: "length",
    label: "Divider thickness",
    kinds: BOXES,
    default: 1.2,
    min: 0.4,
    max: 10,
    step: 0.1,
  },
  dividerDrop: {
    type: "number",
    unit: "length",
    label: "Dividers lower by",
    kinds: BOXES,
    default: 0,
    min: 0,
    max: 200,
    step: 1,
  },
  scoop: {
    type: "bool",
    label: "Scoop",
    kinds: BOXES,
    default: false,
    help: "A curved ramp at the front of every compartment, to slide small parts out.",
  },
  scoopRadius: {
    type: "number",
    unit: "length",
    label: "Scoop radius",
    kinds: BOXES,
    default: 15,
    min: 2,
    max: 100,
    step: 1,
  },
  insertSlots: {
    type: "number",
    label: "Slots for removable dividers",
    kinds: BOXES,
    default: 0,
    min: 0,
    max: 30,
    step: 1,
    help: "Grooves in the side walls. The loose dividers are exported as parts of their own.",
  },
  insertThickness: {
    type: "number",
    unit: "length",
    label: "Removable divider thickness",
    kinds: BOXES,
    default: 1.6,
    min: 0.8,
    max: 5,
    step: 0.1,
  },
  insertCount: {
    type: "number",
    label: "Loose dividers to make",
    kinds: BOXES,
    default: 1,
    min: 0,
    max: 30,
    step: 1,
  },
  holeShape: {
    type: "choice",
    label: "Hole shape",
    kinds: BOXES,
    default: "circle",
    options: [
      { value: "circle", label: "Round" },
      { value: "hexagon", label: "Hexagon" },
      { value: "rectangle", label: "Rectangle" },
    ],
  },
  holeSize: {
    type: "number",
    unit: "length",
    label: "Hole size",
    kinds: BOXES,
    default: 14.5,
    min: 1,
    max: 200,
    step: 0.1,
    help: "Diameter, or across the flats of a hexagon, or the width of a rectangle.",
  },
  holeLength: {
    type: "number",
    unit: "length",
    label: "Hole length",
    kinds: BOXES,
    default: 14.5,
    min: 1,
    max: 400,
    step: 0.1,
  },
  holeClearance: {
    type: "number",
    unit: "length",
    label: "Clearance",
    kinds: BOXES,
    default: 0.4,
    min: 0,
    max: 3,
    step: 0.1,
    help: "Added to the size so the item slides in.",
  },
  holeDepth: {
    type: "number",
    unit: "length",
    label: "Hole depth",
    kinds: BOXES,
    default: 25,
    min: 1,
    max: 300,
    step: 1,
  },
  holeSpacing: {
    type: "number",
    unit: "length",
    label: "Wall between holes",
    kinds: BOXES,
    default: 2,
    min: 0.4,
    max: 50,
    step: 0.1,
  },
  holeColumns: {
    type: "number",
    label: "Holes across",
    kinds: BOXES,
    default: 0,
    min: 0,
    max: 60,
    step: 1,
    help: "0 fits as many as there is room for.",
  },
  holeRows: {
    type: "number",
    label: "Holes deep",
    kinds: BOXES,
    default: 0,
    min: 0,
    max: 60,
    step: 1,
  },
  holeChamfer: {
    type: "number",
    unit: "length",
    label: "Bevel at the hole's rim",
    kinds: BOXES,
    default: 0.5,
    min: 0,
    max: 5,
    step: 0.1,
  },
  fillDrop: {
    type: "number",
    unit: "length",
    label: "Block lower by",
    kinds: BOXES,
    default: 0,
    min: 0,
    max: 300,
    step: 1,
  },
  cutterX: {
    type: "number",
    unit: "length",
    label: "Cutout: left / right",
    kinds: BOXES,
    default: 0,
    min: -500,
    max: 500,
    step: 1,
  },
  cutterY: {
    type: "number",
    unit: "length",
    label: "Cutout: front / back",
    kinds: BOXES,
    default: 0,
    min: -500,
    max: 500,
    step: 1,
  },
  cutterSink: {
    type: "number",
    unit: "length",
    label: "Cutout: how deep it sits",
    kinds: BOXES,
    default: 10,
    min: 0,
    max: 300,
    step: 1,
  },
  cutterTurn: {
    type: "number",
    unit: "degrees",
    label: "Cutout: turn",
    kinds: BOXES,
    default: 0,
    min: -180,
    max: 180,
    step: 15,
    free: true,
  },
  cutterScale: {
    type: "number",
    unit: "percent",
    label: "Cutout: size",
    kinds: BOXES,
    default: 101,
    min: 1,
    max: 2540,
    step: 1,
    help: "A little over 100 leaves room. 2540 turns a model made in inches into millimetres.",
  },

  elements: {
    type: "elements",
    label: "Elements",
    kinds: BOXES,
    default: [],
  },

  // ---- labels ---------------------------------------------------------------
  label: {
    type: "choice",
    label: "Label ledge",
    kinds: BOXES,
    default: "none",
    options: [
      { value: "none", label: "None" },
      { value: "full", label: "Full width" },
      { value: "left", label: "Left" },
      { value: "center", label: "Centre" },
      { value: "right", label: "Right" },
    ],
  },
  labelRows: {
    type: "choice",
    label: "Label on",
    kinds: BOXES,
    default: "all",
    options: [
      { value: "all", label: "Every compartment" },
      { value: "back", label: "Back row only" },
    ],
  },
  labelDepth: {
    type: "number",
    unit: "length",
    label: "Label depth",
    kinds: BOXES,
    default: 12,
    min: 4,
    max: 40,
    step: 1,
  },
  labelWidth: {
    type: "number",
    unit: "length",
    label: "Label width",
    kinds: BOXES,
    default: 36,
    min: 5,
    max: 400,
    step: 1,
  },
  labelText: {
    type: "text",
    label: "Label text",
    kinds: BOXES,
    default: "",
    max: 600,
    help: "One text per compartment, separated by semicolons: from the back left, row by row. Write \\; for a semicolon in a text.",
  },
  labelFont: {
    type: "choice",
    label: "Font",
    kinds: BOXES,
    default: "strokes",
    options: FONTS,
  },
  labelStyle: {
    type: "choice",
    label: "Look",
    kinds: BOXES,
    default: "engraved",
    options: [
      { value: "engraved", label: "Engraved" },
      { value: "raised", label: "Raised" },
      { value: "part", label: "Raised" },
      { value: "inlay", label: "Flush" },
      { value: "plate", label: "On a plate to swap" },
    ],
    help: "Plates are 36, 78 or 120 mm wide, 11 mm deep and 1.2 mm thick, the widest one that fits. They are parts of their own and are pressed into a socket on the ledge.",
  },
  // Counted from 1; 0 is the second one, as before it could be chosen.
  labelFilament: {
    type: "filament",
    label: "Filament",
    kinds: BOXES,
    default: 0,
  },
  platePlay: {
    type: "number",
    unit: "length",
    label: "Clearance around a plate",
    kinds: BOXES,
    default: 0.05,
    min: 0,
    max: 0.5,
    step: 0.05,
    help: "On each side. Less holds it tighter.",
  },

  marks: {
    type: "marks",
    label: "Texts and pictures",
    kinds: BOXES,
    default: [],
  },

  // A file that does not say so was weighed as PLA.
  material: {
    type: "choice",
    label: "Material",
    kinds: EVERY,
    default: "pla",
    options: [
      { value: "pla", label: "PLA" },
      { value: "petg", label: "PETG" },
      { value: "asa", label: "ASA" },
    ],
  },
  filaments: {
    type: "colours",
    label: "Filaments in the printer",
    kinds: EVERY,
    default: [],
    help: "In the order of the printer's slots; the first is what the part itself is made of. Pictures can be split into these colours. Write them as #e8743b, as RGB (232 116 59) or as CMYK in per cent (0 50 75 9), which is only close: it depends on the ink.",
  },

  // Is entered beside the colours, in one list.
  filamentNames: {
    type: "names",
    label: "Names of the filaments",
    kinds: EVERY,
    default: [],
  },

  filamentFinishes: {
    type: "finishes",
    label: "Finishes of the filaments",
    kinds: EVERY,
    default: [],
  },

  filamentSpools: {
    type: "spools",
    label: "Colours along the spools",
    kinds: EVERY,
    default: [],
  },

  // ---- walls ----------------------------------------------------------------
  wall: {
    type: "number",
    unit: "length",
    label: "Wall thickness",
    kinds: BIN,
    default: 0.95,
    min: 0.4,
    max: 5,
    step: 0.05,
  },
  wallPattern: {
    type: "choice",
    label: "Wall pattern",
    kinds: [...BOXES, ...WALLS],
    default: "none",
    options: PATTERNS,
    help: "Openings in the walls: less filament, and you see what is inside.",
  },
  patternFront: {
    type: "bool",
    label: "Wall pattern: front",
    kinds: BOXES,
    default: true,
  },
  patternBack: {
    type: "bool",
    label: "Wall pattern: back",
    kinds: BOXES,
    default: true,
  },
  patternLeft: {
    type: "bool",
    label: "Wall pattern: left",
    kinds: BOXES,
    default: true,
  },
  patternRight: {
    type: "bool",
    label: "Wall pattern: right",
    kinds: BOXES,
    default: true,
  },
  patternDividers: {
    type: "bool",
    label: "Wall pattern: dividers",
    kinds: BOXES,
    default: false,
  },
  patternCell: {
    type: "number",
    unit: "length",
    label: "Opening size",
    kinds: [...BOXES, ...WALLS],
    default: 8,
    min: 2,
    max: 60,
    step: 0.5,
  },
  patternRib: {
    type: "number",
    unit: "length",
    label: "Bar between openings",
    kinds: [...BOXES, ...WALLS],
    default: 1.6,
    min: 0.4,
    max: 20,
    step: 0.1,
  },
  patternBorder: {
    type: "number",
    unit: "length",
    label: "Closed border",
    kinds: [...BOXES, ...WALLS],
    default: 2,
    min: 0,
    max: 50,
    step: 0.5,
  },
  patternCrop: {
    type: "bool",
    label: "Cut openings off at the border",
    kinds: [...BOXES, ...WALLS],
    default: false,
    help: "Off: only whole openings, centred.",
  },
  patternDepth: {
    type: "number",
    unit: "length",
    label: "Engrave only, this deep",
    kinds: BOXES,
    default: 0,
    min: 0,
    max: 5,
    step: 0.1,
    help: "0 goes right through the wall.",
  },
  cutFront: {
    type: "bool",
    label: "Finger cutout: front",
    kinds: BOXES,
    default: false,
  },
  cutBack: {
    type: "bool",
    label: "Finger cutout: back",
    kinds: BOXES,
    default: false,
  },
  cutLeft: {
    type: "bool",
    label: "Finger cutout: left",
    kinds: BOXES,
    default: false,
  },
  cutRight: {
    type: "bool",
    label: "Finger cutout: right",
    kinds: BOXES,
    default: false,
  },
  cutDividers: {
    type: "bool",
    label: "Finger cutout: dividers",
    kinds: BOXES,
    default: false,
  },
  gripFront: gripAt("front"),
  gripBack: gripAt("back"),
  gripLeft: gripAt("left"),
  gripRight: gripAt("right"),
  gripWidth: {
    type: "number",
    unit: "length",
    label: "Handle hole: width",
    kinds: BIN,
    default: 70,
    min: 10,
    max: 200,
    step: 5,
  },
  gripHeight: {
    type: "number",
    unit: "length",
    label: "Handle hole: height",
    kinds: BIN,
    default: 20,
    min: 8,
    max: 60,
    step: 1,
  },
  cutWidth: {
    type: "number",
    unit: "percent",
    label: "Cutout width",
    kinds: BOXES,
    default: 60,
    min: 10,
    max: 100,
    step: 5,
    free: true,
  },
  cutDepth: {
    type: "number",
    unit: "percent",
    label: "Cutout depth",
    kinds: BOXES,
    default: 60,
    min: 5,
    max: 100,
    step: 5,
    free: true,
  },

  // ---- base -----------------------------------------------------------------
  base: {
    type: "choice",
    label: "Base",
    kinds: BIN,
    default: "standard",
    options: [
      { value: "standard", label: "Standard" },
      { value: "lite", label: "Lite: hollow feet" },
      { value: "flat", label: "Flat: no feet" },
      { value: "riser", label: "Riser: no floor" },
    ],
    help: "Lite saves filament and gives more room, but leaves none for magnets.",
  },
  feet: {
    type: "choice",
    label: "Feet",
    kinds: BIN,
    default: "1",
    options: [
      { value: "1", label: "Full grid" },
      { value: "2", label: "Half grid" },
      { value: "4", label: "Quarter grid" },
    ],
    help: "Smaller feet let the bin sit half or a quarter unit off the grid.",
  },
  floor: {
    type: "number",
    unit: "length",
    label: "Floor thickness",
    kinds: BIN,
    default: 2.25,
    min: 0.4,
    max: 20,
    step: 0.05,
    help: "Measured above the feet.",
  },
  floorEdge: {
    type: "number",
    unit: "length",
    label: "Rounded edge at the floor",
    kinds: BOXES,
    default: 2.8,
    min: 0,
    max: 20,
    step: 0.1,
  },
  cornerRadius: {
    type: "number",
    unit: "length",
    label: "Rounded corners inside",
    kinds: BOXES,
    default: 2.8,
    min: 0,
    max: 50,
    step: 0.1,
    help: "The upright edges of every compartment. Rounder ones are easier to wipe out and to slide small things up.",
  },
  drain: {
    type: "bool",
    label: "Drainage holes",
    kinds: BIN,
    default: false,
    help: "One through the floor in the middle of every grid unit, beside dividers.",
  },
  drainSize: {
    type: "number",
    unit: "length",
    label: "Drainage hole diameter",
    kinds: BIN,
    default: 5,
    min: 1,
    max: 20,
    step: 0.5,
  },
  floorPattern: {
    type: "choice",
    label: "Floor pattern",
    kinds: [...BOXES, ...WALLS],
    default: "none",
    options: PATTERNS,
    help: "Openings right through the floor. Opening and bar size as for the walls.",
  },
  magnets: {
    type: "choice",
    label: "Magnet holes",
    kinds: BIN,
    default: "none",
    options: [
      { value: "none", label: "None" },
      { value: "glue", label: "Plain: glue in" },
      { value: "press", label: "Ribbed: press in" },
      { value: "enclosed", label: "Closed: pause the print" },
      { value: "side", label: "Slide in from the side" },
    ],
  },
  screws: { type: "bool", label: "Screw holes", kinds: BIN, default: false },
  magnetDiameter: {
    type: "number",
    unit: "length",
    label: "Magnet hole diameter",
    kinds: [...BIN, ...PLATE],
    default: 6.5,
    min: 2,
    max: 12,
    step: 0.05,
    help: "6.5 suits the usual 6 mm magnets.",
  },
  magnetDepth: {
    type: "number",
    unit: "length",
    label: "Magnet hole depth",
    kinds: [...BIN, ...PLATE],
    default: 2.4,
    min: 0.5,
    max: 6,
    step: 0.1,
  },
  screwDiameter: {
    type: "number",
    unit: "length",
    label: "Screw hole diameter",
    kinds: BIN,
    default: 3,
    min: 1,
    max: 6,
    step: 0.1,
  },
  screwDepth: {
    type: "number",
    unit: "length",
    label: "Screw hole depth",
    kinds: BIN,
    default: 6,
    min: 2,
    max: 20,
    step: 0.5,
  },
  holesAtCornersOnly: {
    type: "bool",
    label: "Only at the bin's corners",
    kinds: BIN,
    default: true,
  },
  bridging: {
    type: "bool",
    label: "Print without supports",
    kinds: BIN,
    default: true,
    help: "Two thin steps let the printer bridge from the magnet hole to the screw hole.",
  },
  magnetRelease: {
    type: "bool",
    label: "Slot to push magnets out",
    kinds: BIN,
    default: false,
  },
  thumbscrew: {
    type: "bool",
    label: "Thumbscrew thread (M15 × 1.5)",
    kinds: BIN,
    default: false,
    help: "A threaded hole in the middle of every full foot.",
  },
  ears: {
    type: "bool",
    label: "Corner discs against warping",
    kinds: BIN,
    default: false,
    help: "Thin discs under the corners that you cut off after printing.",
  },

  // ---- lid ------------------------------------------------------------------
  lid: {
    type: "choice",
    label: "Lid",
    kinds: BIN,
    default: "none",
    options: [
      { value: "none", label: "None" },
      { value: "flat", label: "Flat, sits in the lip" },
      { value: "stackable", label: "Stackable: grid on top" },
      { value: "sliding", label: "Sliding, from the front" },
      { value: "click", label: "Clicks under the lip" },
      { value: "magnetic", label: "Held by magnets" },
      { value: "hinged", label: "Hinged at the back" },
    ],
    help: "Exported as a part of its own. For magnets there is a hole in every corner of bin and lid: glue them in so that they attract each other. The hinge turns on a piece of 1.75 mm filament, pushed in from the right.",
  },
  lidThickness: {
    type: "number",
    unit: "length",
    label: "Lid thickness",
    kinds: BIN,
    default: 2,
    min: 1.6,
    max: 6,
    step: 0.1,
  },
  lidClearance: {
    type: "number",
    unit: "length",
    label: "Lid clearance",
    kinds: BIN,
    default: 0.2,
    min: 0,
    max: 1,
    step: 0.05,
  },

  // ---- baseplate ------------------------------------------------------------
  fitDrawer: {
    type: "bool",
    label: "Fit to a drawer",
    kinds: PLATE,
    default: false,
    help: "Give the drawer's inside size; the grid fills it and the rest becomes a border.",
  },
  drawerWidth: {
    type: "number",
    unit: "length",
    label: "Drawer width",
    kinds: PLATE,
    default: 300,
    min: 21,
    max: 2000,
    step: 1,
    help: "Measure inside, at the narrowest place.",
  },
  drawerDepth: {
    type: "number",
    unit: "length",
    label: "Drawer depth",
    kinds: PLATE,
    default: 400,
    min: 21,
    max: 2000,
    step: 1,
  },
  drawerGap: {
    type: "number",
    unit: "length",
    label: "Gap to the drawer",
    kinds: PLATE,
    default: 0,
    min: 0,
    max: 10,
    step: 0.1,
    help: "On every side, so that the plate goes in and out easily.",
  },
  drawerHalf: {
    type: "bool",
    label: "Use half units to fill up",
    kinds: PLATE,
    default: false,
  },
  borderX: {
    type: "choice",
    label: "Border, left and right",
    kinds: PLATE,
    default: "center",
    options: [
      { value: "center", label: "Both sides" },
      { value: "start", label: "Right only" },
      { value: "end", label: "Left only" },
    ],
  },
  borderY: {
    type: "choice",
    label: "Border, front and back",
    kinds: PLATE,
    default: "center",
    options: [
      { value: "center", label: "Both sides" },
      { value: "start", label: "Back only" },
      { value: "end", label: "Front only" },
    ],
  },
  plateGrid: {
    type: "choice",
    label: "Grid",
    kinds: PLATE,
    default: "1",
    options: [
      { value: "1", label: "Full grid" },
      { value: "2", label: "Half grid" },
    ],
    help: "A half grid takes only bins with half-grid or smaller feet.",
  },
  plateCells: {
    type: "set",
    editor: "cells",
    label: "Shape",
    kinds: PLATE,
    default: [],
    help: "Click a cell to leave it out, for an L-shaped drawer or around a post.",
  },
  cornerShape: {
    type: "choice",
    label: "Corners of the drawer",
    kinds: PLATE,
    default: "none",
    options: [
      { value: "none", label: "Right-angled" },
      { value: "slanted", label: "Cut off" },
      { value: "round", label: "Round" },
      { value: "notch", label: "Notched" },
    ],
    help: "For a drawer that has something missing at its corners. Cells that no longer have room for a bin are closed.",
  },
  cornerWidth: cornerSize("Corner: width"),
  cornerDepth: cornerSize("Corner: depth"),
  cornerBackLeft: cornerAt("back left"),
  cornerBackRight: cornerAt("back right"),
  cornerFrontLeft: cornerAt("front left"),
  cornerFrontRight: cornerAt("front right"),
  plateStyle: {
    type: "choice",
    label: "Style",
    help: "The frame needs the least filament. The others have a floor, which magnets and screws need.",
    kinds: PLATE,
    default: "frame",
    options: [
      { value: "frame", label: "Frame" },
      { value: "solid", label: "Solid floor" },
      { value: "skeleton", label: "Floor only at the corners" },
      { value: "weighted", label: "Pockets for weights" },
    ],
  },
  plateFloor: {
    type: "number",
    unit: "length",
    label: "Floor thickness",
    kinds: PLATE,
    default: 1.2,
    min: 0.4,
    max: 20,
    step: 0.1,
    help: "Grows by itself where magnets need the room.",
  },
  edge: {
    type: "number",
    unit: "length",
    label: "Edges around the grid",
    kinds: PLATE,
    default: 0,
    min: 0,
    max: 100,
    step: 0.5,
    help: "How wide the plate is outside the grid, which makes it stronger. In a drawer this is the least width: what is left over there comes on top. Below each number stands what you get.",
  },
  edgeEach: {
    type: "bool",
    label: "Custom edges",
    kinds: PLATE,
    default: false,
  },
  edgeFront: extraWidth("front"),
  edgeBack: extraWidth("back"),
  edgeLeft: extraWidth("left"),
  edgeRight: extraWidth("right"),
  edgeHeight: {
    type: "number",
    unit: "length",
    label: "Rim above the plate",
    kinds: PLATE,
    default: 0,
    min: 0,
    max: 100,
    step: 0.5,
    help: "Stands on the edge outside the grid, where that is at least 0.8 mm wide.",
  },
  edgeCorner: {
    type: "number",
    unit: "length",
    label: "Corner radius",
    kinds: PLATE,
    default: 4,
    min: 0,
    max: 100,
    step: 0.5,
    help: "Only as round as the edge leaves room for.",
  },
  coveRadius: {
    type: "number",
    unit: "length",
    label: "Rounded joint in the drawer",
    kinds: PLATE,
    default: 0,
    min: 0,
    max: 50,
    step: 0.5,
    help: "For a drawer whose floor meets its sides in a hollow curve, like a silicone joint in a bathroom. This is the curve's radius: how far it reaches up the side. The plate is rounded below to lie on it, and the grid keeps clear of it.",
  },
  coveFront: jointAt("front"),
  coveBack: jointAt("back"),
  coveLeft: jointAt("left"),
  coveRight: jointAt("right"),
  plateMagnets: {
    type: "bool",
    label: "Magnet holes",
    kinds: PLATE,
    default: false,
  },
  mountHoles: {
    type: "choice",
    label: "Screw holes to mount it",
    kinds: PLATE,
    default: "none",
    options: [
      { value: "none", label: "None" },
      { value: "plain", label: "Plain" },
      { value: "countersunk", label: "Countersunk" },
      { value: "counterbore", label: "Counterbore" },
    ],
  },
  mountDiameter: {
    type: "number",
    unit: "length",
    label: "Mounting screw diameter",
    kinds: PLATE,
    default: 3.6,
    min: 1.5,
    max: 6,
    step: 0.1,
  },
  split: {
    type: "bool",
    label: "Split to fit the printer",
    kinds: PLATE,
    default: true,
  },
  bedWidth: {
    type: "number",
    unit: "length",
    label: "Print bed width",
    kinds: PLATE,
    default: 250,
    min: 60,
    max: 1000,
    step: 1,
  },
  bedDepth: {
    type: "number",
    unit: "length",
    label: "Print bed depth",
    kinds: PLATE,
    default: 250,
    min: 60,
    max: 1000,
    step: 1,
  },
  splitAt: {
    type: "set",
    editor: "splits",
    label: "Split lines",
    kinds: PLATE,
    default: [],
    help: "Click a line to split there. Across and lengthwise, the first click takes over from the program, which otherwise makes as few pieces as fit.",
  },
  borderStrips: {
    type: "bool",
    label: "Wide borders as strips",
    kinds: PLATE,
    default: false,
    help: "A border of 8 mm or more becomes parts of its own, so that the grid's pieces are smaller.",
  },
  joints: {
    type: "bool",
    label: "Join the pieces",
    kinds: PLATE,
    default: true,
  },
  joining: {
    type: "choice",
    label: "Joined by",
    kinds: PLATE,
    default: "keys",
    options: [
      { value: "keys", label: "Loose bow-tie keys" },
      { value: "click", label: "Tabs that click in" },
    ],
    help: "Keys are pressed into pockets under the seams. Tabs are part of the plate: lay the pieces down from the front left and press each one onto the tabs of those before it. Nothing extra to print.",
  },
  jointClearance: {
    type: "number",
    unit: "length",
    label: "Clearance of the joints",
    kinds: PLATE,
    default: 0.1,
    min: 0,
    max: 0.5,
    step: 0.05,
    help: "More makes them looser. Tabs only click below 0.2 mm; above, they just hold the pieces side by side.",
  },

  stackPlates: {
    type: "bool",
    label: "Print stacked",
    kinds: PLATE,
    default: false,
    help: "Pieces of the same shape become one tower, every second one upside down with a thin gap between them. Print it without supports, with layers no higher than the gap, and pry the plates apart. They are 0.4 mm lower than others and are joined by keys.",
  },
  stackGap: {
    type: "number",
    unit: "length",
    label: "Gap between the plates",
    kinds: PLATE,
    default: 0.25,
    min: 0.05,
    max: 1,
    step: 0.05,
    help: "A little more than one layer is a good start. More comes apart more easily, but looks rougher.",
  },
  stackHeight: {
    type: "number",
    unit: "length",
    label: "Highest tower",
    kinds: PLATE,
    default: 200,
    min: 10,
    max: 1000,
    step: 10,
    help: "What does not fit goes into another tower.",
  },
  stackSets: {
    type: "number",
    label: "How many baseplates",
    kinds: PLATE,
    default: 1,
    min: 1,
    max: 20,
    step: 1,
  },

  // ---- the grid itself ------------------------------------------------------
  pitch: {
    type: "number",
    unit: "length",
    label: "Grid unit",
    kinds: EVERY,
    default: PITCH,
    min: 20,
    max: 100,
    step: 1,
    help: "42 mm is Gridfinity. Anything else fits only its own kind.",
  },
  unitHeight: {
    type: "number",
    unit: "length",
    label: "Height unit",
    kinds: [...BIN, ...CABINET, ...WALLS],
    default: UNIT_HEIGHT,
    min: 2,
    max: 50,
    step: 1,
  },
});

export type FieldKey = keyof typeof FIELDS;

/** The value of every setting of a table as long as nobody chose one. */
export const defaultsOf = <K extends string>(
  keys: readonly K[],
  field: (key: K) => Field,
): Record<string, unknown> => Object.fromEntries(keys.map((k) => [k, field(k).default]));

/** Only what differs from the defaults, for settings that hold a single value. */
export function chosenOf<T extends object>(
  keys: readonly (keyof T)[],
  one: T,
  defaults: T,
): Partial<T> {
  const chosen: Partial<T> = {};
  for (const key of keys) if (one[key] !== defaults[key]) chosen[key] = one[key];
  return chosen;
}

function outside(label: string) {
  return {
    type: "number",
    unit: "length",
    label,
    kinds: BOXES,
    default: 100,
    min: 20,
    max: 840,
    step: 1,
  } as const;
}

/** Parts to make in addition to those the drawing needs. */
function spare(label: string) {
  return {
    type: "number",
    label,
    kinds: WALLS,
    default: 0,
    min: 0,
    max: 50,
    step: 1,
  } as const;
}

function extraWidth(side: string) {
  return {
    type: "number",
    unit: "length",
    label: `Extra width, ${side}`,
    kinds: PLATE,
    default: 0,
    min: 0,
    max: 100,
    step: 0.5,
  } as const;
}

/** Whether a wall has a hole to lift the bin by. */
function gripAt(side: string) {
  return {
    type: "bool",
    label: `Handle hole, ${side}`,
    kinds: BIN,
    default: false,
    help: "To lift the bin out of a drawer. The hole lies below the top edge.",
  } as const;
}

function cornerSize(label: string) {
  return {
    type: "number",
    unit: "length",
    label,
    kinds: PLATE,
    default: 40,
    min: 1,
    max: 1000,
    step: 1,
  } as const;
}

/** Whether the drawer has something missing at this corner. */
function cornerAt(corner: string) {
  return {
    type: "bool",
    label: `Corner, ${corner}`,
    kinds: PLATE,
    default: true,
  } as const;
}

/** Whether the drawer has its rounded joint on this side. */
function jointAt(side: string) {
  return {
    type: "bool",
    label: `Rounded joint, ${side}`,
    kinds: PLATE,
    default: true,
  } as const;
}

/** What a setting holds, by its type. */
export type ValueOf<F> = F extends { type: "number" | "filament" }
  ? number
  : F extends { type: "bool" }
    ? boolean
    : F extends { type: "choice"; options: readonly { value: infer V }[] }
      ? V
      : F extends { type: "colours" | "names" }
        ? readonly string[]
        : F extends { type: "finishes" }
          ? readonly Finish[]
          : F extends { type: "spools" }
            ? readonly Turns[]
            : F extends { type: "lengths" }
              ? readonly number[]
              : F extends { type: "set" }
                ? readonly string[]
                : F extends { type: "marks" }
                  ? readonly Mark[]
                  : F extends { type: "elements" }
                    ? readonly Element[]
                    : string;

export type Design = { kind: Kind } & { [K in FieldKey]: ValueOf<(typeof FIELDS)[K]> };

export const FIELD_KEYS = Object.keys(FIELDS) as FieldKey[];

/** Drawers with a grid in them hold bins and have nothing else inside. */
const gridded = (d: Design) => d.kind === "cabinet" && d.drawerGrid;
const open = (d: Design) => !gridded(d) && d.interior === "compartments";
const holes = (d: Design) => !gridded(d) && d.interior === "holes";
const solid = (d: Design) => !gridded(d) && d.interior === "solid";
/** It has outer walls that patterns and cutouts can go through. */
const sided = (d: Design) => gridded(d) || open(d);
const ledge = (d: Design) => open(d) && d.label !== "none";
const divided = (d: Design) =>
  open(d) && (d.columns > 1 || d.rows > 1 || d.columnsAt.length > 0 || d.rowsAt.length > 0);
const baseHoles = (d: Design) => d.base === "standard";
/** Water can run through its floor; the thread for a thumbscrew is in the same place. */
const drains = (d: Design) =>
  open(d) && d.base !== "riser" && !(baseHoles(d) && d.thumbscrew && d.feet === "1");
const anyGrip = (d: Design) => d.gripFront || d.gripBack || d.gripLeft || d.gripRight;
/** The base has a closed floor; hollow feet and a riser carry nothing. */
export const hasFloor = (d: Design): boolean =>
  d.kind === "cabinet" || d.base === "standard" || d.base === "flat";
/** Magnets that go in from below, into a hole that is open there. */
const openMagnets = (d: Design) => baseHoles(d) && (d.magnets === "glue" || d.magnets === "press");
const magnets = (d: Design) => baseHoles(d) && d.magnets !== "none";
const walled = (d: Design) => d.kind === "walls" || sided(d);
const patterned = (d: Design) => walled(d) && d.wallPattern !== "none";
/** Upright walls have openings: those of the part, or the cabinet around the drawers. */
const wallsPierced = (d: Design) =>
  patterned(d) || (d.kind === "cabinet" && d.cabinetPattern !== "none");
/** Something has openings: walls, or a floor. */
const pierced = (d: Design) =>
  wallsPierced(d) || (applies("floorPattern", d) && d.floorPattern !== "none");
const thickPlate = (d: Design) => d.plateStyle !== "frame";
/** The pieces of the plate are printed on top of each other; a floor could not lie upside down. */
export const isStacked = (d: Design): boolean => d.stackPlates && !thickPlate(d);
const cornered = (d: Design) => d.cornerShape !== "none";

/** The walls have feet of their own. */
const footed = (d: Design) => d.wallStands === "feet";
/** The walls are clamped to the rims of the baseplate. */
export const onRim = (d: Design): boolean => d.wallStands === "rim";
/** The walls stand by themselves, on feet or clamped to the rim; caps only hold their tops. */
export const byThemselves = (d: Design): boolean => d.wallStands !== "joints";
/** There are floors between the walls. */
export const hasFloors = (d: Design): boolean => byThemselves(d) && d.floorStyle !== "none";

const inUnits = (d: Design) =>
  d.kind === "bin" || d.kind === "cabinet" ? !d.customSize : d.kind !== "baseplate" || !d.fitDrawer;

/** When a setting has an effect; one that is not here always has. */
const WHEN: Partial<Record<FieldKey, (d: Design) => boolean>> = {
  width: inUnits,
  depth: inUnits,
  outsideWidth: (d) => d.customSize,
  outsideDepth: (d) => d.customSize,
  alignment: (d) => d.customSize,
  restFeet: (d) => d.customSize && d.base !== "flat",
  halfAt: (d) => !d.customSize && (d.width % 1 !== 0 || d.depth % 1 !== 0),
  elements: open,
  interior: (d) => !gridded(d),
  // What is no compartment has no cutout either, whatever was chosen before.
  handle: (d) => !(sided(d) && d.cutFront),
  heightUnits: (d) => d.kind === "walls" || d.heightMode === "units",
  wallsAt: footed,
  rimAround: onRim,
  rimPlay: onRim,
  floorStyle: byThemselves,
  floorsOut: hasFloors,
  floorLargest: hasFloors,
  wallFloor: (d) => footed(d) || hasFloors(d),
  spareEnd: (d) => !byThemselves(d),
  spareWallLength: (d) => d.spareWalls > 0,
  height: (d) => d.heightMode !== "units",
  heightSnap: (d) => d.heightMode !== "units",
  columns: (d) => open(d) && d.columnsAt.length === 0,
  rows: (d) => open(d) && d.rowsAt.length === 0,
  columnsAt: open,
  rowsAt: open,
  openWalls: divided,
  dividerThickness: divided,
  dividerDrop: divided,
  scoop: open,
  scoopRadius: (d) => open(d) && d.scoop,
  insertSlots: (d) => open(d) && !divided(d),
  insertThickness: (d) => open(d) && !divided(d) && d.insertSlots > 0,
  insertCount: (d) => open(d) && !divided(d) && d.insertSlots > 0,
  holeShape: holes,
  holeSize: holes,
  holeLength: (d) => holes(d) && d.holeShape === "rectangle",
  holeClearance: holes,
  holeDepth: holes,
  holeSpacing: holes,
  holeColumns: holes,
  holeRows: holes,
  holeChamfer: holes,
  fillDrop: (d) => holes(d) || solid(d),
  cutterX: solid,
  cutterY: solid,
  cutterSink: solid,
  cutterTurn: solid,
  cutterScale: solid,
  label: open,
  labelRows: (d) => ledge(d) && divided(d),
  labelDepth: ledge,
  labelWidth: (d) => ledge(d) && d.label !== "full",
  labelText: ledge,
  labelFont: (d) => ledge(d) && d.labelText !== "",
  // Plates are for later words, too.
  labelStyle: ledge,
  labelFilament: (d) => ledge(d) && !["engraved", "raised"].includes(d.labelStyle),
  platePlay: (d) => ledge(d) && d.labelStyle === "plate",
  wallPattern: walled,
  patternFront: patterned,
  patternBack: patterned,
  patternLeft: patterned,
  patternRight: patterned,
  patternDividers: (d) => patterned(d) && divided(d),
  patternCell: pierced,
  patternRib: pierced,
  patternBorder: wallsPierced,
  patternCrop: pierced,
  patternDepth: patterned,
  cutFront: sided,
  cutBack: sided,
  cutLeft: sided,
  cutRight: sided,
  cutDividers: divided,
  cutWidth: (d) => sided(d) && anyCut(d),
  cutDepth: (d) => sided(d) && anyCut(d),
  feet: (d) => d.base !== "flat",
  floor: hasFloor,
  floorEdge: (d) => open(d) && hasFloor(d),
  cornerRadius: open,
  drain: drains,
  drainSize: (d) => drains(d) && d.drain,
  gripFront: open,
  gripBack: open,
  gripLeft: open,
  gripRight: open,
  gripWidth: (d) => open(d) && anyGrip(d),
  gripHeight: (d) => open(d) && anyGrip(d),
  floorPattern: (d) =>
    d.kind === "walls" ? hasFloors(d) : open(d) && (d.kind === "cabinet" || d.base !== "riser"),
  magnets: baseHoles,
  screws: baseHoles,
  magnetDiameter: (d) =>
    d.kind === "bin" ? magnets(d) || d.lid === "magnetic" : d.plateMagnets && thickPlate(d),
  magnetDepth: (d) =>
    d.kind === "bin" ? magnets(d) || d.lid === "magnetic" : d.plateMagnets && thickPlate(d),
  screwDiameter: (d) => baseHoles(d) && d.screws,
  screwDepth: (d) => baseHoles(d) && d.screws,
  holesAtCornersOnly: (d) => magnets(d) || (baseHoles(d) && d.screws),
  bridging: (d) => openMagnets(d) && d.screws,
  magnetRelease: openMagnets,
  thumbscrew: (d) => baseHoles(d) && d.feet === "1",
  lidThickness: (d) => d.lid !== "none",
  lidClearance: (d) => d.lid === "sliding" || d.lid === "click" || d.lid === "hinged",
  drawerWidth: (d) => d.fitDrawer,
  drawerDepth: (d) => d.fitDrawer,
  drawerGap: (d) => d.fitDrawer,
  drawerHalf: (d) => d.fitDrawer,
  borderX: (d) => d.fitDrawer,
  borderY: (d) => d.fitDrawer,
  plateFloor: thickPlate,
  edge: (d) => !d.edgeEach,
  edgeFront: (d) => d.edgeEach,
  edgeBack: (d) => d.edgeEach,
  edgeLeft: (d) => d.edgeEach,
  edgeRight: (d) => d.edgeEach,
  coveFront: (d) => d.coveRadius > 0,
  coveBack: (d) => d.coveRadius > 0,
  coveLeft: (d) => d.coveRadius > 0,
  coveRight: (d) => d.coveRadius > 0,
  plateMagnets: thickPlate,
  mountHoles: thickPlate,
  mountDiameter: (d) => thickPlate(d) && d.mountHoles !== "none",
  bedWidth: (d) => d.split,
  bedDepth: (d) => d.split,
  joints: (d) => d.split,
  joining: (d) => d.split && d.joints && !isStacked(d),
  splitAt: (d) => d.split,
  borderStrips: (d) => d.split,
  edgeHeight: (d) => !isStacked(d),
  cornerWidth: cornered,
  cornerDepth: cornered,
  cornerFrontLeft: cornered,
  cornerFrontRight: cornered,
  cornerBackLeft: cornered,
  cornerBackRight: cornered,
  stackPlates: (d) => !thickPlate(d),
  stackGap: isStacked,
  stackHeight: isStacked,
  stackSets: isStacked,
  jointClearance: (d) => d.split && d.joints,
};

/** The field without its literal types, to read any setting the same way. */
export const fieldOf = (key: FieldKey): Field => FIELDS[key];

export function anyCut(d: Design): boolean {
  return d.cutFront || d.cutBack || d.cutLeft || d.cutRight || (divided(d) && d.cutDividers);
}

/** Whether the setting is there for this design's kind and has an effect. */
export function applies(key: FieldKey, d: Design): boolean {
  const field = fieldOf(key);
  return field.kinds.includes(d.kind) && (WHEN[key]?.(d) ?? true);
}
