// Walls and joints in place of a whole bin. A joint has a foot that sits in a
// cell of a baseplate; the walls slide into it from above. So joints stand in
// the middles of cells, and walls run from middle to middle. Walls on feet of
// their own are in engine/footed.ts, those clamped to the rim in engine/rim.ts.

import { unitsAlong } from "./base.ts";
import { applies, byThemselves, hasFloors, onRim, type Design } from "./fields.ts";
import {
  capSolid,
  floorLevel,
  floorSolid,
  footedPieces,
  footedPlan,
  standingWall,
} from "./footed.ts";
import type { Part } from "./parts.ts";
import { openings, optionsOf } from "./patterns.ts";
import { standingOn, type Region } from "./regions.ts";
import { clampReach, clampTop } from "./rim.ts";
import { centred, type Box2, type Manifold, type Shapes, type Vec2 } from "./shapes.ts";
import { BIN_RADIUS, FOOT, FOOT_HEIGHT, GAP } from "./spec.ts";

/** How far a joint holds a wall, and how thick it is around it. */
const GRIP = 5;
const CHEEK = 1.6;
/**
 * Ribs up and down the sides of a slot press on the wall, which otherwise falls out: this far
 * out from the side, but never further into the wall than `press`.
 */
const RIB = { out: 0.2, press: 0.1, r: 0.6 };
/** Feet of two joints side by side leave this much between their arms. */
const APART = 1;
/** On the lines between cells: a wall beside the edge of its cells, with room for a cap outside. */
export const beside = (d: Design, outer: boolean) =>
  GAP / 2 + d.panel / 2 + (outer ? CHEEK + d.wallPlay : 0);
/** How far a wall clamped to the edge of the plate stands inside it. */
export const onEdge = (d: Design): number => beside(d, true);
/** More pieces than this are made once each. */
export const MOST_PIECES = 300;

/** A stretch of wall between two neighbouring joints. */
export interface Stretch {
  /** Its name in the design's `wallsTurned`; outer walls keep theirs when the size changes. */
  name: string;
  label: string;
  upright: boolean;
  /** Which row or column of joints it is on, and between which two. */
  line: number;
  lane: number;
  at: number;
  from: number;
  to: number;
  stands: boolean;
}

export const JOINTS = ["end", "straight", "L", "T", "cross"] as const;
export type Joint = (typeof JOINTS)[number];

export interface WallPlan {
  /** From joint to joint, in millimetres and in grid units. */
  step: number;
  units: number;
  /** The cells it takes. */
  cols: number;
  rows: number;
  /** Where the walls are, on both axes. */
  xs: number[];
  ys: number[];
  stretches: Stretch[];
  /** `turn` is how a joint stands there, in degrees. */
  joints: { kind: Joint; x: number; y: number; turn: number }[];
  /** Walls as one piece each, `count` stretches long. */
  walls: {
    count: number;
    upright: boolean;
    line: number;
    lane: number;
    at: number;
    from: number;
    to: number;
  }[];
}

const onLines = (d: Design) => onRim(d) || (d.wallStands === "feet" && d.wallsAt === "lines");

/** From one place for a joint or foot to the next, in grid units and in millimetres. */
const unitsPerStep = (d: Design) => 1 / Number(d.wallFeet);
export const stepOf = (d: Design): number => d.pitch * unitsPerStep(d);
/** How many whole steps a size in grid units has; at least one. */
export const stepsIn = (d: Design, size: number): number =>
  Math.max(1, Math.floor(size / unitsPerStep(d) + 1e-9));
/** The length of a spare wall in steps. */
export const spareSteps = (d: Design): number =>
  Math.max(1, Math.round(d.spareWallLength / unitsPerStep(d)));

/** What the name of a stretch says, see `Stretch`; `inner` when it is none of the outer walls. */
function readName(name: string) {
  const [, way = "", line = "", lane = ""] = /^([a-z])(\d+)\.(\d+)$/.exec(name) ?? [];
  const inner = way === "v" || way === "h";
  const upright = way === "l" || way === "r" || way === "v";
  return { way, inner, upright, line: Number(line), lane: Number(lane) };
}

/**
 * The names of the walls that were clicked, after a change of how or where walls
 * stand: on the lines there is one line more each way than in the middles.
 */
export function movedWalls(d: Design, after: Design): string[] {
  if (onLines(d) === onLines(after)) return [...d.wallsTurned];
  const { cols, rows } = wallPlan(d);
  const moved = d.wallsTurned.flatMap((name) => {
    const { way, inner, upright, line, lane } = readName(name);
    const [across, along] = upright ? [cols, rows] : [rows, cols];
    if (onLines(after)) {
      // The last piece reaches on to the edge.
      const lanes = lane === along - 2 ? [lane, lane + 1] : [lane];
      return lanes.map((n) => `${way}${line}.${n}`);
    }
    const near = inner ? Math.min(line, across - 2) : line;
    return near < (inner ? 1 : 0) || along < 2
      ? []
      : [`${way}${near}.${Math.min(lane, along - 2)}`];
  });
  return [...new Set(moved)];
}

/** The same after a change between the full and the half grid, where each piece is two of the other. */
function regridded(names: readonly string[], d: Design, after: Design): string[] {
  const finer = Number(after.wallFeet) > Number(d.wallFeet);
  const lines = onLines(after);
  const moved = names.flatMap((name) => {
    const { way, inner, upright, line, lane } = readName(name);
    const [across, along] = upright ? [d.width, d.depth] : [d.depth, d.width];
    if (finer) {
      const lanes = [2 * lane, 2 * lane + 1];
      // From the middle of the last cell there is half a cell more to the outer wall.
      if (!lines && lane === stepsIn(d, along) - 2) lanes.push(2 * lane + 2);
      return lanes.map((n) => `${way}${2 * line}.${n}`);
    }
    const [lastLine, lastLane] = [stepsIn(after, across), stepsIn(after, along)].map(
      (n) => n - (lines ? 1 : 2),
    ) as [number, number];
    if (lastLane < 0 || (inner && lastLine < 1)) return [];
    const near = inner ? Math.min(lastLine, Math.max(1, Math.floor(line / 2))) : 0;
    return [`${way}${near}.${Math.min(lastLane, Math.floor(lane / 2))}`];
  });
  return [...new Set(moved)];
}

/** What was clicked in the drawings, for the same places after a change of how or where walls stand. */
export function movedLayout(d: Design, after: Design): Pick<Design, "wallsTurned" | "floorsOut"> {
  const wallsTurned = movedWalls(d, after);
  if (d.wallFeet === after.wallFeet) return { wallsTurned, floorsOut: d.floorsOut };
  const finer = Number(after.wallFeet) > Number(d.wallFeet);
  const floorsOut = d.floorsOut.flatMap((name) => {
    const [c = 0, r = 0] = name.split(".").map(Number);
    if (!finer) return [`${Math.floor(c / 2)}.${Math.floor(r / 2)}`];
    return [0, 1].flatMap((x) => [0, 1].map((y) => `${2 * c + x}.${2 * r + y}`));
  });
  return {
    wallsTurned: regridded(wallsTurned, d, after),
    floorsOut: [...new Set(floorsOut)],
  };
}

/**
 * The same walls and floors on the other grid, for an area that got it from its place and not
 * from the user: what stands on the lines goes on standing, and no compartment is divided.
 * Undefined where the full grid has no place for what stands. In the middles of cells the other
 * grid has no such places, so there it is as when the user changes it.
 */
export function keptLayout(
  d: Design,
  after: Design,
): Pick<Design, "wallsTurned" | "floorsOut"> | undefined {
  if (d.wallFeet === after.wallFeet) return { wallsTurned: d.wallsTurned, floorsOut: d.floorsOut };
  if (!onLines(d)) return movedLayout(d, after);
  const finer = Number(after.wallFeet) > Number(d.wallFeet);
  const now = wallPlan(d);
  const [cols, rows] = [now.cols, now.rows];
  /** The outer walls keep their side, also where the size has half a cell more by now. */
  const key = (s: Stretch, line: number, lane: number) =>
    `${readName(s.name).inner ? (s.upright ? "v" : "h") : s.name.charAt(0)} ${line} ${lane}`;
  const standing = new Set(
    now.stretches
      .filter((s) => s.stands)
      .map((s) => key(s, readName(s.name).inner ? s.line : 0, s.lane)),
  );
  // A line between those of the full grid.
  if (!finer && now.stretches.some((s) => s.stands && readName(s.name).inner && s.line % 2 === 1))
    return undefined;
  const wallsTurned: string[] = [];
  for (const s of wallPlan({ ...after, wallsTurned: [], floorsOut: [] }).stretches) {
    const { inner } = readName(s.name);
    const [across, along] = s.upright ? [cols, rows] : [rows, cols];
    let stands: boolean;
    if (finer) {
      const [line, lane] = [inner ? s.line / 2 : 0, Math.floor(s.lane / 2)];
      // Half a cell that came with the size begins as all others do.
      const added = line >= across || lane >= along;
      stands =
        s.line % 2 === 1 && inner ? false : added ? s.stands : standing.has(key(s, line, lane));
    } else {
      const line = inner ? s.line * 2 : 0;
      const [first, second] = [0, 1].map((n) => standing.has(key(s, line, s.lane * 2 + n)));
      if (first !== second) return undefined;
      stands = first === true;
    }
    if (stands !== s.stands) wallsTurned.push(s.name);
  }
  if (finer) return { wallsTurned, floorsOut: movedLayout(d, after).floorsOut };
  const out = new Set(d.floorsOut);
  const floorsOut = new Set<string>();
  for (let c = 0; c < now.cols; c += 2)
    for (let r = 0; r < now.rows; r += 2) {
      const parts = [0, 1].flatMap((x) => [0, 1].map((y) => out.has(`${c + x}.${r + y}`)));
      if (parts.every(Boolean)) floorsOut.add(`${c / 2}.${r / 2}`);
      else if (parts.some(Boolean)) return undefined;
    }
  return { wallsTurned, floorsOut: [...floorsOut] };
}

/**
 * What was clicked, once an area on the half grid grew, by so many steps to the left and to the
 * front among others: where every wall stands at first, the new part is divided like the one
 * before, so into whole cells and not into half ones.
 */
export function grownLayout(d: Design, after: Design, left = 0, front = 0): string[] {
  const halves = [d, after].every((x) => x.wallFeet === "2" && onLines(x));
  if (!halves || after.wallStart !== "all") return [...after.wallsTurned];
  const { cols, rows, stretches } = wallPlan(d);
  /** Where the compartments before began: on odd lines once half a cell came before them. */
  const odd = (upright: boolean): number => {
    const lines = stretches.filter(
      (s) => s.stands && s.upright === upright && readName(s.name).inner,
    );
    const off = lines.filter((s) => s.line % 2 === 1).length;
    return off > lines.length / 2 ? 1 : 0;
  };
  const first = { up: odd(true), across: odd(false) };
  const turned = new Set(after.wallsTurned);
  for (const s of wallPlan(after).stretches) {
    if (!s.stands || !readName(s.name).inner) continue;
    const [line, lane] = s.upright
      ? [s.line - left, s.lane - front]
      : [s.line - front, s.lane - left];
    const [across, along] = s.upright ? [cols, rows] : [rows, cols];
    if (line > 0 && line < across && lane >= 0 && lane < along) continue;
    if (Math.abs(line % 2) === (s.upright ? first.up : first.across)) continue;
    if (turned.has(s.name)) turned.delete(s.name);
    else turned.add(s.name);
  }
  return [...turned];
}

/**
 * The same places after the left and front edges of the area moved: it has so many steps more
 * there than before, or fewer below 0.
 */
export function shiftedLayout(
  d: Design,
  left: number,
  front: number,
): Pick<Design, "wallsTurned" | "floorsOut"> {
  const wallsTurned = d.wallsTurned.flatMap((name) => {
    const { way, inner, upright, line, lane } = readName(name);
    const [across, along] = upright ? [left, front] : [front, left];
    const to = { line: inner ? line + across : line, lane: lane + along };
    return to.lane < 0 || (inner && to.line < 1) ? [] : [`${way}${to.line}.${to.lane}`];
  });
  const floorsOut = d.floorsOut.flatMap((name) => {
    const [c = 0, r = 0] = name.split(".").map(Number);
    return c + left < 0 || r + front < 0 ? [] : [`${c + left}.${r + front}`];
  });
  return { wallsTurned, floorsOut };
}

/** Where walls can cross, and where they end, along both sides of the cells they take. */
function crossings(d: Design): { cols: number; rows: number; xs: number[]; ys: number[] } {
  const step = stepOf(d);
  const [cols, rows] = [stepsIn(d, d.width), stepsIn(d, d.depth)];
  const places = (count: number) =>
    onLines(d)
      ? Array.from({ length: count + 1 }, (_, i) => {
          const edge = (i - count / 2) * step;
          if (onRim(d) && i > 0 && i < count) return edge;
          return i === count ? edge - beside(d, true) : edge + beside(d, i === 0);
        })
      : unitsAlong(count, step, false).map((u) => u.from + u.size / 2);
  return { cols, rows, xs: places(cols), ys: places(rows) };
}

export function wallPlan(d: Design): WallPlan {
  const units = unitsPerStep(d);
  const step = stepOf(d);
  const { cols, rows, xs, ys } = crossings(d);
  const turned = new Set(d.wallsTurned);

  const along = (upright: boolean): Stretch[][] => {
    const [lines, ends] = upright ? [xs, ys] : [ys, xs];
    const last = lines.length - 1;
    const [low, high, inner] = upright ? ["l", "r", "v"] : ["f", "b", "h"];
    const [lowName, highName] = upright ? ["Left", "Right"] : ["Front", "Back"];
    return lines.map((at, line) => {
      const outer = line === 0 || line === last;
      const side = line === 0 ? low : high;
      return ends.slice(1).map((to, lane) => {
        const name = outer ? `${side}0.${lane}` : `${inner}${line}.${lane}`;
        const where = outer
          ? `${line === 0 ? lowName : highName} wall`
          : upright
            ? `Wall right of column ${line}`
            : `Wall behind row ${line}`;
        const standard = d.wallStart === "all" || (d.wallStart === "outer" && outer);
        return {
          name,
          label: `${where}, piece ${lane + 1}`,
          upright,
          line,
          lane,
          at,
          from: ends[lane] ?? 0,
          to,
          stands: standard !== turned.has(name),
        };
      });
    });
  };
  const across = along(false);
  const up = along(true);

  /** Whether walls leave the joint of this column and row to the left, right, front and back. */
  const arms = (c: number, r: number) => {
    const has = (s: Stretch | undefined) => s?.stands === true;
    return {
      left: has(across[r]?.[c - 1]),
      right: has(across[r]?.[c]),
      front: has(up[c]?.[r - 1]),
      back: has(up[c]?.[r]),
    };
  };
  const kindAt = (c: number, r: number): Joint | undefined => {
    const a = arms(c, r);
    const n = [a.left, a.right, a.front, a.back].filter(Boolean).length;
    if (n === 2) return a.left === a.right ? "straight" : "L";
    return ([undefined, "end", undefined, "T", "cross"] as const)[n];
  };

  // A wall runs on until a joint has to be there, or until it is long enough.
  const longest = stepsIn(d, d.wallLongest);
  const walls: WallPlan["walls"] = [];
  const split = new Set<string>();
  for (const line of [...across, ...up]) {
    let run: Stretch[] = [];
    for (const s of line) {
      if (!s.stands) continue;
      run.push(s);
      const [c, r] = s.upright ? [s.line, s.lane + 1] : [s.lane + 1, s.line];
      const goesOn = kindAt(c, r) === "straight";
      if (goesOn && run.length < longest) continue;
      if (goesOn) split.add(`${c}.${r}`);
      const [first] = run;
      if (first)
        walls.push({
          count: run.length,
          upright: s.upright,
          line: s.line,
          lane: first.lane,
          at: s.at,
          from: first.from,
          to: s.to,
        });
      run = [];
    }
  }
  /** How often a joint of this kind is turned by a quarter for its arms to meet the walls. */
  const quarters = (c: number, r: number, kind: Joint): number => {
    const a = arms(c, r);
    const there = [a.right, a.back, a.left, a.front];
    return [0, 1, 2, 3].findIndex((q) => ARMS[kind].every((arm) => there[(arm + q) % 4]));
  };
  const joints = xs.flatMap((x, c) =>
    ys.flatMap((y, r) => {
      const kind = kindAt(c, r);
      if (kind === undefined || (kind === "straight" && !split.has(`${c}.${r}`))) return [];
      return [{ kind, x, y, turn: 90 * quarters(c, r, kind) }];
    }),
  );
  return { step, units, cols, rows, xs, ys, stretches: [...across, ...up].flat(), joints, walls };
}

/** How many joints or caps of each kind have to be made: those that stand, and the spare ones. */
export function kindsOf(d: Design, standing: readonly { kind: Joint }[]): [Joint, number][] {
  const spare: Record<Joint, number> = {
    end: applies("spareEnd", d) ? d.spareEnd : 0,
    straight: d.spareStraight,
    L: d.spareL,
    T: d.spareT,
    cross: d.spareCross,
  };
  return JOINTS.map((kind): [Joint, number] => [
    kind,
    standing.filter((j) => j.kind === kind).length + spare[kind],
  ]).filter(([, n]) => n > 0);
}

/** What has to be made, spare parts included: the joints by kind, the walls by length in units. */
export function pieces(d: Design): { joints: [Joint, number][]; walls: [number, number][] } {
  const { joints, walls, units } = wallPlan(d);
  const lengths = new Map<number, number>();
  const add = (length: number, n: number) => {
    if (n > 0) lengths.set(length, (lengths.get(length) ?? 0) + n);
  };
  for (const w of walls) add(w.count * units, 1);
  add(spareSteps(d) * units, d.spareWalls);
  return {
    joints: kindsOf(d, joints),
    walls: [...lengths].sort(([a], [b]) => a - b),
  };
}

export const pieceCount = (d: Design): number => {
  if (byThemselves(d)) {
    const { caps, walls, floors } = footedPieces(d);
    return [...caps.map(([, n]) => n), ...[...walls, ...floors].map((p) => p.count)].reduce(
      (sum, n) => sum + n,
      0,
    );
  }
  const { joints, walls } = pieces(d);
  return [...joints, ...walls].reduce((sum, [, n]) => sum + n, 0);
};

/**
 * Half the width of the slot in the arm of a joint or cap, half the width of
 * the arm, and how far it reaches from the middle. On the lines the outermost
 * crossings are closer to the next ones than a step.
 */
export function armOf(d: Design): { slot: number; half: number; reach: number } {
  const slot = d.panel / 2 + d.wallPlay;
  const half = slot + CHEEK;
  const { xs, ys } = crossings(d);
  const apart = [xs, ys].flatMap((all) => all.slice(1).map((at, i) => at - (all[i] ?? at)));
  const closest = Math.min(stepOf(d), ...apart);
  return { slot, half, reach: Math.min(half + GRIP, (closest - APART) / 2) };
}

/** Too little is left to hold a wall: the grid is too small for walls this thick. */
export const holdsWalls = (d: Design): boolean => {
  const { half, reach } = armOf(d);
  return reach - half >= 2;
};

/** Where the walls are free of everything below: the feet, the clamps, and the floors beside them. */
export function wallFrom(d: Design): number {
  if (!byThemselves(d)) return FOOT_HEIGHT;
  if (!onRim(d)) return floorLevel(d);
  return Math.max(clampTop(d), hasFloors(d) ? floorLevel(d) : 0);
}

export const wallTop = (d: Design): number =>
  Math.max(d.heightUnits * d.unitHeight, wallFrom(d) + (byThemselves(d) ? 4 : 2));

/** Where a joint of this kind has arms: right, back, left, front. */
export const ARMS: Record<Joint, readonly number[]> = {
  end: [0],
  straight: [0, 2],
  L: [0, 1],
  T: [0, 1, 2],
  cross: [0, 1, 2, 3],
};

/**
 * The ribs of a slot along x from `x0` to `x1`; at `open`, one of the ends of its height,
 * the wall comes in, so they begin there with a slope.
 */
export function slotRibs(
  s: Shapes,
  d: Design,
  [x0, x1]: Vec2,
  [z0, z1]: Vec2,
  open: "top" | "bottom",
): Manifold {
  const { slot } = armOf(d);
  const out = Math.min(RIB.out, d.wallPlay + RIB.press);
  const slope = Math.min(1.5, (z1 - z0) / 3);
  const thin = RIB.r - out;
  const [x, y] = [(x0 + x1) / 2, slot - out + RIB.r];
  const one =
    open === "top"
      ? s.cylinder(x, y, z0, z1 - slope, RIB.r).add(s.cylinder(x, y, z1 - slope, z1, RIB.r, thin))
      : s.cylinder(x, y, z0 + slope, z1, RIB.r).add(s.cylinder(x, y, z0, z0 + slope, thin, RIB.r));
  return one.add(one.mirror([0, 1, 0]));
}

/** A joint around 0, 0, standing like in the plate. */
export function jointSolid(s: Shapes, d: Design, kind: Joint): Manifold {
  const { slot, half, reach } = armOf(d);
  const top = wallTop(d);
  const size = stepOf(d) - GAP;
  const turnedTo = (b: Box2, quarter: number, z0: number, z1: number) =>
    s.box(b, z0, z1).rotate([0, 0, quarter * 90]);
  const solid = s.union([
    s.loft(centred(size, size), BIN_RADIUS, FOOT),
    ...ARMS[kind].map((q) =>
      turnedTo({ x0: -half, x1: reach, y0: -half, y1: half }, q, FOOT_HEIGHT, top),
    ),
  ]);
  const cut = s.cut(
    solid,
    ARMS[kind].map((q) =>
      turnedTo({ x0: half, x1: reach + 1, y0: -slot, y1: slot }, q, FOOT_HEIGHT, top + 1),
    ),
  );
  const ribs = slotRibs(s, d, [half, reach], [FOOT_HEIGHT - 0.1, top], "top");
  return s.union([cut, ...ARMS[kind].map((q) => ribs.rotate([0, 0, q * 90]))]);
}

/** A wall lying flat: its length along x from the middle, its height along y from 0. */
export function wallSolid(s: Shapes, d: Design, units: number): Manifold {
  const { half, reach } = armOf(d);
  const length = units * d.pitch - 2 * (half + d.wallPlay);
  const high = wallTop(d) - FOOT_HEIGHT;
  const b = { x0: -length / 2, x1: length / 2, y0: 0, y1: high };
  const wall = s.box(b, 0, d.panel);
  // What a joint holds stays closed.
  const held = reach - half + d.patternBorder;
  const holes = openings(
    d.wallPattern,
    { x0: b.x0 + held, x1: b.x1 - held, y0: d.patternBorder, y1: high - d.patternBorder },
    optionsOf(d),
  );
  if (holes.length === 0) return wall;
  return s.cut(wall, [
    s
      .section(holes)
      .extrude(d.panel + 2)
      .translate([0, 0, -1]),
  ]);
}

/** Every wall that stands, by its name in the drawing of the settings. */
function stretchRegions(d: Design): Region[] {
  // Feet and clamps are wider than the wall on them.
  const half = onRim(d) ? clampReach(d) : byThemselves(d) ? FOOT_REACH : d.panel / 2 + 0.05;
  const { stretches } = wallPlan(d);
  return stretches
    .filter((s) => s.stands)
    .map(({ name, upright, lane, at, from, to }) => {
      const across = [at - half, at + half] as const;
      // At the corners the clamps go around the outside.
      const last = !stretches.some((s) => s.upright === upright && s.lane > lane);
      const long = [from - (lane === 0 ? half : 0), to + (last ? half : 0)] as const;
      const [x, y] = upright ? [across, long] : [long, across];
      return standingOn(
        `stretch:${name}`,
        { x0: x[0], x1: x[1], y0: y[0], y1: y[1] },
        0,
        wallTop(d) + 1,
      );
    });
}
/** This much of the feet beside a wall means the wall. */
const FOOT_REACH = 5;

export function buildWalls(s: Shapes, d: Design): Part[] {
  const total = pieceCount(d);
  if (total === 0) throw new Error("No wall stands. Click one in the drawing.");
  if (!holdsWalls(d))
    throw new Error("The walls are too thick for joints this close. Make them thinner.");
  const once = d.eachOnce || total > MOST_PIECES;
  /** `homes` are where they stand, as many as are not spare. */
  const times = (name: string, n: number, solid: Manifold, homes: readonly Manifold[]): Part[] => {
    if (once) {
      const home = homes.length > 0 && total <= MOST_PIECES ? { home: s.union(homes) } : {};
      return [{ name: `${name}-x${n}`, solid, ...home }];
    }
    return Array.from({ length: n }, (_, i) => {
      const home = homes[i];
      return { name: `${name}-${i + 1}`, solid, ...(home && { home }) };
    });
  };
  const regions = stretchRegions(d);
  const put = (m: Manifold, p: { x: number; y: number; turn: number }) =>
    m.rotate([0, 0, p.turn]).translate([p.x, p.y, 0]);
  if (byThemselves(d)) {
    const { caps, walls, floors } = footedPieces(d);
    const plan = footedPlan(d);
    const cells = plan.free
      .filter((c) => c.filled)
      .map(({ name, x, y }) => {
        const half = plan.step / 2;
        const cell = { x0: x - half, x1: x + half, y0: y - half, y1: y + half };
        return standingOn(`floor:${name}`, cell, 0, wallTop(d));
      });
    return [
      ...walls.flatMap((w) => {
        const solid = standingWall(s, d, w.shape);
        const homes = plan.walls.filter((p) => p.key === w.key).map((p) => put(solid, p));
        return times(w.name, w.count, solid, homes).map((p) => ({ ...p, homeRegions: regions }));
      }),
      ...floors.flatMap((f) => {
        const solid = floorSolid(s, d, f.shape);
        const homes = plan.floors.filter((p) => p.key === f.key).map((p) => put(solid, p));
        return times(f.name, f.count, solid, homes).map((p) => ({ ...p, homeRegions: cells }));
      }),
      ...caps.flatMap(([kind, n]) => {
        const solid = capSolid(s, d, kind);
        const homes = plan.caps.filter((p) => p.kind === kind).map((p) => put(solid, p));
        // Upside down: the roof lies on the bed.
        return times(`cap-${kind}`, n, solid.rotate([180, 0, 0]), homes);
      }),
    ];
  }
  const { joints, walls } = pieces(d);
  const plan = wallPlan(d);
  return [
    ...joints.flatMap(([kind, n]) => {
      const solid = jointSolid(s, d, kind);
      const homes = plan.joints.filter((p) => p.kind === kind).map((p) => put(solid, p));
      return times(`joint-${kind}`, n, solid, homes);
    }),
    ...walls.flatMap(([units, n]) => {
      const solid = wallSolid(s, d, units);
      const upright = solid.rotate([90, 0, 0]).translate([0, d.panel / 2, FOOT_HEIGHT]);
      const homes = plan.walls
        .filter((w) => Math.abs(w.count * plan.units - units) < 1e-9)
        .map((w) => {
          const middle = (w.from + w.to) / 2;
          return put(
            upright,
            w.upright ? { x: w.at, y: middle, turn: 90 } : { x: middle, y: w.at, turn: 0 },
          );
        });
      return times(`wall-${units}-units`, n, solid, homes).map((p) => ({
        ...p,
        homeRegions: regions,
      }));
    }),
  ];
}
