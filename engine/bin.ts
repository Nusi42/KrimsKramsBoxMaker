// A bin: the outer body, minus the room inside, minus the openings. Its middle
// is at 0, 0, it stands on z = 0 and its front looks towards -y.
import {
  baseCuts,
  feetOf,
  footprint,
  footHollow,
  hasHoles,
  hasThread,
  holePlaces,
  holeRadius,
  unitsOf,
} from "./base.ts";
import {
  blocks,
  boxOf,
  compartmentBlocks,
  dividers,
  makeGrid,
  runs,
  span,
  type Grid,
  type Run,
} from "./compartments.ts";
import { elementRegion, elementSolid, LEDGE } from "./elements.ts";
import { applies, anyCut, hasFloor, type Design, type FieldKey } from "./fields.ts";
import {
  decorate,
  decorateAll,
  emptyDecor,
  noteMissing,
  ownParts,
  place,
  type Decor,
  type Extras,
  type Surface,
} from "./decor.ts";
import { labelPlate, plateFor, plateSeat, plateSocket, SOCKET_LEDGE } from "./labelplate.ts";
import { clickLid, dropInLid, hingedLid, magnetLid } from "./lid.ts";
import type { Part } from "./parts.ts";
import { openings, optionsOf } from "./patterns.ts";
import { boxAround, standingOn, type Region } from "./regions.ts";
import {
  centred,
  clipRings,
  inset,
  insetAt,
  ledgeProfile,
  OVER,
  scoopArc,
  SIDES,
  type Box2,
  type CrossSection,
  type Manifold,
  type Shapes,
  type Side,
  type Vec2,
} from "./shapes.ts";
import {
  BIN_RADIUS,
  FOOT,
  FOOT_HEIGHT,
  KEPT,
  LIP,
  LIP_HEIGHT,
  LIP_INSET,
  LIP_SUPPORT,
  type Ring,
} from "./spec.ts";
import { textArt } from "../kit/print/text.ts";
import { labelWords } from "./text.ts";

/** Raised letters stand this high, engraved ones go this deep. */
const TEXT_HEIGHT = 0.4;
/** What stays free around texts and pictures. */
const MARK_MARGIN = 1.5;
/** On a wall no more than this stands out: two bins side by side have 0.5 between them. */
const WALL_RAISED = 0.2;
/** A shell thinner than this does not hold as a foot. */
const MIN_SHELL = 0.8;
/** The bevel around the bottom of a flat base. */
const FLAT_BEVEL = 0.4;
/** Radius of a compartment's corners at a divider. */
const CORNER = 2.8;
/** The sliding lid: how far its groove reaches into the wall, and the bars above and below it. */
const GROOVE = 1.4;
const GROOVE_COVER = 0.8;
const GROOVE_BED = 1;
/** Removable dividers: how far a slot grips, the bars beside it, and the play. */
const SLOT_GRIP = 1.6;
const SLOT_BAR = 1.2;
const SLOT_PLAY = 0.3;
const CAPITAL = { front: "Front", back: "Back", left: "Left", right: "Right" } as const;
/** The thinnest floor left under a hole. */
const HOLE_FLOOR = 0.8;

/** The measures of a bin that its parts share. */
export interface BinSize {
  outer: Box2;
  /** The floor inside. */
  floor: number;
  /** The top of the body: where the stacking lip begins. */
  body: number;
  /** The top of everything. */
  top: number;
  /** Everything inside stays below this: the body's top, or the sliding lid. */
  roof: number;
  /** The top of the dividers. */
  dividers: number;
  /** How far the wall's upper edge, thickened for the lip, reaches in. */
  rim: number;
  /** Where that thickening begins. */
  rimFrom: number;
  /** The inside of the walls and the lip. */
  inside: Ring[];
}

/** How thick the shell of hollow feet and risers is. */
const shellOf = (d: Design) => Math.max(MIN_SHELL, d.wall);

export function binSize(d: Design): BinSize {
  const outer = footprint(d);
  const floor =
    d.base === "flat" ? d.floor : FOOT_HEIGHT + (d.base === "standard" ? d.floor : shellOf(d));
  const lipHeight = d.lip === "none" ? 0 : LIP_HEIGHT;
  const wanted = {
    units: d.heightUnits * d.unitHeight,
    body: d.height,
    total: d.height - lipHeight,
    inside: d.height + floor,
  }[d.heightMode];
  const snapped =
    d.heightMode !== "units" && d.heightSnap
      ? Math.ceil(wanted / d.unitHeight - 1e-9) * d.unitHeight
      : wanted;
  // Something of a bin is always left above the floor.
  const body = Math.max(snapped, floor + 1);

  const sliding = d.lid === "sliding";
  const lipInset = LIP_INSET[d.lip === "slim" ? "slim" : "standard"];
  const reach = sliding ? LIP_INSET.standard : d.lip === "none" ? 0 : lipInset;
  const rim = Math.max(d.wall, reach);
  const lidRoom = sliding ? GROOVE_COVER + d.lidThickness : 0;
  const straight = sliding ? lidRoom + GROOVE_BED : LIP_SUPPORT;
  const rimFrom = rim > d.wall ? body - straight - (rim - d.wall) : body;
  const inside: Ring[] = [
    { z: Math.min(0, rimFrom), inset: d.wall },
    { z: rimFrom, inset: d.wall },
    { z: rimFrom + (rim - d.wall), inset: rim },
    { z: body, inset: rim },
    ...(d.lip === "none"
      ? [{ z: body + 1, inset: rim }]
      : LIP.map((r) => ({ z: r.z + body, inset: Math.min(r.inset, lipInset) }))),
  ];
  const roof = body - lidRoom;
  const drop = applies("dividerDrop", d) ? d.dividerDrop : 0;
  const top = body + lipHeight;
  return { outer, floor, body, top, roof, dividers: roof - drop, rim, rimFrom, inside };
}

/** The room between the outer walls, from above. */
export const roomOf = (d: Design): Box2 => inset(footprint(d), d.wall);
/** The dividers and compartments of a bin. */
export const gridOf = (d: Design): Grid => makeGrid(d, roomOf(d));

/** Up to the usual radius a thick outer wall allows less, so that it stays as thick at the corners. */
const cornerRadius = (d: Design) =>
  Math.max(
    0.3,
    d.cornerRadius > CORNER ? d.cornerRadius : Math.min(d.cornerRadius, BIN_RADIUS - d.wall),
  );

/** The side of the outline a wall stands on, and its ends along it. */
function wallOf(b: Box2, side: Side): { at: number; from: number; to: number } {
  switch (side) {
    case "front":
      return { at: b.y0, from: b.x0, to: b.x1 };
    case "back":
      return { at: b.y1, from: b.x0, to: b.x1 };
    case "left":
      return { at: b.x0, from: b.y0, to: b.y1 };
    case "right":
      return { at: b.x1, from: b.y0, to: b.y1 };
  }
}

/** The solid outside, without any room in it. */
function body(s: Shapes, d: Design, m: BinSize): Manifold {
  if (d.base === "flat") {
    return s.loft(m.outer, BIN_RADIUS, [
      { z: 0, inset: FLAT_BEVEL },
      { z: FLAT_BEVEL, inset: 0 },
      { z: m.top, inset: 0 },
    ]);
  }
  return s.union([
    s.slab(m.outer, BIN_RADIUS, FOOT_HEIGHT, m.top),
    ...feetOf(d).map((f) => s.loft(f, BIN_RADIUS, FOOT)),
  ]);
}

/** Room for a rectangle of cells, its lower edge rounded. */
function hollow(s: Shapes, d: Design, m: BinSize, b: Box2): Manifold {
  const r = Math.min(cornerRadius(d), (b.x1 - b.x0) / 2 - 0.05, (b.y1 - b.y0) / 2 - 0.05);
  const edge = hasFloor(d)
    ? Math.min(d.floorEdge, (b.x1 - b.x0) / 2.5, (b.y1 - b.y0) / 2.5, (m.roof - m.floor) / 2)
    : 0;
  const steps = edge > 0.05 ? 10 : 0;
  const rings: Ring[] = Array.from({ length: steps }, (_, i) => {
    const a = ((i / steps) * Math.PI) / 2;
    return { z: m.floor + edge * (1 - Math.cos(a)), inset: edge * (1 - Math.sin(a)) };
  });
  return s.loft(b, Math.max(r, edge), [
    ...rings,
    { z: m.floor + edge, inset: 0 },
    { z: m.top + 1, inset: 0 },
  ]);
}

/** The place of a run of cells against its wall. */
function runPlace(
  g: Grid,
  side: Side,
  run: Run,
): { at: number; from: number; to: number; depth: number; outer: boolean } {
  const across = side === "front" || side === "back";
  const [near, far] = span(across ? g.y : g.x, run.at, run.at);
  const [from, to] = span(across ? g.x : g.y, run.from, run.to);
  const high = side === "back" || side === "right";
  const lanes = across ? g.rows : g.cols;
  return {
    at: high ? far : near,
    from,
    to,
    depth: far - near,
    outer: run.at === (high ? lanes - 1 : 0),
  };
}

/** How far a scoop reaches into its compartment, and how high it goes. */
function scoopSize(d: Design, m: BinSize, outer: boolean, depth: number) {
  // At the outer wall the scoop ends under the lip's edge, not behind it.
  const lead = outer ? m.rim - d.wall : 0;
  const r = Math.min(d.scoopRadius, depth - lead - 1, m.dividers - m.floor - 0.5);
  return { lead, r };
}

/** The scoops along the front of every compartment, as what is left standing. */
function scoops(s: Shapes, d: Design, m: BinSize, g: Grid): Manifold[] {
  return runs(g, "front").flatMap((run) => {
    const p = runPlace(g, "front", run);
    const { lead, r } = scoopSize(d, m, p.outer, p.depth);
    const top = p.outer ? m.roof : m.dividers;
    if (r <= 0.5) return [];
    const profile: Vec2[] = [
      [-OVER, m.floor - OVER],
      [lead + r, m.floor - OVER],
      ...scoopArc(r, lead, m.floor),
      ...(lead > 0 ? [[lead, top] as Vec2] : []),
      [-OVER, lead > 0 ? top : m.floor + r],
    ];
    return [s.along("front", p.at, p.from - OVER, p.to + OVER, profile)];
  });
}

interface Label {
  ledge: Manifold;
  surface: Surface;
  /** The width of the plate that goes into its socket; 0 when none fits. */
  plate: number;
  /** How far that moves from where it is printed into the socket. */
  seat: readonly [x: number, y: number, z: number];
}

function labels(s: Shapes, d: Design, m: BinSize, g: Grid): Label[] {
  // What stands on a ledge stays below the lip and the bin above.
  const raised = Math.max(
    d.labelText !== "" && d.labelStyle !== "engraved" && d.labelStyle !== "inlay" ? TEXT_HEIGHT : 0,
    ...d.marks
      .filter((k) => k.on === "ledge" && (k.style === "raised" || k.style === "part"))
      .map((k) => k.deep),
  );
  return runs(g, "back").flatMap((run) => {
    const p = runPlace(g, "back", run);
    if (d.labelRows === "back" && !p.outer) return [];
    const lead = p.outer ? m.rim - d.wall : 0;
    const top = (p.outer ? m.roof : m.dividers) - raised;
    const room = p.to - p.from;
    // A plate comes in from above, between the thicker upper edges of the walls.
    const free = room - 2 * lead - 2 * d.platePlay;
    const plate =
      d.labelStyle === "plate" && lead + SOCKET_LEDGE.deep <= p.depth * 0.8
        ? plateFor(d.label === "full" ? free : Math.min(free, Math.max(d.labelWidth, 36)))
        : 0;
    const least = plate > 0 ? SOCKET_LEDGE.deep : 0;
    const deep = Math.min(lead + Math.max(least, d.labelDepth), p.depth * 0.8);
    const wide =
      d.label === "full"
        ? room
        : Math.min(room, Math.max(d.labelWidth, plate > 0 ? plate + 2 * lead + 3 : 0));
    const from =
      d.label === "right"
        ? p.to - wide
        : d.label === "center"
          ? (p.from + p.to - wide) / 2
          : p.from;
    const side = Math.max(1.5, m.rim - d.wall);
    const ends = (at: number, edge: number, by: number) =>
      Math.abs(at - edge) < 1e-6 ? at + by : at;
    const ledge = s.along(
      "back",
      p.at,
      ends(from, p.from, -OVER),
      ends(from + wide, p.to, OVER),
      ledgeProfile(deep, top, plate > 0 ? SOCKET_LEDGE.thick : LEDGE),
    );
    // It stays clear of the walls' upper edges.
    const half = plate / 2 + d.platePlay + lead;
    const middle = Math.min(p.to - half, Math.max(p.from + half, from + wide / 2));
    return [
      {
        ledge:
          plate > 0
            ? ledge.subtract(
                plateSocket(s, d, {
                  wide: plate,
                  middle,
                  back: p.at - lead,
                  front: p.at - deep,
                  top,
                }),
              )
            : ledge,
        plate,
        seat: plateSeat(d, plate, middle, p.at - lead, top),
        surface: {
          area: {
            x0: from + side,
            x1: from + wide - side,
            y0: p.at - deep + 1.25,
            y1: p.at - lead - 1.25,
          },
          deepest: LEDGE - KEPT,
          highest: raised,
          put: (solid) => solid.translate([0, 0, top]),
        },
      },
    ];
  });
}

/** How deep something may go into a floor or wall this thick: all but `KEPT`, or half of it if that is more. */
export const deepestIn = (thick: number) => Math.max(thick / 2, thick - KEPT);

/** The free floor of each compartment, none where something takes all of it. */
function floors(d: Design, m: BinSize, g: Grid): (Surface | undefined)[] {
  if (!hasFloor(d)) return [];
  const slotted = applies("insertSlots", d) ? slotPlaces(d, m) : [];
  return compartmentBlocks(g).map((block) => {
    const b = inset(boxOf(g, block), Math.max(m.rim - d.wall, d.floorEdge) + MARK_MARGIN);
    if (d.scoop) {
      const [near, far] = span(g.y, block.r0, block.r0);
      const { lead, r } = scoopSize(d, m, block.r0 === 0, far - near);
      if (r > 0.5) b.y0 = Math.max(b.y0, near + lead + r + MARK_MARGIN);
    }
    const first = slotted[0];
    if (first !== undefined) {
      // In front of the first removable divider, which stands on the floor, and between the posts.
      b.x0 += SLOT_GRIP;
      b.x1 -= SLOT_GRIP;
      b.y1 = Math.min(b.y1, first - d.insertThickness / 2 - SLOT_PLAY - 0.5);
    }
    if (b.x1 - b.x0 < 1 || b.y1 - b.y0 < 1) return undefined;
    return {
      area: b,
      deepest: deepestIn(d.floor),
      highest: Math.max(0.1, m.roof - m.floor - 1),
      put: (solid) => solid.translate([0, 0, m.floor]),
    };
  });
}

/** A wall is read from outside: there the back and the left one run the other way. */
export const fromInside = (side: Side, b: Box2): Box2 =>
  side === "back" || side === "left" ? { ...b, x0: -b.x1, x1: -b.x0 } : b;

/** The free outside of a wall, as it is seen from there. */
function wallSurface(
  s: Shapes,
  d: Design,
  m: BinSize,
  side: Side,
  handle?: Box2,
): Surface | undefined {
  const w = wallOf(m.outer, side);
  const half = (w.to - w.from) / 2 - BIN_RADIUS - 1;
  const cut =
    d.interior === "compartments" ? (cutout(d, m, side) ?? gripBox(d, m, side)) : undefined;
  const area = {
    x0: -half,
    x1: half,
    y0: (d.base === "flat" ? FLAT_BEVEL : FOOT_HEIGHT) + 1,
    y1: Math.min(m.body - 0.5, m.roof - 0.5, cut ? cut.y0 - 1 : Infinity),
  };
  if (side === "front" && handle) {
    // The wider side of the handle.
    if (handle.x0 - area.x0 >= area.x1 - handle.x1 - 1e-6) area.x1 = handle.x0 - MARK_MARGIN;
    else area.x0 = handle.x1 + MARK_MARGIN;
  }
  if (area.x1 - area.x0 < 1 || area.y1 - area.y0 < 1) return undefined;
  return {
    area,
    deepest: deepestIn(d.wall),
    highest: WALL_RAISED,
    put: (solid) => s.outside(side, w.at, solid),
  };
}

/** The room inside a bin with compartments, and its label ledges. */
function compartments(
  s: Shapes,
  d: Design,
  m: BinSize,
  g: Grid,
  regions: Region[],
): { room: Manifold; ledges: Label[]; own: Manifold[] } {
  const standing: Manifold[] = d.scoop ? scoops(s, d, m, g) : [];
  /** Where the dividers end and the room is one. */
  const open = Math.max(m.floor, m.dividers);
  const named = (name: string, solid: Manifold) => {
    const { min, max } = solid.boundingBox();
    regions.push(boxAround(name, min, max));
  };
  d.elements.forEach((e, i) => {
    regions.push(elementRegion(e, roomOf(d), m.floor, open, `element:${i}`));
  });
  for (const { name, upright, at, from, to, stands } of dividers(g)) {
    const [low, high] = [at - d.dividerThickness / 2, at + d.dividerThickness / 2];
    const box = upright
      ? { x0: low, x1: high, y0: from, y1: to }
      : { x0: from, x1: to, y0: low, y1: high };
    if (stands) regions.push(standingOn(`divider:${name}`, box, m.floor, m.dividers));
  }
  for (const scoop of standing) named("scoop", scoop);
  // Down through hollow feet, too.
  const own = d.elements.map((e) => elementSolid(s, e, inset(roomOf(d), -OVER), m.floor, open, -2));
  standing.push(...own);
  const ledges = d.label === "none" ? [] : labels(s, d, m, g);
  for (const { ledge } of ledges) named("label", ledge);
  standing.push(...ledges.map((l) => l.ledge));
  const removable = applies("insertSlots", d) ? slots(s, d, m) : { posts: [], grooves: [] };
  standing.push(...removable.posts);

  let room = s.cut(s.union(blocks(g).map((b) => hollow(s, d, m, boxOf(g, b)))), standing);
  if (d.base === "lite" || d.base === "riser") {
    // The feet are hollow too; the dividers go down into them.
    const shell = shellOf(d);
    const up = m.floor + OVER;
    const feet = feetOf(d).map((f) =>
      d.base === "lite"
        ? footHollow(s, f, shell, up)
        : s.slab(inset(f, insetAt(FOOT, 0) + shell), BIN_RADIUS, -OVER, up),
    );
    const cells = blocks(g).map((b) => s.box(boxOf(g, b), -1, up));
    room = room.add(s.cut(s.union(feet).intersect(s.union(cells)), own));
  }
  // The walls and the lip bound the room; above the dividers it is one.
  const low = Math.min(m.floor, 0) - 1;
  const last = m.inside.at(-1)?.z ?? m.top;
  const bound = (from: number) => s.loft(m.outer, BIN_RADIUS, clipRings(m.inside, from, last));
  room = room.intersect(bound(low));
  const above = Math.min(open, last - OVER);
  // What stands at the outer walls reaches higher than a lowered divider.
  return {
    room: s.union([room, s.cut(bound(above), standing), ...removable.grooves]),
    ledges,
    own,
  };
}

/** The plates for the sockets on the ledges, each with its word. */
function labelPlates(s: Shapes, d: Design, ledges: readonly Label[], out: Decor): Part[] {
  const words = labelWords(d.labelText);
  if (ledges.some((l) => l.plate === 0))
    out.notes.push(
      "A label plate does not fit everywhere: it takes 37 mm of free width and a compartment 21 mm deep.",
    );
  if (ledges.some((l) => l.plate > 0)) noteMissing(out, d.labelText, d.labelFont);
  return ledges.flatMap(({ plate, seat: [x, y, z] }, i) =>
    plate > 0
      ? labelPlate(s, d, plate, words[i] ?? "", `label-plate-${i + 1}`).map((p) => ({
          ...p,
          ...(d.lid !== "none" && { home: p.solid.translate([x, y, z]) }),
        }))
      : [],
  );
}

/** The words of the label text on the ledges. */
function labelTexts(s: Shapes, d: Design, ledges: readonly Label[], out: Decor): void {
  const words = labelWords(d.labelText);
  const style = d.labelStyle === "plate" ? "raised" : d.labelStyle;
  if (ledges.length > 0) noteMissing(out, d.labelText, d.labelFont);
  ledges.forEach(({ surface }, i) => {
    const art = textArt(words[i] ?? "", d.labelFont);
    const at = art && place(art, surface.area, { size: Infinity, x: 0, y: 0, turn: 0 });
    if (!at) return;
    const plain = {
      deep: TEXT_HEIGHT,
      grow: 0,
      outline: 0,
      mirror: false,
      colour: "",
      filament: d.labelFilament,
    };
    decorate(s, out, surface, art, at, { ...plain, style }, "label");
  });
}

/** Where the removable dividers stand, front to back. */
function slotPlaces(d: Design, m: BinSize): number[] {
  const from = m.outer.y0 + m.rim;
  const to = m.outer.y1 - m.rim;
  const wide = d.insertThickness + SLOT_PLAY + 2 * SLOT_BAR;
  const count = Math.min(d.insertSlots, Math.floor((to - from) / (wide + 1)));
  return Array.from({ length: count }, (_, i) => from + ((i + 1) * (to - from)) / (count + 1));
}

/** The posts on the side walls that hold the removable dividers, and the grooves in them. */
function slots(s: Shapes, d: Design, m: BinSize): { posts: Manifold[]; grooves: Manifold[] } {
  const groove = d.insertThickness + SLOT_PLAY;
  const start = m.rim - d.wall;
  const bars = (width: number, from: number, to: number, low: number) =>
    slotPlaces(d, m).flatMap((y) =>
      (["left", "right"] as const).map((side) =>
        s.along(side, wallOf(inset(m.outer, d.wall), side).at, y - width / 2, y + width / 2, [
          [from, low],
          [to, low],
          [to, m.roof],
          [from, m.roof],
        ]),
      ),
    );
  return {
    posts: bars(groove + 2 * SLOT_BAR, -OVER, start + SLOT_GRIP, m.floor - OVER),
    grooves: bars(groove, start, start + SLOT_GRIP + OVER, m.floor),
  };
}

/** A pattern that does not go through leaves some of the wall. */
const patternDepth = (d: Design) => Math.min(d.patternDepth, d.wall - 0.2);

/** The openings of the outer walls and the dividers. */
function wallOpenings(
  s: Shapes,
  d: Design,
  m: BinSize,
  g: Grid,
  marked: (side: Side) => Box2[],
  notes: string[],
): Manifold[] {
  const cuts: Manifold[] = [];
  const o = optionsOf(d);
  const on = {
    front: d.patternFront,
    back: d.patternBack,
    left: d.patternLeft,
    right: d.patternRight,
  };
  const low = m.floor + d.patternBorder;
  const [near, far] = span(g.y, 0, 0);
  const scoop = d.scoop ? Math.max(0, scoopSize(d, m, true, far - near).r) : 0;
  if (d.wallPattern !== "none") {
    const bare: Side[] = [];
    for (const side of SIDES) {
      // Above a scoop the front wall is as thick as its upper edge.
      const through = (side === "front" && scoop > 0 ? m.rim : d.wall) + OVER;
      const deep = d.patternDepth > 0 ? patternDepth(d) : through;
      if (!on[side] || deep <= 0) continue;
      const w = wallOf(m.outer, side);
      const area: Box2 = {
        x0: w.from + BIN_RADIUS + d.patternBorder / 2,
        x1: w.to - BIN_RADIUS - d.patternBorder / 2,
        y0: low + (side === "front" ? scoop : 0),
        y1: m.rimFrom - d.patternBorder,
      };
      const cut = cutout(d, m, side) ?? gripBox(d, m, side);
      const avoid = [...marked(side), ...(cut ? [cut] : [])].map((b) => inset(b, -d.patternRib));
      const holes = openings(d.wallPattern, area, { ...o, avoid });
      if (holes.length === 0) {
        bare.push(side);
        continue;
      }
      const pins = s
        .section(holes)
        .extrude(deep + OVER)
        .translate([0, 0, -OVER]);
      cuts.push(s.against(side, w.at, pins));
    }
    if (bare.length > 0)
      notes.push(
        `No wall pattern on this side: ${bare.join(", ")}. Its openings do not fit there, or there would be too many. Change their size.`,
      );
  }
  if (!applies("cutDividers", d)) return cuts;
  const thick = d.dividerThickness + 2 * OVER;
  const high = m.dividers;
  for (const { upright, at: middle, from, to, stands } of dividers(g)) {
    if (!stands) continue;
    const side = upright ? "left" : "front";
    const at = middle - thick / 2;
    const finger = d.cutDividers ? fingerBox(d, m, from, to, high) : undefined;
    if (finger) cuts.push(s.against(side, at, fingerHole(s, finger, m.top).extrude(thick)));
    if (d.wallPattern === "none" || !d.patternDividers) continue;
    const area = {
      x0: from + d.patternBorder,
      x1: to - d.patternBorder,
      y0: low,
      y1: high - d.patternBorder,
    };
    const holes = openings(d.wallPattern, area, {
      ...o,
      avoid: finger ? [inset(finger, -d.patternRib)] : [],
    });
    if (holes.length > 0) cuts.push(s.against(side, at, s.section(holes).extrude(thick)));
  }
  return cuts;
}

/** The finger cutout between two ends of a wall, as a rectangle along it and up. */
function fingerBox(d: Design, m: BinSize, from: number, to: number, high: number): Box2 {
  const half = ((to - from) * d.cutWidth) / 200;
  const middle = (from + to) / 2;
  return {
    x0: middle - half,
    x1: middle + half,
    y0: high - ((high - m.floor) * d.cutDepth) / 100,
    y1: high,
  };
}

function cutout(d: Design, m: BinSize, side: Side): Box2 | undefined {
  const on = { front: d.cutFront, back: d.cutBack, left: d.cutLeft, right: d.cutRight };
  if (!on[side]) return undefined;
  const w = wallOf(inset(m.outer, BIN_RADIUS), side);
  return fingerBox(d, m, w.from, w.to, m.roof);
}

/** The hole to lift the bin by, along its wall and up; undefined where there is none. */
function gripBox(d: Design, m: BinSize, side: Side): Box2 | undefined {
  const on = { front: d.gripFront, back: d.gripBack, left: d.gripLeft, right: d.gripRight };
  if (d.kind !== "bin" || !on[side] || cutout(d, m, side)) return undefined;
  // A ledge or a scoop behind it would leave no room for the fingers.
  if ((side === "back" && d.label !== "none") || (side === "front" && d.scoop)) return undefined;
  const w = wallOf(m.outer, side);
  const half = Math.min(d.gripWidth, w.to - w.from - 2 * BIN_RADIUS - 6) / 2;
  const top = m.rimFrom - 2;
  const high = Math.min(d.gripHeight, top - m.floor - d.floorEdge - 2);
  if (high < 8 || half < high / 2) return undefined;
  const middle = (w.from + w.to) / 2;
  return { x0: middle - half, x1: middle + half, y0: top - high, y1: top };
}

/** The outline of a cutout: round at the bottom, open at the top. */
function fingerHole(s: Shapes, b: Box2, top: number) {
  const r = Math.min(10, (b.x1 - b.x0) / 2.1, (b.y1 - b.y0) / 1.1);
  return s.k.CrossSection.square([b.x1 - b.x0 - 2 * r, top + 20 - b.y0])
    .translate([b.x0 + r, b.y0 + r])
    .offset(r, "Round", 2, 48);
}

/** A hole in the middle of every grid unit, moved off the dividers. */
function drainage(s: Shapes, d: Design, m: BinSize, g: Grid): Manifold[] {
  const r = d.drainSize / 2;
  const clear = r + d.dividerThickness / 2 + 0.4;
  const off = (at: number, lines: readonly number[]) => {
    const line = lines.find((l) => Math.abs(l - at) < clear);
    return line === undefined ? at : line + (at < line ? -clear : clear);
  };
  const { x, y } = unitsOf(d);
  return x.flatMap((u) =>
    y.map((v) =>
      s.cylinder(
        off(u.from + u.size / 2, g.x.lines),
        off(v.from + v.size / 2, g.y.lines),
        -1,
        m.floor + 1,
        r,
      ),
    ),
  );
}

/** The openings through the floor. */
function floorOpenings(
  s: Shapes,
  d: Design,
  m: BinSize,
  g: Grid,
  marked: readonly Box2[],
): Manifold[] {
  const clear = holeRadius(d) + 1;
  const holes = hasHoles(d) ? holePlaces(d) : [];
  const avoid = holes.map(([x, y]) => ({
    x0: x - clear,
    x1: x + clear,
    y0: y - clear,
    y1: y + clear,
  }));
  if (hasThread(d)) {
    avoid.push(
      ...feetOf(d).map((f) => {
        const [x, y] = [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2];
        return { x0: x - 9, x1: x + 9, y0: y - 9, y1: y + 9 };
      }),
    );
  }
  // The floor stays closed around texts and pictures.
  avoid.push(...marked.map((b) => inset(b, -1)));
  // Nothing goes through a divider.
  const half = d.dividerThickness / 2;
  avoid.push(
    ...g.x.lines.map((x) => ({ x0: x - half, x1: x + half, y0: m.outer.y0, y1: m.outer.y1 })),
  );
  avoid.push(
    ...g.y.lines.map((y) => ({ y0: y - half, y1: y + half, x0: m.outer.x0, x1: m.outer.x1 })),
  );
  const area = insetAt(FOOT, 0) + shellOf(d);
  const places =
    d.base === "flat" ? [inset(m.outer, d.wall + 2)] : feetOf(d).map((f) => inset(f, area));
  const o = { ...optionsOf(d), avoid };
  return places.flatMap((b) => {
    const cells = openings(d.floorPattern, b, o);
    const up = m.floor + (d.base === "lite" ? 0 : d.floorEdge);
    return cells.length === 0
      ? []
      : [
          s
            .section(cells)
            .extrude(up + 1)
            .translate([0, 0, -1]),
        ];
  });
}

/** More holes than this in a holder would keep the page busy for too long. */
const MOST_HOLES = 6000;

/** How wide the hole of an item is, and how long; a hexagon's corners reach further than its flats. */
export function holeMeasures(d: Design): { across: number; long: number } {
  const wide = d.holeSize + d.holeClearance;
  const long = (d.holeShape === "rectangle" ? d.holeLength : d.holeSize) + d.holeClearance;
  return { across: d.holeShape === "hexagon" ? (wide * 2) / Math.sqrt(3) : wide, long };
}

/** The outline of an item's hole around 0, 0. */
export function holeSection(s: Shapes, d: Design): CrossSection {
  const { across, long } = holeMeasures(d);
  return d.holeShape === "rectangle"
    ? s.k.CrossSection.square([across, long], true)
    : s.k.CrossSection.circle(across / 2, d.holeShape === "circle" ? roundness(across / 2) : 6);
}

/** Where a filled inside ends. */
const fillTop = (d: Design, m: BinSize) => Math.max(m.floor, m.roof - d.fillDrop);

/** How many holes there are each way, how deep they go and how wide their bevel is. */
function holeRoom(d: Design, m: BinSize) {
  const b = inset(m.outer, m.rim);
  const { across, long } = holeMeasures(d);
  const fit = (room: number, size: number, wanted: number) => {
    const most = Math.max(0, Math.floor((room + d.holeSpacing + 1e-6) / (size + d.holeSpacing)));
    return wanted === 0 ? most : Math.min(most, wanted);
  };
  const nx = fit(b.x1 - b.x0, across, d.holeColumns);
  const ny = fit(b.y1 - b.y0, long, d.holeRows);
  const deep = Math.min(
    d.holeDepth,
    fillTop(d, m) - (d.base === "flat" ? 0 : FOOT_HEIGHT) - HOLE_FLOOR,
  );
  // Bevels stay apart at the top, where the cuts are widest: `copies` must not touch.
  const c = Math.max(0, Math.min(d.holeChamfer, deep, d.holeSpacing / 2 - 2 * OVER));
  return { nx, ny, deep, c };
}

/** The holes of an item holder. */
function itemHoles(s: Shapes, d: Design, m: BinSize, top: number, notes: string[]): Manifold[] {
  const { across, long } = holeMeasures(d);
  const { nx, ny, deep, c } = holeRoom(d, m);
  if (nx * ny === 0 || deep <= 0) {
    notes.push("Not one hole fits. Make the holes smaller or the bin larger.");
    return [];
  }
  if (nx * ny > MOST_HOLES) {
    notes.push(
      `There are no holes: ${nx * ny} are too many, ${MOST_HOLES} is the most. Make them larger or set how many you want.`,
    );
    return [];
  }
  const section = holeSection(s, d);
  const one = [section.extrude(deep + OVER).translate([0, 0, top - deep])];
  if (c > 0) {
    // Wider towards the top: the lower end is the hole itself.
    const grow = (c + OVER) / c;
    const widen: [number, number] = [
      (across + 2 * c * grow) / across,
      (long + 2 * c * grow) / long,
    ];
    one.push(section.extrude(c + OVER, 0, 0, widen).translate([0, 0, top - c]));
  }
  const cut = s.union(one);
  const stepX = across + d.holeSpacing;
  const stepY = long + d.holeSpacing;
  const places = Array.from({ length: nx * ny }, (_, i): Vec2 => [
    ((i % nx) - (nx - 1) / 2) * stepX,
    (Math.floor(i / nx) - (ny - 1) / 2) * stepY,
  ]);
  return [s.copies(cut, places)];
}

/** The sides of a circle that is nowhere more than 0.01 off, in fours. */
const roundness = (r: number) =>
  Math.min(64, Math.max(16, 4 * Math.ceil(Math.PI / Math.acos(1 - 0.01 / r) / 4)));

/** The user's own model, put where it is cut out of a solid bin. */
function placeCutter(d: Design, model: Manifold, top: number): Manifold {
  const turned = model.scale(d.cutterScale / 100).rotate([0, 0, d.cutterTurn]);
  const { min, max } = turned.boundingBox();
  return turned.translate([
    d.cutterX - (min[0] + max[0]) / 2,
    d.cutterY - (min[1] + max[1]) / 2,
    top - d.cutterSink - min[2],
  ]);
}

/** The groove of the sliding lid, or with `play` the lid itself. */
function slider(s: Shapes, d: Design, m: BinSize, play: number): Manifold {
  const reach = m.rim - GROOVE + play;
  const bevel = GROOVE;
  const z = m.roof;
  const b = { ...inset(m.outer, reach), y0: m.outer.y0 - 10 };
  return s.loft(b, 0.5, [
    { z, inset: 0 },
    { z: z + d.lidThickness - bevel - play, inset: 0 },
    { z: z + d.lidThickness - play, inset: bevel },
  ]);
}

function slidingLid(s: Shapes, d: Design, m: BinSize): Part {
  // Flush with the front, and rounded like it.
  const outline = s.slab(m.outer, BIN_RADIUS, m.roof - 1, m.body + 1);
  const lid = slider(s, d, m, d.lidClearance).intersect(outline);
  const top = m.roof + d.lidThickness - d.lidClearance;
  const grip = s.loft({ x0: -9, x1: 9, y0: m.outer.y0 + 5, y1: m.outer.y0 + 8 }, 1.5, [
    { z: top - 0.8, inset: 0 },
    { z: top + OVER, inset: -0.4 },
  ]);
  const solid = lid.subtract(grip);
  return { name: "lid", solid, home: solid };
}

function looseDividers(s: Shapes, d: Design, m: BinSize): Part[] {
  const wide = m.outer.x1 - m.outer.x0 - 2 * m.rim - SLOT_PLAY;
  const high = m.roof - m.floor - SLOT_PLAY;
  const places = slotPlaces(d, m);
  if (places.length === 0 || high <= 0) return [];
  return Array.from({ length: d.insertCount }, (_, i): Part => {
    const solid = s.box(centred(wide, high), 0, d.insertThickness);
    const y = places[i];
    // More of them than slots have no place in the bin.
    if (d.lid === "none" || y === undefined) return { name: `divider-${i + 1}`, solid };
    const home = solid
      .rotate([90, 0, 0])
      .translate([(m.outer.x0 + m.outer.x1) / 2, y + d.insertThickness / 2, m.floor + high / 2]);
    return { name: `divider-${i + 1}`, solid, home, homeGrew: [0, -1, 0] };
  });
}

/** What the places on the outside of a bin belong to. */
function shellRegions(d: Design, m: BinSize, handle?: Box2): Region[] {
  const { x0, x1, y0, y1 } = m.outer;
  const feet = d.base === "flat" ? 0 : FOOT_HEIGHT;
  const [w, out] = [d.wall + 0.05, WALL_RAISED];
  const wall = (name: Side, b: Box2) => standingOn(`wall:${name}`, b, feet, m.body);
  return [
    ...(handle ? [standingOn("handle", { ...m.outer, y0: y0 - 50, y1: y0 - 0.05 }, 0, m.top)] : []),
    ...(m.top > m.body ? [standingOn("lip", m.outer, m.body, m.top)] : []),
    ...(feet > 0 ? [standingOn("feet", m.outer, 0, feet - 0.05)] : []),
    wall("front", { x0, x1, y0: y0 - out, y1: y0 + w }),
    wall("back", { x0, x1, y0: y1 - w, y1: y1 + out }),
    wall("left", { x0: x0 - out, x1: x0 + w, y0, y1 }),
    wall("right", { x0: x1 - w, x1: x1 + out, y0, y1 }),
    // Its floor, or the block that is filled.
    standingOn(
      "inside",
      m.outer,
      feet,
      d.interior === "compartments" ? m.floor + d.floorEdge + 0.05 : m.body,
    ),
  ];
}

export function buildBin(
  s: Shapes,
  d: Design,
  {
    cutter,
    pictures = new Map(),
    handle,
    grid = false,
  }: Extras & {
    /** What stands on the front, as it is seen from there. */
    handle?: Box2;
    /** Its floor is a grid for bins: nothing can lie on it. */
    grid?: boolean;
  } = {},
): { parts: Part[]; decor: Decor; room?: Manifold } {
  const m = binSize(d);
  const decor = emptyDecor();
  const walls = Object.fromEntries(
    SIDES.map((side) => [side, wallSurface(s, d, m, side, handle)]),
  ) as Record<Side, Surface | undefined>;
  const cuts: Manifold[] = [];
  // Thousands of holes are cut by themselves: joining them to the other cuts would take as long again.
  const holes: Manifold[] = [];
  const extra: Part[] = [];
  const inside: Region[] = [];
  /** What is free in the compartments. */
  let free: Manifold | undefined;
  if (d.interior === "compartments") {
    const g = gridOf(d);
    const { room, ledges, own } = compartments(s, d, m, g, inside);
    cuts.push(room);
    free = room;
    const swapped = d.label !== "none" && d.labelStyle === "plate";
    if (swapped) extra.push(...labelPlates(s, d, ledges, decor));
    else if (d.label !== "none") labelTexts(s, d, ledges, decor);
    const floor = grid ? [] : floors(d, m, g);
    decorateAll(
      s,
      d,
      (on) =>
        on === "floor"
          ? floor
          : on === "ledge"
            ? ledges.map((l) => (swapped ? undefined : l.surface))
            : on in walls
              ? [walls[on as Side]]
              : [],
      pictures,
      decor,
    );
    const boxes = (surface: Surface | undefined) => (surface && decor.boxes.get(surface)) ?? [];
    if (d.wallPattern !== "none" || anyCut(d)) {
      const marked = (side: Side) =>
        [...boxes(walls[side]).map((b) => fromInside(side, b))].concat(
          side === "front" && handle ? [handle] : [],
        );
      cuts.push(...wallOpenings(s, d, m, g, marked, decor.notes));
    }
    for (const side of SIDES) {
      const cut = cutout(d, m, side);
      if (!cut) continue;
      const hole = fingerHole(s, cut, m.top)
        .extrude(m.rim + 2 * OVER)
        .translate([0, 0, -OVER]);
      cuts.push(s.against(side, wallOf(m.outer, side).at, hole));
    }
    for (const side of SIDES) {
      const grip = gripBox(d, m, side);
      if (grip) {
        const r = (grip.y1 - grip.y0) / 2;
        const hole = s
          .rect(inset(grip, r - 0.01))
          .offset(r - 0.01, "Round", 2, 48)
          .extrude(d.wall + 2 * OVER);
        cuts.push(s.against(side, wallOf(m.outer, side).at, hole.translate([0, 0, -OVER])));
      } else if (applies("gripFront", d) && d[`grip${CAPITAL[side]}`])
        decor.notes.push(
          `No handle hole on this side: ${side}. The wall is too low, or a cutout, scoop or label is in the way.`,
        );
    }
    if (applies("drain", d) && d.drain)
      cuts.push(...drainage(s, d, m, g).map((c) => s.cut(c, own)));
    if (applies("floorPattern", d) && d.floorPattern !== "none") {
      const open = floorOpenings(s, d, m, g, floor.flatMap(boxes));
      if (open.length === 0)
        decor.notes.push(
          "The floor has no pattern: its openings do not fit there, or there would be too many. Change their size.",
        );
      // Nor through what was put in by hand, and the floor below that stays closed.
      if (open.length > 0) cuts.push(s.cut(s.union(open), own));
    }
    if (applies("insertSlots", d) && d.insertSlots > 0) extra.push(...looseDividers(s, d, m));
  } else {
    const top = fillTop(d, m);
    const block: Surface = {
      area: inset(m.outer, m.rim + MARK_MARGIN),
      deepest: top - (d.base === "flat" ? 0 : FOOT_HEIGHT) - HOLE_FLOOR,
      highest: Math.max(0.1, m.roof - top),
      put: (solid) => solid.translate([0, 0, top]),
    };
    decorateAll(
      s,
      d,
      (on) => (on === "block" ? [block] : on in walls ? [walls[on as Side]] : []),
      pictures,
      decor,
    );
    const last = m.inside.at(-1)?.z ?? m.top;
    cuts.push(s.loft(m.outer, BIN_RADIUS, clipRings(m.inside, Math.min(top, last - OVER), last)));
    if (d.interior === "holes") holes.push(...itemHoles(s, d, m, top, decor.notes));
    else if (cutter) cuts.push(placeCutter(d, cutter, top));
  }
  cuts.push(...baseCuts(s, d, m.floor));
  if (d.lid === "sliding") {
    cuts.push(slider(s, d, m, 0));
    // The front lip goes where the lid comes out.
    const w = inset(m.outer, m.rim);
    cuts.push(
      s.box({ x0: w.x0, x1: w.x1, y0: m.outer.y0 - 1, y1: w.y0 + OVER }, m.roof, m.top + 1),
    );
    extra.push(slidingLid(s, d, m));
  }
  let bin = s.cut(body(s, d, m), [...cuts, ...decor.cuts]);
  const { raised } = decor;
  if (d.ears) {
    const b = d.base === "flat" ? m.outer : inset(m.outer, insetAt(FOOT, 0));
    raised.push(
      ...[b.x0, b.x1].flatMap((x) => [b.y0, b.y1].map((y) => s.cylinder(x, y, 0, 0.4, 8))),
    );
  }
  if (raised.length > 0) {
    const more = s.union(raised);
    bin = bin.add(more);
    free = free?.subtract(more);
  }
  // What stands there in a filament of its own takes up room just the same.
  if (decor.parts.length > 0) free = free?.subtract(s.union(decor.parts.map((p) => p.solid)));
  bin = s.cut(bin, holes);
  if (d.interior === "compartments" && d.elements.length > 0 && bin.decompose().length > 1)
    decor.notes.push("An element hangs in the air. Put it at a wall or make it longer.");
  /** What is in the bin, but no part of it. */
  const within = [...decor.parts.map((p) => p.solid), ...extra.flatMap((p) => p.home ?? [])];
  const held = { click: clickLid, magnetic: magnetLid, hinged: hingedLid }[d.lid as string];
  if (held) {
    const { bin: changed, lid, added, note } = held(s, d, m, bin, within);
    bin = changed;
    if (added) free = free?.subtract(added);
    extra.push(lid);
    if (note !== undefined) decor.notes.push(note);
  }
  const regions = [...decor.regions, ...inside, ...shellRegions(d, m, handle)];
  // Only a lid makes a difference between the parts as they are and put together.
  const shut = (p: Part): Part =>
    d.lid === "none" ? p : { ...p, home: p.solid, ...(p.regions && { homeRegions: p.regions }) };
  const parts: Part[] = [
    shut({ name: "bin", solid: bin, regions }),
    ...ownParts(s, decor).map((p) => shut({ ...p, regions: decor.regions })),
  ];
  parts.push(...extra);
  if (d.lid === "flat" || d.lid === "stackable") parts.push(dropInLid(s, d, m, bin, within));
  return { parts, decor, ...(free && { room: free }) };
}

/** What a bin has room for, in mm and mm³. */
export interface Inside {
  size: [wide: number, deep: number, high: number];
  volume: number;
  /** How many it is divided into. */
  compartments: number;
}

/**
 * The room in all compartments of a bin, up to the lip or the sliding lid; none for a block,
 * without a floor, or where the lid leaves no height above it. `room` is that of `buildBin`: cheaper than to cut a bin with thousands
 * of openings out of its outline.
 */
export function insideOfBin(d: Design, room: Manifold | undefined): Inside | undefined {
  if (!room || d.base === "riser") return undefined;
  const m = binSize(d);
  if (m.roof <= m.floor) return undefined;
  const { x0, x1, y0, y1 } = roomOf(d);
  return {
    size: [x1 - x0, y1 - y0, m.roof - m.floor],
    volume: room.trimByPlane([0, 0, -1], -m.roof).volume(),
    // Dividers that are lowered down to the floor divide nothing.
    compartments: m.dividers > m.floor ? compartmentBlocks(gridOf(d)).length : 1,
  };
}

/**
 * What is really used of the numbers that a bin may have no room for, by their settings. A
 * number is missing where it is not the same everywhere, or where it is not used at all.
 */
export function usedInBin(d: Design): Partial<Record<FieldKey, number>> {
  const m = binSize(d);
  const same = (all: number[]) =>
    all.every((v) => Math.abs(v - (all[0] ?? 0)) < 1e-6) ? all[0] : undefined;
  const used: Partial<Record<FieldKey, number | undefined>> = {};
  const holes = d.interior === "holes" ? holeRoom(d, m) : undefined;
  if (holes && holes.nx * holes.ny > 0 && holes.deep > 0) {
    used.holeColumns = holes.nx;
    used.holeRows = holes.ny;
    used.holeDepth = holes.deep;
    used.holeChamfer = holes.c;
  }
  if (d.interior !== "compartments") used.fillDrop = m.roof - fillTop(d, m);
  else {
    used.dividerDrop = Math.min(d.dividerDrop, m.roof - m.floor);
    if (applies("insertSlots", d)) used.insertSlots = slotPlaces(d, m).length;
    const g = gridOf(d);
    const places = runs(g, "front").map((run) => runPlace(g, "front", run));
    used.scoopRadius = same(places.map((p) => scoopSize(d, m, p.outer, p.depth).r));
  }
  if (d.patternDepth > 0 && d.wall > 0.2) used.patternDepth = patternDepth(d);
  const grips = SIDES.map((side) => gripBox(d, m, side)).filter((b) => b !== undefined);
  used.gripWidth = same(grips.map((b) => b.x1 - b.x0));
  used.gripHeight = same(grips.map((b) => b.y1 - b.y0));
  return Object.fromEntries(Object.entries(used).filter(([, v]) => v !== undefined));
}
