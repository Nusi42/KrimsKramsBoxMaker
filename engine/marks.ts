// Texts and pictures on a bin: what each can be set to, in one table like the
// design's own (engine/fields.ts).
import { chosenOf, defaultsOf, table, type Field, type ValueOf } from "./fields.ts";
import { FONTS } from "../kit/print/text.ts";

const base = (group: string) => ({ group, kinds: ["bin"] as const });
const PLACE = base("Place");
const LOOK = base("Look");
const CONVERT = base("Conversion");

export const MARK_FIELDS = table({
  kind: {
    ...PLACE,
    type: "choice",
    label: "What",
    default: "text",
    options: [
      { value: "text", label: "Text" },
      { value: "picture", label: "Picture" },
    ],
  },
  text: {
    ...PLACE,
    type: "text",
    label: "Text",
    default: "",
    max: 600,
    help: "For every compartment: one text each, separated by semicolons, from the back left, row by row. Write \\; for a semicolon in a text.",
  },
  picture: { ...PLACE, type: "picture", label: "Picture", default: "" },
  on: {
    ...PLACE,
    type: "choice",
    label: "On",
    default: "floor",
    options: [
      { value: "floor", label: "Floor" },
      { value: "ledge", label: "Label ledge" },
      { value: "block", label: "Solid block" },
      { value: "front", label: "Front wall, outside" },
      { value: "back", label: "Back wall, outside" },
      { value: "left", label: "Left wall, outside" },
      { value: "right", label: "Right wall, outside" },
      { value: "cabinet-left", label: "Cabinet, left side" },
      { value: "cabinet-right", label: "Cabinet, right side" },
      { value: "cabinet-top", label: "Cabinet, top" },
    ],
  },
  cell: {
    ...PLACE,
    type: "number",
    label: "Compartment",
    zero: "All",
    default: 0,
    min: 0,
    max: 999,
    step: 1,
    help: "0 for every one. Counted from the back left, row by row.",
  },
  pictureWidth: {
    ...PLACE,
    type: "number",
    unit: "length",
    label: "True width of the whole picture",
    default: 0,
    min: 0,
    max: 5000,
    step: 1,
    free: true,
    help: "Then everything in it comes out as large as it is, which a pocket for a tool needs. 0 takes the size below. “Measure” finds it from something in the picture whose length you know.",
  },
  size: {
    ...PLACE,
    type: "number",
    unit: "length",
    label: "Size (height)",
    default: 15,
    min: 1,
    max: 400,
    step: 1,
    help: "It gets smaller where there is less room.",
  },
  x: {
    ...PLACE,
    type: "number",
    unit: "length",
    label: "To the right",
    default: 0,
    min: -1000,
    max: 1000,
    step: 1,
  },
  y: {
    ...PLACE,
    type: "number",
    unit: "length",
    label: "Up",
    default: 0,
    min: -1000,
    max: 1000,
    step: 1,
    help: "From the middle; on the floor, up is to the back. It stops at the edge.",
  },
  turn: {
    ...PLACE,
    type: "number",
    free: true,
    label: "Turned by (degrees)",
    default: 0,
    min: -360,
    max: 360,
    step: 15,
  },
  lengthwise: {
    ...PLACE,
    type: "bool",
    label: "Lengthwise in long, narrow compartments",
    default: true,
  },
  font: { ...LOOK, type: "choice", label: "Font", default: "strokes", options: FONTS },
  style: {
    ...LOOK,
    type: "choice",
    label: "It is",
    default: "engraved",
    options: [
      { value: "engraved", label: "Engraved" },
      { value: "raised", label: "Raised" },
      { value: "part", label: "Raised, own part" },
      { value: "inlay", label: "Flush, own part" },
    ],
    help: "An own part can have another colour; a picture split into colours always is, raised or flush. On a wall, raised is only 0.2 mm, so that the next bin still fits.",
  },
  colour: {
    ...LOOK,
    type: "colour",
    label: "Colour of its part",
    default: "",
    help: "Empty: the second filament.",
  },
  // Up to version 1.1 it was any `colour`; that still counts until a filament is chosen.
  filament: {
    ...LOOK,
    type: "filament",
    label: "Colour of its part",
    default: 0,
  },
  deep: {
    ...LOOK,
    type: "number",
    unit: "length",
    label: "Depth or height",
    default: 0.4,
    min: 0.1,
    max: 300,
    step: 0.1,
    help: "Never through the floor or the wall.",
  },
  notch: {
    ...LOOK,
    type: "number",
    unit: "length",
    label: "Room for fingers, wide",
    default: 0,
    min: 0,
    max: 60,
    step: 1,
    help: "A slot across the middle of the pocket to grip what lies in it. 0 for none.",
  },
  grow: {
    ...LOOK,
    type: "number",
    unit: "length",
    label: "Thicker by",
    default: 0,
    min: -2,
    max: 3,
    step: 0.05,
    help: "On every side; less than 0 makes it thinner.",
  },
  outline: {
    ...LOOK,
    type: "number",
    unit: "length",
    label: "Only its outline, wide",
    default: 0,
    min: 0,
    max: 5,
    step: 0.1,
    help: "0 fills it.",
  },
  mirror: { ...LOOK, type: "bool", label: "Mirrored", default: false },
  convert: {
    ...CONVERT,
    type: "choice",
    label: "Turn it into",
    default: "shape",
    options: [
      { value: "shape", label: "Shape: dark parts" },
      { value: "edges", label: "Lines: where it changes" },
      { value: "dots", label: "Dots: larger where darker" },
      { value: "steps", label: "Relief: deeper where darker" },
      { value: "colours", label: "Colours: a part for each" },
    ],
  },
  colourFrom: {
    ...CONVERT,
    type: "choice",
    label: "Colours come from",
    default: "filaments",
    options: [
      { value: "filaments", label: "My filaments" },
      { value: "picture", label: "The picture itself" },
    ],
    help: "Enter yours under “Filaments in the printer”: each point then gets the one that looks closest. Without any, the picture's own are taken.",
  },
  colours: {
    ...CONVERT,
    type: "number",
    label: "At most this many colours",
    default: 4,
    min: 1,
    max: 16,
    step: 1,
  },
  background: {
    ...CONVERT,
    type: "bool",
    label: "Leave out the background",
    default: true,
  },
  channel: {
    ...CONVERT,
    type: "choice",
    label: "Dark is",
    default: "brightness",
    options: [
      { value: "brightness", label: "What is dark" },
      { value: "red", label: "What has little red" },
      { value: "green", label: "What has little green" },
      { value: "blue", label: "What has little blue" },
      { value: "colour", label: "What is colourful" },
      { value: "opacity", label: "What is not see-through" },
    ],
  },
  invert: { ...CONVERT, type: "bool", label: "Swap dark and light", default: false },
  brightness: {
    ...CONVERT,
    type: "number",
    free: true,
    label: "Brightness",
    default: 0,
    min: -100,
    max: 100,
    step: 5,
  },
  contrast: {
    ...CONVERT,
    type: "number",
    free: true,
    label: "Contrast",
    default: 0,
    min: -100,
    max: 100,
    step: 5,
  },
  autoThreshold: {
    ...CONVERT,
    type: "bool",
    label: "Find the limit between dark and light",
    default: true,
  },
  threshold: {
    ...CONVERT,
    type: "number",
    label: "Dark is below (%)",
    default: 50,
    min: 1,
    max: 99,
    step: 1,
    help: "Of full brightness. For lines, less finds only the strongest.",
  },
  steps: { ...CONVERT, type: "number", label: "Steps", default: 4, min: 2, max: 8, step: 1 },
  dots: {
    ...CONVERT,
    type: "number",
    label: "Dots side by side",
    default: 32,
    min: 4,
    max: 80,
    step: 1,
  },
  dotShape: {
    ...CONVERT,
    type: "choice",
    label: "Dots are",
    default: "round",
    options: [
      { value: "round", label: "Round" },
      { value: "square", label: "Square" },
      { value: "lines", label: "Joined to lines" },
    ],
  },
  blur: {
    ...CONVERT,
    type: "number",
    free: true,
    label: "Smoothing",
    default: 1,
    min: 0,
    max: 20,
    step: 0.5,
    help: "Rounds corners and takes away noise.",
  },
  detail: {
    ...CONVERT,
    type: "number",
    free: true,
    label: "Detail (pixels)",
    default: 300,
    min: 20,
    max: 800,
    step: 20,
    help: "The longer side is read with this many.",
  },
  simplify: {
    ...CONVERT,
    type: "number",
    free: true,
    label: "Fewer corners",
    default: 0.3,
    min: 0,
    max: 10,
    step: 0.1,
    help: "How many pixels an outline may be off.",
  },
  speck: {
    ...CONVERT,
    type: "number",
    label: "Leave out specks up to (pixels)",
    default: 3,
    min: 0,
    max: 100,
    step: 1,
  },
  fillHoles: { ...CONVERT, type: "bool", label: "Fill holes", default: false },
  trim: { ...CONVERT, type: "bool", label: "Cut off empty edges", default: true },
  cropLeft: crop("left"),
  cropRight: crop("right"),
  cropTop: crop("top"),
  cropBottom: crop("bottom"),
});

function crop(side: string) {
  return {
    ...CONVERT,
    type: "number",
    label: `Cut off at the ${side} (%)`,
    default: 0,
    min: 0,
    max: 95,
    step: 1,
  } as const;
}

type Table = typeof MARK_FIELDS;
export type MarkKey = keyof Table;
export type Mark = { readonly [K in MarkKey]: ValueOf<Table[K]> };

export const MARK_KEYS = Object.keys(MARK_FIELDS) as MarkKey[];
export const markField = (key: MarkKey): Field => MARK_FIELDS[key];
export const newMark = Object.freeze(defaultsOf(MARK_KEYS, markField)) as Mark;

const text = (m: Mark) => m.kind === "text";
const picture = (m: Mark) => m.kind === "picture";
/** It lies in the compartments, not on a wall. */
export const inCells = (m: Mark): boolean => m.on === "floor" || m.on === "ledge";
const limit = (m: Mark) => picture(m) && (m.convert === "shape" || m.convert === "edges");
const traced = (m: Mark) => picture(m) && m.convert !== "dots";
const coloured = (m: Mark) => picture(m) && m.convert === "colours";

const ownPart = (m: Mark) => (m.style === "part" || m.style === "inlay") && !coloured(m);

const WHEN: Partial<Record<MarkKey, (m: Mark) => boolean>> = {
  text,
  picture,
  cell: inCells,
  pictureWidth: picture,
  size: (m) => text(m) || m.pictureWidth === 0,
  notch: (m) => m.on === "block" && m.style === "engraved",
  lengthwise: (m) => text(m) && m.on === "floor",
  font: text,
  colour: ownPart,
  filament: ownPart,
  outline: (m) => !coloured(m),
  channel: (m) => !coloured(m),
  colourFrom: coloured,
  colours: coloured,
  background: coloured,
  autoThreshold: limit,
  threshold: (m) => limit(m) && !m.autoThreshold,
  steps: (m) => m.convert === "steps",
  dots: (m) => m.convert === "dots",
  dotShape: (m) => m.convert === "dots",
  simplify: traced,
  speck: traced,
  fillHoles: (m) => traced(m) && !coloured(m),
};

export const markApplies = (key: MarkKey, m: Mark): boolean =>
  (markField(key).group !== "Conversion" || picture(m)) && (WHEN[key]?.(m) ?? true);

/** Only what was chosen, for files and links. */
export const markChanges = (m: Mark): Partial<Mark> => chosenOf(MARK_KEYS, m, newMark);
