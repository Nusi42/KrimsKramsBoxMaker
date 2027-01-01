// Which settings lie together on the page, and in which order: the same idea
// for every kind, from the size to what only the printer needs to know. A
// control changes only what lies below it; what it rules out above is `HELD`.
import type { Design } from "../engine/design.ts";
import {
  applies,
  fieldOf,
  hasFloor,
  isStacked,
  type FieldKey,
  type Kind,
} from "../engine/fields.ts";
import { canTest, FIT_KEYS, type FitKey } from "../engine/fittest.ts";
import { isOnePiece } from "../engine/used.ts";
import { MARK_KEYS, markField, type MarkKey } from "../engine/marks.ts";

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
  "columnsAt",
  "rows",
  "rowsAt",
  "openWalls",
  "dividerThickness",
  "dividerDrop",
  "scoop",
  "scoopRadius",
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
/** Above all that chooses one of them. */
const FILAMENTS: LayoutGroup = {
  name: "Filaments in the printer",
  keys: ["material", "filaments", "filamentNames", "filamentFinishes", "filamentSpools"],
};
const WRITING: readonly LayoutGroup[] = [
  { name: "Extra walls, ledges, scoops", keys: ["elements"] },
  { ...FILAMENTS, open: true },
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
      "labelFilament",
      "platePlay",
      "@fit-platePlay",
    ],
  },
  { name: "Texts and pictures", keys: ["marks"] },
];
const PRINTING = "Printing and grid";
/** What there is to print stands at its end, below all that decides it. */
export const PARTS = "Parts to print";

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
        "heightMode",
        "heightUnits",
        "height",
        "heightSnap",
      ],
    },
    { name: "Inside", open: true, keys: INSIDE },
    ...WRITING,
    {
      name: "Walls and finger cutouts",
      keys: ["wall", ...CUTOUTS, ...GRIPS],
    },
    {
      name: "Floor and feet",
      keys: ["base", "feet", "floor", "floorEdge", "cornerRadius", "drain", "drainSize"],
    },
    { name: "Patterns", keys: PATTERN },
    {
      name: "Top edge and lid",
      keys: ["lip", "lid", "lidThickness", "lidClearance", "@fit-lidClearance"],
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
      name: PRINTING,
      keys: ["@printer", "ears", "pitch", "unitHeight"],
    },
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
      name: PARTS,
      open: true,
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
    FILAMENTS,
    {
      name: PRINTING,
      keys: ["pitch", "unitHeight"],
    },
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
        "drawerGap",
        "drawerHalf",
        "borderX",
        "borderY",
        "edgeEach",
        "edge",
        "edgeFront",
        "edgeBack",
        "edgeLeft",
        "edgeRight",
      ],
    },
    {
      name: "Shape of the drawer",
      open: true,
      keys: [
        "coveRadius",
        "coveFront",
        "coveBack",
        "coveLeft",
        "coveRight",
        "cornerShape",
        "cornerWidth",
        "cornerDepth",
        "cornerBackLeft",
        "cornerBackRight",
        "cornerFrontLeft",
        "cornerFrontRight",
        "plateCells",
      ],
    },
    { name: "Outside edge", keys: ["edgeCorner", "edgeHeight"] },
    { name: "Floor", open: true, keys: ["plateGrid", "plateStyle", "plateFloor"] },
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
      name: PARTS,
      open: true,
      keys: [
        "stackPlates",
        "stackGap",
        "@fit-stackGap",
        "stackHeight",
        "stackSets",
        "split",
        "@printer",
        "splitAt",
        "borderStrips",
        "joints",
        "joining",
        "jointClearance",
        "@fit-jointClearance",
      ],
    },
    FILAMENTS,
    { name: PRINTING, keys: ["pitch"] },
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
      keys: [...CUTOUTS, "handle", "drawerWall", "drawerFloor", "floorEdge", "cornerRadius"],
    },
    { name: "Cabinet", keys: ["cabinetTop", "cabinetWall", "drawerClearance"] },
    { name: "Patterns", keys: ["cabinetPattern", ...PATTERN] },
    {
      name: PRINTING,
      keys: ["@printer", "pitch", "unitHeight"],
    },
  ],
};

/** The setting each extra row belongs to: it is there when that one is. */
const WITH = { "@items": "holeShape", "@model": "cutterX", "@printer": "bedWidth" } as const;

export const isExtra = (key: FieldKey | Extra): key is Extra => key.startsWith("@");
/** The setting a row saves a test print for. */
const tested = (key: string): FitKey | undefined => FIT_KEYS.find((k) => key === `@fit-${k}`);

/** Why a setting above cannot be used now, and what is shown for it meanwhile. */
interface Hold {
  /** `inPlan` is whether it is a part of the drawer plan. */
  when: (d: Design, inPlan: boolean) => boolean;
  why: string;
  value: (d: Design) => unknown;
}
const threaded = (d: Design) => d.thumbscrew && applies("thumbscrew", d) && applies("floorEdge", d);
const THREAD = "The thumbscrew thread is in the same place.";
const whole = (d: Design) => d.split && isOnePiece(d);
const ONE_PIECE = "The plate is one piece: it fits on the bed of the printer.";
const hasFeet = (d: Design) => d.base !== "flat";
const DISTANCES = "Set by the distances below.";
/**
 * Settings that a control below them rules out. They stay in their places, disabled and
 * with the reason, so that nothing moves away from under the pointer.
 */
export const HELD: Partial<Record<FieldKey, Hold>> = {
  columns: {
    when: (d) => applies("columnsAt", d) && d.columnsAt.length > 0,
    why: DISTANCES,
    value: (d) => d.columnsAt.length + 1,
  },
  rows: {
    when: (d) => applies("rowsAt", d) && d.rowsAt.length > 0,
    why: DISTANCES,
    value: (d) => d.rowsAt.length + 1,
  },
  drain: { when: threaded, why: THREAD, value: () => false },
  drainSize: { when: (d) => threaded(d) && d.drain, why: THREAD, value: (d) => d.drainSize },
  restFeet: {
    when: (d) => d.customSize && d.base === "flat",
    why: "A flat base has no feet.",
    value: () => false,
  },
  floor: {
    // Given inside, the height begins at the floor.
    when: (d) => d.interior !== "compartments" && d.heightMode !== "inside" && hasFloor(d),
    why: "The inside is filled down to the feet.",
    value: (d) => d.floor,
  },
  halfAt: {
    when: (d) => applies("halfAt", d) && d.feet !== "1" && hasFeet(d),
    why: "With half feet it is the same on either side.",
    value: (d) => d.halfAt,
  },
  joints: { when: whole, why: ONE_PIECE, value: (d) => d.joints },
  joining: {
    when: (d) => applies("joining", d) && whole(d),
    why: ONE_PIECE,
    value: (d) => d.joining,
  },
  jointClearance: {
    when: (d) => applies("jointClearance", d) && whole(d),
    why: ONE_PIECE,
    value: (d) => d.jointClearance,
  },
  rimAround: {
    when: (d, inPlan) => inPlan && applies("rimAround", d),
    why: "In a drawer there is no room around the plate.",
    value: () => false,
  },
  edgeHeight: { when: (d) => isStacked(d), why: "Stacked plates have no rim.", value: () => 0 },
};
/** What holds a setting of this design, if anything does. */
export const heldBy = (key: FieldKey | Extra, d: Design, inPlan: boolean): Hold | undefined => {
  if (isExtra(key) || !fieldOf(key).kinds.includes(d.kind)) return undefined;
  const hold = HELD[key];
  return hold?.when(d, inPlan) ? hold : undefined;
};

/** The settings of a text or picture: `on` lies above the drawing, which shows that surface. */
export const MARK_LAYOUT: readonly { name: string; keys: readonly MarkKey[] }[] = [
  { name: "", keys: ["on"] },
  ...["Place", "Conversion", "Look"].map((name) => ({
    name,
    keys: MARK_KEYS.filter(
      (k) => !["on", "style", "colour", "filament"].includes(k) && markField(k).group === name,
    ),
  })),
];

/** Whether a row is there for this design. */
export function there(key: FieldKey | Extra, d: Design, inPlan: boolean): boolean {
  const fit = tested(key);
  if (fit) return canTest(fit, d);
  if (heldBy(key, d, inPlan)) return true;
  // Only a plate is split for its bed, but everything has to fit on it.
  if (key === "@printer" && d.kind !== "baseplate") return true;
  return applies(key in WITH ? WITH[key as keyof typeof WITH] : (key as FieldKey), d);
}
