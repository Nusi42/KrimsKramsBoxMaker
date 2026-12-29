// The Gridfinity dimensions, in millimetres: the only place they are written.
// Sources and how they fit together: docs/geometry.md.

/** One step of a profile: at height `z` the outline is `inset` inside the widest one. */
export interface Ring {
  z: number;
  inset: number;
}

/** The height of a profile that starts at 0. */
const heightOf = (rings: readonly Ring[]): number => rings.at(-1)?.z ?? 0;

/** The side of one grid unit. */
export const PITCH = 42;
/** One height unit. */
export const UNIT_HEIGHT = 7;
/** A bin is this much smaller than its grid cells, so neighbours do not rub. */
export const GAP = 0.5;

/** Corner radius of a bin's outline. */
export const BIN_RADIUS = 3.75;
/** The foot of a bin, from the bottom up. */
export const FOOT: readonly Ring[] = [
  { z: 0, inset: 2.95 },
  { z: 0.8, inset: 2.15 },
  { z: 2.6, inset: 2.15 },
  { z: 4.75, inset: 0 },
];
export const FOOT_HEIGHT = heightOf(FOOT);

/** Corner radius of a baseplate cell. */
export const PLATE_RADIUS = 4;
/** The socket of a baseplate cell, from the bottom up. */
export const SOCKET: readonly Ring[] = [
  { z: 0, inset: 2.85 },
  { z: 0.7, inset: 2.15 },
  { z: 2.5, inset: 2.15 },
  { z: 4.65, inset: 0 },
];
export const SOCKET_HEIGHT = heightOf(SOCKET);

/** How far the lip reaches in at its lowest; the slim one leaves out the slope there. */
export const LIP_INSET = { standard: 2.6, slim: 1.9 } as const;
/** The inside of the stacking lip, measured up from the top of the bin's body. */
export const LIP: readonly Ring[] = [
  { z: 0, inset: LIP_INSET.standard },
  { z: 0.7, inset: LIP_INSET.slim },
  { z: 2.5, inset: LIP_INSET.slim },
  { z: 4.4, inset: 0 },
];
/** The lip would end in a knife edge; it is cut off where it is still this wide. */
export const LIP_TIP = 0.6;
export const LIP_HEIGHT = heightOf(LIP) - LIP_TIP;
/** The lip goes on straight below the body's top for this long, then slopes to the wall. */
export const LIP_SUPPORT = 1.2;

/** Distance of a magnet's centre from the edges of its grid unit. */
export const HOLE_FROM_EDGE = 8;

/** One layer of a print: the height of a step that a printer bridges. */
export const LAYER = 0.2;
/** At least this much stays under or beside what is cut into a floor, a wall or a foot. */
export const KEPT = 0.4;

/** Density of PLA in g/cm³, for the weight shown. */
export const PLA_DENSITY = 1.24;

/** The colours of a part and of what is set off on it, where a design names none. */
export const BODY_COLOUR = "#e8743b";
export const SECOND_COLOUR = "#ffffff";
