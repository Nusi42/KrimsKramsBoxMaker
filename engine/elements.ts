// Walls, ledges and scoops put into a bin by hand: what each can be set to, in
// a table like the design's own (engine/fields.ts), and where it then stands.
import {
  ANCHORS,
  chosenOf,
  defaultsOf,
  sideOfAnchor,
  table,
  type Field,
  type ValueOf,
} from "./fields.ts";
import type { Region } from "./regions.ts";
import {
  ledgeProfile,
  OVER,
  scoopArc,
  type Box2,
  type Manifold,
  type Shapes,
  type Vec2,
} from "./shapes.ts";

const PLACE = { group: "Place", kinds: ["bin"] as const };
const SIZE = { group: "Size", kinds: ["bin"] as const };

export const ELEMENT_FIELDS = table({
  is: {
    ...PLACE,
    type: "choice",
    label: "What",
    default: "wall",
    options: [
      { value: "wall", label: "Wall" },
      { value: "ledge", label: "Ledge" },
      { value: "scoop", label: "Scoop" },
    ],
  },
  align: {
    ...PLACE,
    type: "choice",
    label: "Alignment",
    default: "center",
    options: ANCHORS,
    help: "The side or corner it lies at. It stays there when the bin gets another size.",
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
    label: "To the back",
    default: 0,
    min: -1000,
    max: 1000,
    step: 1,
  },
  turn: {
    ...PLACE,
    type: "number",
    unit: "degrees",
    label: "Turned by",
    default: 0,
    min: -180,
    max: 180,
    step: 15,
    free: true,
    help: "At 0 it runs from left to right, and the high side of a ledge or scoop is at the back.",
  },
  length: {
    ...SIZE,
    type: "number",
    unit: "length",
    label: "Length",
    default: 0,
    min: 0,
    max: 1000,
    step: 1,
    help: "0 goes from wall to wall.",
  },
  thick: {
    ...SIZE,
    type: "number",
    unit: "length",
    label: "Thickness",
    default: 1.2,
    min: 0.4,
    max: 50,
    step: 0.1,
  },
  deep: {
    ...SIZE,
    type: "number",
    unit: "length",
    label: "Depth",
    default: 12,
    min: 2,
    max: 200,
    step: 1,
  },
  radius: {
    ...SIZE,
    type: "number",
    unit: "length",
    label: "Radius",
    default: 15,
    min: 2,
    max: 200,
    step: 1,
  },
  drop: {
    ...SIZE,
    type: "number",
    unit: "length",
    label: "Lower by",
    default: 0,
    min: 0,
    max: 300,
    step: 1,
  },
});

type Table = typeof ELEMENT_FIELDS;
export type ElementKey = keyof Table;
export type Element = { readonly [K in ElementKey]: ValueOf<Table[K]> };

export const ELEMENT_KEYS = Object.keys(ELEMENT_FIELDS) as ElementKey[];
export const elementField = (key: ElementKey): Field => ELEMENT_FIELDS[key];
export const newElement = Object.freeze(defaultsOf(ELEMENT_KEYS, elementField)) as Element;

/** Only what was chosen, for files and links. */
export const elementChanges = (e: Element): Partial<Element> =>
  chosenOf(ELEMENT_KEYS, e, newElement);

const WHEN: Partial<Record<ElementKey, Element["is"][]>> = {
  thick: ["wall"],
  deep: ["ledge"],
  radius: ["scoop"],
  drop: ["wall", "ledge"],
};
export const elementApplies = (key: ElementKey, e: Element): boolean =>
  WHEN[key]?.includes(e.is) ?? true;

/** How thick a ledge is at its front, a label's too. */
export const LEDGE = 1;

/** How far it reaches across its length. */
const depthOf = (e: Element): number => ({ wall: e.thick, ledge: e.deep, scoop: e.radius })[e.is];

export interface Standing {
  /** Its middle. */
  x: number;
  y: number;
  /** Counter-clockwise, in degrees. */
  turn: number;
  length: number;
  deep: number;
}

/** Where an element stands in the room between the outer walls; its middle never leaves that. */
export function standing(e: Element, room: Box2): Standing {
  const deep = depthOf(e);
  const a = (e.turn * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  // One from wall to wall has no ends that could lie at a side.
  const wide = e.length * cos + deep * sin;
  const high = e.length * sin + deep * cos;
  const at = (from: number, to: number, size: number, side: -1 | 0 | 1, by: number) => {
    const start = side === 0 ? (from + to) / 2 : side < 0 ? from + size / 2 : to - size / 2;
    return Math.min(to, Math.max(from, start + by));
  };
  const side = sideOfAnchor(e.align);
  return {
    x: at(room.x0, room.x1, wide, side.x, e.x),
    y: at(room.y0, room.y1, high, side.y, e.y),
    turn: e.turn,
    length: e.length || 2 * Math.hypot(room.x1 - room.x0, room.y1 - room.y0),
    deep,
  };
}

/** The upper edge of a wall or ledge, and the radius a scoop has room for. */
const upTo = (e: Element, floor: number, top: number) => ({
  high: Math.max(floor + 0.5, top - e.drop),
  radius: Math.min(e.radius, top - floor),
});

/** The box around an element, as far as the room goes. */
export function elementRegion(
  e: Element,
  room: Box2,
  floor: number,
  top: number,
  name: string,
): Region {
  const p = standing(e, room);
  const a = (p.turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  // Along its length from its middle to where it leaves the room.
  const reach = (way: 1 | -1) => {
    const to = (at: number, step: number, low: number, high: number) =>
      Math.abs(step) < 1e-9 ? Infinity : ((step > 0 ? high : low) - at) / step;
    const free = Math.min(
      to(p.x, way * cos, room.x0, room.x1),
      to(p.y, way * sin, room.y0, room.y1),
    );
    return way * Math.min(p.length / 2, Math.max(0, free));
  };
  const [from, end] = [reach(-1), reach(1)];
  const { high, radius } = upTo(e, floor, top);
  const [z0, z1] = {
    wall: [floor, high],
    ledge: [high - LEDGE - p.deep, high],
    scoop: [floor, floor + radius],
  }[e.is] as [number, number];
  const [long, deep] = [(end - from) / 2 + 0.05, p.deep / 2 + 0.05];
  const middle = (from + end) / 2;
  return {
    name,
    middle: [p.x + middle * cos, p.y + middle * sin, (z0 + z1) / 2],
    half: [
      [long * cos, long * sin, 0],
      [-deep * sin, deep * cos, 0],
      [0, 0, (z1 - z0) / 2 + 0.05],
    ],
  };
}

/** The element as a solid that reaches into whatever it touches. */
export function elementSolid(
  s: Shapes,
  e: Element,
  room: Box2,
  floor: number,
  top: number,
  below: number,
): Manifold {
  const p = standing(e, room);
  const { high, radius: r } = upTo(e, floor, top);
  // Away from its high side, and up.
  const profile: Vec2[] = {
    wall: [
      [0, below],
      [p.deep, below],
      [p.deep, high],
      [0, high],
    ] as Vec2[],
    ledge: ledgeProfile(p.deep, high, LEDGE),
    scoop: [[-OVER, below], [r, below], ...scoopArc(r, 0, floor), [-OVER, floor + r]] as Vec2[],
  }[e.is];
  return s
    .along("back", p.deep / 2, -p.length / 2 - OVER, p.length / 2 + OVER, profile)
    .rotate([0, 0, p.turn])
    .translate([p.x, p.y, 0]);
}
