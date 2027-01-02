// Labels to swap: small plates that are pressed into a socket on the ledge.
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import { place } from "./decor.ts";
import { inset, OVER, type Box2, type Manifold, type Shapes } from "./shapes.ts";
import { KEPT } from "./spec.ts";
import { textArt } from "../kit/print/text.ts";

/** The usual size of such plates: 36, 78, 120 … mm, a grid unit apart. */
export const PLATE = { first: 36, step: 42, deep: 11, high: 1.2 };
/** What a ledge with a socket needs: so deep, and so thick. */
export const SOCKET_LEDGE = { deep: 14, thick: PLATE.high + 2 * KEPT };
/** Behind the socket. */
const BEHIND = 1.2;
/** The ribs at its ends press this far into a plate. */
const PRESS = 0.07;
const TEXT_HIGH = 0.4;

/** The widest plate for so much room, 0 when there is none. */
export const plateFor = (room: number): number => {
  const steps = Math.floor((room - PLATE.first + 1e-6) / PLATE.step);
  return steps < 0 ? 0 : PLATE.first + steps * PLATE.step;
};

/** Where the plate lies when its ledge ends `back` far back. */
const areaOf = (wide: number, middle: number, back: number, play: number): Box2 => ({
  x0: middle - wide / 2 - play,
  x1: middle + wide / 2 + play,
  y0: back - BEHIND - PLATE.deep - 2 * play,
  y1: back - BEHIND,
});

/** How far a plate moves from where it is printed, its middle at 0, into that socket. */
export const plateSeat = (d: Design, wide: number, middle: number, back: number, top: number) => {
  const { y0, y1 } = areaOf(wide, middle, back, d.platePlay);
  return [middle, (y0 + y1) / 2, top - PLATE.high] as const;
};

/** The socket to cut into a ledge whose top is at `top` and whose front is at `front`. */
export function plateSocket(
  s: Shapes,
  d: Design,
  o: { wide: number; middle: number; back: number; front: number; top: number },
): Manifold {
  const play = d.platePlay;
  const b = areaOf(o.wide, o.middle, o.back, play);
  const low = o.top - PLATE.high;
  const ribs = [b.x0, b.x1].flatMap((x) =>
    [0.25, 0.75].map((at) => {
      const y = b.y0 + (b.y1 - b.y0) * at;
      // They begin a little below the top, to let the plate in.
      const r = 0.8;
      const out = Math.sign(x - o.middle) * (r - play - PRESS);
      return s
        .cylinder(x + out, y, low - OVER, o.top - 0.6, r, r, 32)
        .add(s.cylinder(x + out, y, o.top - 0.6, o.top - 0.2, r, r - 0.3, 32));
    }),
  );
  // A fingernail or a screwdriver gets under the plate here.
  const nail = s.cylinder(o.middle, o.front, low - KEPT, o.top + 1, 3.5);
  return s.union([s.cut(s.box(b, low, o.top + 1), ribs), nail]);
}

/** A plate with a word on it, which is a part of its own in any filament but that of the plate. */
export function labelPlate(s: Shapes, d: Design, wide: number, word: string, name: string): Part[] {
  const b: Box2 = { x0: -wide / 2, x1: wide / 2, y0: -PLATE.deep / 2, y1: PLATE.deep / 2 };
  const plate = s.loft(b, 0.8, [
    { z: 0, inset: 0.25 },
    { z: 0.25, inset: 0 },
    { z: PLATE.high, inset: 0 },
  ]);
  const art = textArt(word, d.labelFont);
  const at = art && place(art, inset(b, 1.2), { size: Infinity, x: 0, y: 0, turn: 0 });
  if (!at) return [{ name, solid: plate }];
  const text = new s.k.CrossSection(
    art.layers.flatMap((l) => l.polygons.map((loop) => loop.map(at.move))),
  );
  if (d.filaments.length > 1 && d.labelFilament !== 1)
    return [
      { name, solid: plate },
      {
        name: `${name}-text`,
        solid: text.extrude(TEXT_HIGH).translate([0, 0, PLATE.high]),
        inPlace: true,
        ...(d.labelFilament > 0 && { filament: d.labelFilament }),
      },
    ];
  const raised = text.extrude(TEXT_HIGH + OVER).translate([0, 0, PLATE.high - OVER]);
  return [{ name, solid: plate.add(raised) }];
}
