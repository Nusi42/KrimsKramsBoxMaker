// Which settings lie together on the page, and in which order: the same idea
// for every kind, from the size to what only the printer needs to know.
import type { Design } from "../engine/design.ts";
import { applies, type FieldKey, type Kind } from "../engine/fields.ts";
import { canTest, FIT_KEYS, type FitKey } from "../engine/fittest.ts";

/** Rows that are no setting: things that fit into holes, the model to cut out, and the way to the printer. */
export type Extra = "@items" | "@model" | "@printer" | Fit;
/** A row that saves a small print to find the best value of the setting before it. */
type Fit = `@fit-${FitKey}`;

export interface LayoutGroup {
  name: string;
  keys: readonly (FieldKey | Extra)[];
  /** Open until the user closes it. */
  open?: true;
  /** What to say where nothing of the group applies; without it the group is hidden. */
  instead?: string;
}

/** Settings that belong to the user, not to a design: they lie in the menu. */
export const OWN = ["bedWidth", "bedDepth"] as const satisfies readonly FieldKey[];
export const isOwn = (key: FieldKey): boolean => (OWN as readonly FieldKey[]).includes(key);

/** Width and depth stay in their places when their unit changes. */
const FOOTPRINT = ["customSize", "width", "outsideWidth", "depth", "outsideDepth"] as const;
const HOLES = [
  "@items",
  "holeShape",
  "holeSize",
  "holeLength",
  "holeDepth",
  "holeClearance",
  "@fit-holeClearance",
  "holeSpacing",
  "holeColumns",
  "holeRows",
  "holeChamfer",
] as const;
const INSIDE = [
  "interior",
  "columns",
  "rows",
  "openWalls",
  "scoop",
  "scoopRadius",
  "columnsAt",
  "rowsAt",
  "dividerThickness",
  "dividerDrop",
  "insertSlots",
  "insertThickness",
  "insertCount",
  ...HOLES,
  "fillDrop",
  "@model",
  "cutterScale",
  "cutterTurn",
  "cutterX",
  "cutterY",
  "cutterSink",
] as const;
const CUTOUTS = [
  "cutFront",
  "cutBack",
  "cutLeft",
  "cutRight",
  "cutDividers",
  "cutWidth",
  "cutDepth",
] as const;
const GRIPS = [
  "gripFront",
  "gripBack",
  "gripLeft",
  "gripRight",
  "gripWidth",
  "gripHeight",
] as const;
const OPENINGS = ["patternCell", "patternRib", "patternBorder", "patternCrop"] as const;
const PATTERN = [
  "wallPattern",
  "patternFront",
  "patternBack",
  "patternLeft",
  "patternRight",
  "patternDividers",
  "floorPattern",
  ...OPENINGS,
  "patternDepth",
] as const;
const WRITING: readonly LayoutGroup[] = [
  { name: "Extra walls, ledges, scoops", keys: ["elements"] },
  {
    name: "Labels",
    keys: [
      "label",
      "labelText",
      "labelRows",
      "labelDepth",
      "labelWidth",
      "labelFont",
      "labelStyle",
      "platePlay",
      "@fit-platePlay",
    ],
  },
  { name: "Texts and pictures", keys: ["marks"] },
];
const PRINTING = "Printing and grid";

export const LAYOUT: Readonly<Record<Kind, readonly LayoutGroup[]>> = {
  bin: [
    {
      name: "Size",
      open: true,
      keys: [
        ...FOOTPRINT,
        "halfAt",
        "alignment",
        "restFeet",
        "heightUnits",
        "height",
        "heightMode",
        "heightSnap",
      ],
    },
    { name: "Inside", open: true, keys: INSIDE },
    ...WRITING,
    {
      name: "Walls and finger cutouts",
      keys: ["wall", ...CUTOUTS, ...GRIPS],
    },
    { name: "Patterns", keys: PATTERN },
    {
      name: "Floor and feet",
      keys: ["base", "feet", "floor", "floorEdge", "cornerRadius", "drain", "drainSize"],
    },
    {
      name: "Magnets and screws",
      keys: [
        "magnets",
        "magnetDiameter",
        "magnetDepth",
        "@fit-magnetDiameter",
        "magnetRelease",
        "screws",
        "screwDiameter",
        "screwDepth",
        "holesAtCornersOnly",
        "bridging",
        "thumbscrew",
      ],
      instead: "Only standard feet have room for these. Change them under “Floor and feet”.",
    },
    {
      name: "Top edge and lid",
      keys: ["lip", "lid", "lidThickness", "lidClearance", "@fit-lidClearance"],
    },
    { name: PRINTING, keys: ["filaments", "ears", "pitch", "unitHeight"] },
  ],
  walls: [
    { name: "Size", open: true, keys: ["width", "depth", "heightUnits"] },
    {
      name: "Layout",
      open: true,
      keys: ["wallStands", "wallsAt", "rimAround", "wallFeet", "wallStart", "wallsTurned"],
    },
    {
      name: "Floors",
      open: true,
      keys: ["floorStyle", "floorsOut", "floorLargest", "wallFloor"],
      instead: "Floors go between walls without joints. Change that under “Layout”.",
    },
    {
      name: "Walls and joints",
      keys: ["panel", "wallPlay", "@fit-wallPlay", "rimPlay", "@fit-rimPlay"],
    },
    { name: "Patterns", keys: ["wallPattern", "floorPattern", ...OPENINGS] },
    {
      name: "Parts to print",
      keys: [
        "wallLongest",
        "eachOnce",
        "spareEnd",
        "spareStraight",
        "spareL",
        "spareT",
        "spareCross",
        "spareWalls",
        "spareWallLength",
      ],
    },
    { name: PRINTING, keys: ["filaments", "pitch", "unitHeight"] },
  ],
  baseplate: [
    {
      name: "Size",
      open: true,
      keys: [
        "fitDrawer",
        "width",
        "depth",
        "drawerWidth",
        "drawerDepth",
        "drawerHalf",
        "borderX",
        "borderY",
      ],
    },
    {
      name: "Layout",
      open: true,
      keys: [
        "plateGrid",
        "plateCells",
        "cornerShape",
        "cornerWidth",
        "cornerDepth",
        "cornerBackLeft",
        "cornerBackRight",
        "cornerFrontLeft",
        "cornerFrontRight",
      ],
    },
    {
      name: "Outside edge",
      keys: [
        "edgeEach",
        "edge",
        "edgeFront",
        "edgeBack",
        "edgeLeft",
        "edgeRight",
        "edgeHeight",
        "edgeCorner",
        "coveRadius",
        "coveFront",
        "coveBack",
        "coveLeft",
        "coveRight",
      ],
    },
    { name: "Floor", open: true, keys: ["plateStyle", "plateFloor"] },
    {
      name: "Magnets and screws",
      keys: [
        "plateMagnets",
        "magnetDiameter",
        "magnetDepth",
        "@fit-magnetDiameter",
        "mountHoles",
        "mountDiameter",
      ],
      instead: "These need a floor to go into. Choose another style under “Floor”.",
    },
    {
      name: "Parts to print",
      open: true,
      keys: [
        "split",
        "@printer",
        "splitAt",
        "borderStrips",
        "joints",
        "joining",
        "jointClearance",
        "@fit-jointClearance",
        "stackPlates",
        "stackGap",
        "@fit-stackGap",
        "stackHeight",
        "stackSets",
      ],
    },
    { name: PRINTING, keys: ["filaments", "pitch"] },
  ],
  cabinet: [
    {
      name: "Size",
      open: true,
      keys: [...FOOTPRINT, "drawers", "drawerUnits"],
    },
    { name: "Inside the drawers", open: true, keys: ["drawerGrid", ...INSIDE] },
    ...WRITING,
    {
      name: "Drawers",
      open: true,
      keys: ["handle", ...CUTOUTS, "drawerWall", "drawerFloor", "floorEdge", "cornerRadius"],
    },
    { name: "Cabinet", keys: ["cabinetTop", "cabinetWall", "drawerClearance"] },
    { name: "Patterns", keys: ["cabinetPattern", ...PATTERN] },
    { name: PRINTING, keys: ["filaments", "pitch", "unitHeight"] },
  ],
};

/** The setting each extra row belongs to: it is there when that one is. */
const WITH = { "@items": "holeShape", "@model": "cutterX", "@printer": "bedWidth" } as const;

export const isExtra = (key: FieldKey | Extra): key is Extra => key.startsWith("@");
/** The setting a row saves a test print for. */
const tested = (key: string): FitKey | undefined => FIT_KEYS.find((k) => key === `@fit-${k}`);

/** Whether a row is there for this design. */
export function there(key: FieldKey | Extra, d: Design): boolean {
  const fit = tested(key);
  if (fit) return canTest(fit, d);
  return applies(key in WITH ? WITH[key as keyof typeof WITH] : (key as FieldKey), d);
}
