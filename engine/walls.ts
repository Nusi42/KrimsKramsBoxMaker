// Walls and joints in place of a whole bin. A joint has a foot that sits in a
// cell of a baseplate; the walls slide into it from above. So joints stand in
// the middles of cells, and walls run from middle to middle.

import { unitsAlong } from "./base.ts";
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import { openings } from "./patterns.ts";
import { centred, type Box2, type Manifold, type Shapes } from "./shapes.ts";
import { BIN_RADIUS, FOOT, FOOT_HEIGHT, GAP } from "./spec.ts";

/** How far a joint holds a wall, and how thick it is around it. */
const GRIP = 5;
const CHEEK = 1.6;
/** Feet of two joints side by side leave this much between their arms. */
const APART = 1;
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
  xs: number[];
  ys: number[];
  stretches: Stretch[];
  joints: { kind: Joint; x: number; y: number }[];
  /** Walls as one piece each, `count` stretches long. */
  walls: { count: number; upright: boolean; at: number; from: number }[];
}

export function wallPlan(d: Design): WallPlan {
  const units = Number(d.wallFeet);
  const step = d.pitch * units;
  const middles = (size: number) =>
    unitsAlong(Math.max(1, Math.floor(size / units + 1e-9)), step, false).map(
      (u) => u.from + u.size / 2,
    );
  const xs = middles(d.width);
  const ys = middles(d.depth);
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
  const longest = Math.max(1, Math.floor(d.wallLongest / units + 1e-9));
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
      if (first) walls.push({ count: run.length, upright: s.upright, at: s.at, from: first.from });
      run = [];
    }
  }
  const joints = xs.flatMap((x, c) =>
    ys.flatMap((y, r) => {
      const kind = kindAt(c, r);
      if (kind === undefined || (kind === "straight" && !split.has(`${c}.${r}`))) return [];
      return [{ kind, x, y }];
    }),
  );
  return { step, units, xs, ys, stretches: [...across, ...up].flat(), joints, walls };
}

/** What has to be made, spare parts included: the joints by kind, the walls by length in units. */
export function pieces(d: Design): { joints: [Joint, number][]; walls: [number, number][] } {
  const { joints, walls, units } = wallPlan(d);
  const spare: Record<Joint, number> = {
    end: d.spareEnd,
    straight: d.spareStraight,
    L: d.spareL,
    T: d.spareT,
    cross: d.spareCross,
  };
  const lengths = new Map<number, number>();
  const add = (length: number, n: number) => {
    if (n > 0) lengths.set(length, (lengths.get(length) ?? 0) + n);
  };
  for (const w of walls) add(w.count * units, 1);
  add(Math.max(1, Math.round(d.spareWallLength / units)) * units, d.spareWalls);
  return {
    joints: JOINTS.map((kind): [Joint, number] => [
      kind,
      joints.filter((j) => j.kind === kind).length + spare[kind],
    ]).filter(([, n]) => n > 0),
    walls: [...lengths].sort(([a], [b]) => a - b),
  };
}

export const pieceCount = (d: Design): number => {
  const { joints, walls } = pieces(d);
  return [...joints, ...walls].reduce((sum, [, n]) => sum + n, 0);
};

/** The width across a joint's arm, and how far the arm reaches from the middle. */
function armOf(d: Design): { half: number; reach: number } {
  const half = d.panel / 2 + d.wallPlay + CHEEK;
  const step = d.pitch * Number(d.wallFeet);
  return { half, reach: Math.min(half + GRIP, (step - APART) / 2) };
}

/** Too little is left to hold a wall: the grid is too small for walls this thick. */
export const holdsWalls = (d: Design): boolean => {
  const { half, reach } = armOf(d);
  return reach - half >= 2;
};

export const wallTop = (d: Design): number =>
  Math.max(d.heightUnits * d.unitHeight, FOOT_HEIGHT + 2);

/** Where a joint of this kind has arms: right, back, left, front. */
const ARMS: Record<Joint, readonly number[]> = {
  end: [0],
  straight: [0, 2],
  L: [0, 1],
  T: [0, 1, 2],
  cross: [0, 1, 2, 3],
};

/** A joint around 0, 0, standing like in the plate. */
export function jointSolid(s: Shapes, d: Design, kind: Joint): Manifold {
  const { half, reach } = armOf(d);
  const top = wallTop(d);
  const slot = d.panel / 2 + d.wallPlay;
  const size = d.pitch * Number(d.wallFeet) - GAP;
  const turnedTo = (b: Box2, quarter: number, z0: number, z1: number) =>
    s.box(b, z0, z1).rotate([0, 0, quarter * 90]);
  const solid = s.union([
    s.loft(centred(size, size), BIN_RADIUS, FOOT),
    ...ARMS[kind].map((q) =>
      turnedTo({ x0: -half, x1: reach, y0: -half, y1: half }, q, FOOT_HEIGHT, top),
    ),
  ]);
  return s.cut(
    solid,
    ARMS[kind].map((q) =>
      turnedTo({ x0: half, x1: reach + 1, y0: -slot, y1: slot }, q, FOOT_HEIGHT, top + 1),
    ),
  );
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
    { cell: d.patternCell, rib: d.patternRib, crop: d.patternCrop },
  );
  if (holes.length === 0) return wall;
  return s.cut(wall, [
    s
      .section(holes)
      .extrude(d.panel + 2)
      .translate([0, 0, -1]),
  ]);
}

export function buildWalls(s: Shapes, d: Design): Part[] {
  const { joints, walls } = pieces(d);
  const total = pieceCount(d);
  if (total === 0) throw new Error("No wall stands. Click one in the drawing.");
  if (!holdsWalls(d))
    throw new Error("The walls are too thick for joints this close. Make them thinner.");
  const once = d.eachOnce || total > MOST_PIECES;
  const times = (name: string, n: number, solid: Manifold): Part[] =>
    once
      ? [{ name: `${name}-x${n}`, solid }]
      : Array.from({ length: n }, (_, i) => ({ name: `${name}-${i + 1}`, solid }));
  return [
    ...joints.flatMap(([kind, n]) => times(`joint-${kind}`, n, jointSolid(s, d, kind))),
    ...walls.flatMap(([units, n]) => times(`wall-${units}-units`, n, wallSolid(s, d, units))),
  ];
}
