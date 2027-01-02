// Puts texts and pictures on surfaces: how large, where, and as which solid.
import type { Design } from "./fields.ts";
import { inCells, type Mark } from "./marks.ts";
import type { Part } from "./parts.ts";
import { pathOf, type Art } from "../kit/print/outline.ts";
import {
  tracedOnce,
  usualPicture,
  type PictureOptions,
  type Pixels,
} from "../kit/print/picture.ts";
import { flatsOf } from "../kit/print/flats.ts";
import { lettersNote, textArt } from "../kit/print/text.ts";
import { isChanging } from "../kit/print/spool.ts";
import { boxAround, type Region } from "./regions.ts";
import {
  centred,
  inset,
  OVER,
  type Box2,
  type Manifold,
  type Shapes,
  type Vec2,
} from "./shapes.ts";
import { labelWords } from "./text.ts";

/** The decoded pictures, by their `data:` address. */
export type Pictures = ReadonlyMap<string, Pixels>;

const HOW = Object.keys(usualPicture({})) as (keyof PictureOptions)[];
/** What decides the shape a picture is turned into, and nothing else: not where it lies, say. */
const howOf = (m: Mark) =>
  Object.fromEntries(HOW.map((k) => [k, m[k]])) as unknown as PictureOptions;

/** The filaments a picture can be split into: of one that changes, nobody knows the colour there. */
const steadyColours = (d: Design) => d.filaments.filter((_, i) => !isChanging(d.filamentSpools[i]));

/** What a design needs besides its settings. */
export interface Extras {
  /** The user's own model, cut out of a solid block. */
  cutter?: Manifold;
  pictures?: Pictures;
  /** Cells of a baseplate, as "column.row", that are halved each way although the others are not. */
  halved?: readonly string[];
}

/** Beside a pocket there is this much room for a finger. */
const FINGER = 14;

/** Where something may lie, in the coordinates of its surface: x to the right, y up. */
export interface Surface {
  area: Box2;
  /** The deepest it may go in, and the highest it may stand out. */
  deepest: number;
  highest: number;
  /** Puts a solid that stands on z = 0 onto the surface. */
  put: (solid: Manifold) => Manifold;
}

/** Where a mark ended up, for the drawing in the settings. */
export interface PlacedMark {
  /** Its place in the design's list, and the compartment, counted from 1; 0 on a wall. */
  mark: number;
  cell: number;
  area: Box2;
  /** Its middle, its size before turning, and the turn in degrees. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** The part of its size that there was room for, up to 1. */
  fitted: number;
  turn: number;
  word: string;
  /** Its outlines as SVG paths around its middle, y down, before turning; one for each layer. */
  paths: { d: string; colour?: string }[];
  /** How many times larger than `paths` it is drawn, after it was pulled. */
  scale?: number;
}

export interface PlacedArt {
  x: number;
  y: number;
  width: number;
  height: number;
  /** What it covers, turned. */
  box: Box2;
  /** From the art's own coordinates to the surface's. */
  move: (p: Vec2) => Vec2;
}

/** The room something takes when it is turned by so many degrees. */
function turned(w: number, h: number, turn: number): Vec2 {
  const a = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  return [w * cos + h * sin, w * sin + h * cos];
}

/** The middle of something that takes this room: moved from the area's middle, never over its edge. */
function middleOf(area: Box2, [w, h]: Vec2, o: { x: number; y: number }): Vec2 {
  const within = (v: number, from: number, to: number) => Math.min(to, Math.max(from, v));
  return [
    within((area.x0 + area.x1) / 2 + o.x, area.x0 + w / 2, area.x1 - w / 2),
    within((area.y0 + area.y1) / 2 + o.y, area.y0 + h / 2, area.y1 - h / 2),
  ];
}

/** The same mark after it was moved, before the bin is built again. */
export function movedTo(p: PlacedMark, m: { x: number; y: number }): PlacedMark {
  const [x, y] = middleOf(p.area, turned(p.width, p.height, p.turn), m);
  return { ...p, x, y };
}

/** The same so many times as large; its outlines are cut anew only when it is built. */
export const scaledTo = (p: PlacedMark, times: number): PlacedMark => ({
  ...p,
  width: p.width * times,
  height: p.height * times,
  scale: (p.scale ?? 1) * times,
});

/**
 * As large as wanted and as fits, turned, with its middle moved from the
 * middle of the area but never over its edge.
 */
export function place(
  art: Art,
  area: Box2,
  o: { size: number; x: number; y: number; turn: number; mirror?: boolean },
): PlacedArt | undefined {
  const [w, h] = [art.x1 - art.x0, art.y1 - art.y0];
  const [wide, deep] = [area.x1 - area.x0, area.y1 - area.y0];
  if (w <= 0 || h <= 0 || wide <= 0 || deep <= 0) return undefined;
  const a = (o.turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const [across, up] = turned(w, h, o.turn);
  const scale = Math.min(o.size / h, wide / across, deep / up);
  const [x, y] = middleOf(area, [across * scale, up * scale], o);
  const [hw, hh] = [(across * scale) / 2, (up * scale) / 2];
  const [mx, my] = [(art.x0 + art.x1) / 2, (art.y0 + art.y1) / 2];
  return {
    x,
    y,
    width: w * scale,
    height: h * scale,
    box: { x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh },
    move: ([px, py]) => {
      const u = (px - mx) * scale * (o.mirror ? -1 : 1);
      const v = (py - my) * scale;
      return [x + u * cos - v * sin, y + u * sin + v * cos];
    },
  };
}

interface Piece {
  solid: Manifold;
  colour?: string;
  /** The number of the filament that was chosen for it. */
  filament?: number;
}

/** What stands on z = 0, raised upwards or as the pocket below: one solid for each colour. */
function solidsOf(
  s: Shapes,
  art: Art,
  at: PlacedArt,
  o: { high: number; raised: boolean; area: Box2; grow: number; outline: number },
): Piece[] {
  const bounds = s.rect(o.area);
  const flats = flatsOf(s.k, art, {
    move: at.move,
    steps: "inside",
    shape: (drawn, colour) => {
      let flat = drawn;
      if (o.outline > 0 && colour === undefined)
        flat = flat.subtract(flat.offset(-o.outline, "Round", 2, 16));
      if (o.grow !== 0) flat = flat.offset(o.grow, "Round", 2, 16);
      return o.grow > 0 ? flat.intersect(bounds) : flat;
    },
  });
  const pieces = flats.map(({ flat, depth, colour }): Piece => {
    const high = o.high * depth;
    const solid = o.raised
      ? flat.extrude(high)
      : flat.extrude(high + OVER).translate([0, 0, -high]);
    return { solid, ...(colour !== undefined && { colour }) };
  });
  if (pieces.length === 0 || pieces[0]?.colour !== undefined) return pieces;
  return [{ solid: s.union(pieces.map((p) => p.solid)) }];
}

export interface Decor {
  /** Cut out of the bin, added to it, and parts of their own. */
  cuts: Manifold[];
  raised: Manifold[];
  parts: Piece[];
  placed: PlacedMark[];
  /** What the marks cover, by the surface they are on. */
  boxes: Map<Surface, Box2[]>;
  regions: Region[];
  notes: string[];
}

export const emptyDecor = (): Decor => ({
  cuts: [],
  raised: [],
  parts: [],
  placed: [],
  boxes: new Map(),
  regions: [],
  notes: [],
});

/** Puts one piece of art onto a surface, in the chosen way. */
export function decorate(
  s: Shapes,
  out: Decor,
  surface: Surface,
  art: Art,
  at: PlacedArt,
  o: Pick<Mark, "style" | "deep" | "grow" | "outline" | "mirror" | "colour" | "filament">,
  /** What a click on it means. */
  name: string,
  body?: string,
): void {
  // Colours are parts of their own: raised ones, or flush with the surface.
  const own = art.layers.some((l) => l.colour !== undefined);
  const style = own
    ? ({ engraved: "inlay", raised: "part", part: "part", inlay: "inlay" } as const)[o.style]
    : o.style;
  const stands = style === "raised" || style === "part";
  const high = Math.min(o.deep, stands ? surface.highest : surface.deepest);
  const pieces = solidsOf(s, art, at, { ...o, high, raised: stands, area: surface.area });
  if (pieces.length === 0) return;
  const below = surface.put(s.box(inset(surface.area, -1), -high - 1, 0));
  for (const piece of pieces) {
    const solid = surface.put(piece.solid);
    const chosen = piece.colour === undefined && o.filament > 0 ? o.filament : undefined;
    const colour = piece.colour ?? (chosen || o.colour === "" ? undefined : o.colour);
    const from = { ...(colour && { colour }), ...(chosen && { filament: chosen }) };
    // The bin's own filament needs no part of its own.
    const same = chosen === 1 || (colour !== undefined && colour === body);
    if (style === "engraved") out.cuts.push(solid);
    else if (style === "raised" || (style === "part" && same)) out.raised.push(solid);
    else if (style === "part") out.parts.push({ solid, ...from });
    else if (!same) {
      // It fills its own pocket up to the surface.
      out.cuts.push(solid);
      out.parts.push({ solid: solid.intersect(below), ...from });
    }
  }
  const covered = inset(at.box, -Math.max(0, o.grow));
  const { min, max } = surface.put(s.box(covered, -high, high)).boundingBox();
  out.regions.push(boxAround(name, min, max));
  out.boxes.set(surface, [...(out.boxes.get(surface) ?? []), covered]);
}

/** The parts of their own, one for each filament or colour, in place on the part before them. */
export function ownParts(s: Shapes, { parts }: Decor): Part[] {
  // The second filament is that of all for which none is chosen.
  const nameOf = ({ colour, filament = 2 }: Piece) =>
    colour !== undefined
      ? `colour-${colour.slice(1)}`
      : filament === 2
        ? "label-text"
        : `filament-${filament}`;
  return [...Map.groupBy(parts, nameOf)].map(([name, all]) => {
    const { solid: _, ...from } = all[0] ?? {};
    return { name, solid: s.union(all.map((p) => p.solid)), inPlace: true, ...from };
  });
}

/** The outlines as they are cut: grown, or only their edge, as in `solidsOf`. */
function pathsOf(
  s: Shapes,
  art: Art,
  scale: number,
  o: Pick<Mark, "mirror" | "grow" | "outline">,
): PlacedMark["paths"] {
  const [mx, my] = [(art.x0 + art.x1) / 2, (art.y0 + art.y1) / 2];
  return art.layers.map(({ polygons, colour }) => {
    const loops = polygons.map((loop) => {
      const moved = loop.map(([x, y]): Vec2 => [
        (o.mirror ? mx - x : x - mx) * scale,
        (y - my) * scale,
      ]);
      return o.mirror ? moved.reverse() : moved;
    });
    const edge = o.outline > 0 && colour === undefined;
    let shown: readonly Vec2[][] = loops;
    if (edge || o.grow !== 0) {
      let flat = new s.k.CrossSection(loops);
      if (edge) flat = flat.subtract(flat.offset(-o.outline, "Round", 2, 16));
      if (o.grow !== 0) flat = flat.offset(o.grow, "Round", 2, 16);
      shown = flat.toPolygons();
    }
    return {
      d: pathOf(shown, 2, (x, y) => [x, -y]),
      ...(colour !== undefined && { colour }),
    };
  });
}

const PLACES: Record<Mark["on"], string> = {
  floor: "the floor",
  ledge: "a label ledge",
  block: "a solid block",
  front: "the front wall",
  back: "the back wall",
  left: "the left wall",
  right: "the right wall",
  "cabinet-left": "the left side",
  "cabinet-right": "the right side",
  "cabinet-top": "the top",
};

/** Says which letters of a text are printed as frames, as its font has none for them. */
export function noteMissing(out: Decor, text: string, font: Mark["font"]): void {
  const note = lettersNote(text, font);
  if (note) out.notes.push(note[0].replace("{0}", () => note[1]).replace("{1}", () => note[2]));
}

/** All texts and pictures of a design on the surfaces it has. */
export function decorateAll(
  s: Shapes,
  d: Design,
  surfaces: (on: Mark["on"]) => readonly (Surface | undefined)[],
  pictures: Pictures,
  out: Decor,
): void {
  d.marks.forEach((m, index) => {
    const name = m.kind === "text" ? `The text “${m.text}”` : `Picture ${index + 1}`;
    if (m.kind === "text" ? m.text.trim() === "" : m.picture === "") return;
    const all = surfaces(m.on);
    const homeless = `${name} has no place: this bin has no room for it on ${PLACES[m.on]}.`;
    const every = inCells(m) && m.cell === 0;
    if (!all.some(Boolean)) {
      out.notes.push(homeless);
      return;
    }
    if (inCells(m) && m.cell > all.length) {
      out.notes.push(`${name} is for compartment ${m.cell}, but there are only ${all.length}.`);
      return;
    }
    const words = m.kind === "text" && every ? labelWords(m.text) : [];
    const artOf = (word: string): Art | undefined => {
      if (m.kind === "text") return textArt(word, m.font);
      const pixels = pictures.get(m.picture);
      if (!pixels) return undefined;
      return tracedOnce(pixels, howOf(m), steadyColours(d));
    };
    let shown = 0;
    let crowded = false;
    let empty = false;
    all.forEach((surface, i) => {
      if (inCells(m) && !every && m.cell !== i + 1) return;
      if (!surface) {
        crowded = true;
        return;
      }
      const word = m.kind === "picture" ? "" : every ? (words[i] ?? "") : m.text.trim();
      const art = artOf(word);
      if (!art) {
        empty = true;
        return;
      }
      const { area } = surface;
      // Growing takes its own room, so that nothing is cut off at the edge.
      const inner = inset(area, Math.max(0, m.grow));
      const long = area.y1 - area.y0 > 2 * (area.x1 - area.x0);
      const along = m.kind === "text" && m.on === "floor" && m.lengthwise && long;
      const turn = m.turn + (along ? 90 : 0);
      const pixels = m.pictureWidth > 0 ? pictures.get(m.picture) : undefined;
      // As large as it is, by the width of the whole picture.
      const size =
        pixels && m.kind === "picture"
          ? (((art.y1 - art.y0) / (art.perPixel ?? 1)) * m.pictureWidth) / pixels.width
          : m.size;
      const at = place(art, inner, { ...m, size, turn });
      if (pixels && at && at.height < size * 0.999)
        out.notes.push(`${name} is made smaller: there is no room for its true size.`);
      if (!at) {
        crowded = true;
        return;
      }
      decorate(
        s,
        out,
        surface,
        art,
        at,
        m,
        `mark:${index}`,
        isChanging(d.filamentSpools[0]) ? undefined : d.filaments[0],
      );
      if (m.on === "block" && m.style === "engraved" && m.notch > 0) {
        const tall = at.height > at.width;
        const across = (tall ? at.width : at.height) + 2 * FINGER;
        const slot = tall ? centred(across, m.notch) : centred(m.notch, across);
        const r = Math.min(m.notch / 2 - 0.05, 8);
        const flat = s
          .rect(inset(slot, r))
          .offset(r, "Round", 2, 48)
          .rotate(turn)
          .translate([at.x, at.y])
          .intersect(s.rect(area));
        const deep = Math.min(m.deep, surface.deepest);
        out.cuts.push(surface.put(flat.extrude(deep + OVER).translate([0, 0, -deep])));
      }
      shown++;
      out.placed.push({
        mark: index,
        cell: inCells(m) ? i + 1 : 0,
        area,
        x: at.x,
        y: at.y,
        width: at.width,
        height: at.height,
        fitted: Math.min(1, at.height / size),
        turn,
        word,
        paths: pathsOf(s, art, at.width / (art.x1 - art.x0), m),
      });
    });
    if (shown > 0) {
      if (m.kind === "text") noteMissing(out, m.text, m.font);
      return;
    }
    if (m.kind === "picture" && !pictures.has(m.picture)) out.notes.push(`${name} cannot be read.`);
    else if (m.kind === "picture" && empty)
      out.notes.push(`${name} is empty with these settings: change the conversion.`);
    else if (crowded) out.notes.push(homeless);
  });
}
