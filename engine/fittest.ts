// Small prints to find the play that suits a printer: one part, and the same
// counterpart several times, each with its own value written on it.
import { magnetHole } from "./base.ts";
import { buildBaseplate } from "./baseplate.ts";
import { buildBin, holeSection } from "./bin.ts";
import { defaults } from "./design.ts";
import { applies, fieldOf, type Design, type FieldKey } from "./fields.ts";
import { standingWall } from "./footed.ts";
import { labelPlate, PLATE, plateSocket, SOCKET_LEDGE } from "./labelplate.ts";
import type { Part } from "./parts.ts";
import { centred, OVER, type CrossSection, type Manifold, type Shapes } from "./shapes.ts";
import { textArt } from "../kit/print/text.ts";
import { jointSolid, wallSolid } from "./walls.ts";

/** The settings a test can be printed for. */
export const FIT_KEYS = [
  "jointClearance",
  "rimPlay",
  "wallPlay",
  "lidClearance",
  "magnetDiameter",
  "holeClearance",
  "stackGap",
  "platePlay",
] as const satisfies readonly FieldKey[];
export type FitKey = (typeof FIT_KEYS)[number];

/** How many values one test has. */
const COUNT = 5;
/** How deep a value is written in, and how high it stands on a tag. */
const DEEP = 0.4;
const TAG = { wide: 17, deep: 8, high: 1.2 };

/** Whether there is a test for this setting of the design. */
export const canTest = (key: FitKey, d: Design): boolean =>
  applies(key, d) &&
  (key !== "wallPlay" || d.wallStands === "joints") &&
  (key !== "lidClearance" || d.lid === "sliding");

/** The values around the one that is set, inside its limits. */
export function fitValues(key: FitKey, d: Design): number[] {
  const field = fieldOf(key);
  if (field.type !== "number") return [];
  // A magnet's hole is asked for in finer steps than a printer makes.
  const step = key === "magnetDiameter" ? 0.1 : field.step;
  const first = Math.min(
    Math.max(field.min, d[key] - ((COUNT - 1) / 2) * step),
    field.max - (COUNT - 1) * step,
  );
  return Array.from({ length: COUNT }, (_, i) => Math.round((first + i * step) * 100) / 100);
}

/** A value to write, `size` high, around 0, 0. */
function written(s: Shapes, value: number, size: number): CrossSection {
  const art = textArt(String(value), "strokes");
  if (!art) return s.rect(centred(1, 1));
  const scale = size / (art.y1 - art.y0);
  return new s.k.CrossSection(art.layers.flatMap((l) => l.polygons))
    .translate([-(art.x0 + art.x1) / 2, -(art.y0 + art.y1) / 2])
    .scale([scale, scale]);
}

/** A flat piece with a value on it, its left end at `x`. */
function tag(s: Shapes, value: number, x: number): Manifold {
  const middle = x + TAG.wide / 2;
  const plate = s.box(centred(TAG.wide, TAG.deep), 0, TAG.high);
  const text = written(s, value, 5).extrude(DEEP + OVER);
  return plate.add(text.translate([0, 0, TAG.high - OVER])).translate([middle, 0, 0]);
}

/** The middle of a seam: the piece before it or a key, and the piece after it for every value. */
function seam(s: Shapes, d: Design, values: readonly number[]): Part[] {
  const pieces = (jointClearance: number) =>
    buildBaseplate(s, {
      ...defaults,
      kind: "baseplate",
      width: 2,
      depth: 2,
      bedWidth: 60,
      bedDepth: 200,
      joining: d.joining,
      jointClearance,
    });
  const [first] = values;
  const near = (from: number, to: number) => s.box({ x0: from, x1: to, y0: -9, y1: 9 }, -1, 20);
  const other = pieces(first ?? 0).find((p) =>
    d.joining === "click" ? p.name === "baseplate-1-1" : p.name === "key-1",
  );
  return [
    ...(other
      ? [
          {
            name: d.joining === "click" ? "tab" : "key",
            solid: d.joining === "click" ? other.solid.intersect(near(-14, 14)) : other.solid,
          },
        ]
      : []),
    ...values.flatMap((value) => {
      const piece = pieces(value).find((p) => p.name === "baseplate-1-2");
      return piece
        ? [
            {
              name: `clearance-${value}`,
              solid: piece.solid.intersect(near(-14, 14)).add(tag(s, value, 13)),
            },
          ]
        : [];
    }),
  ];
}

/** A label plate, and a socket for it with every play. */
function plates(s: Shapes, d: Design, values: readonly number[]): Part[] {
  const wide = PLATE.first;
  const deep = SOCKET_LEDGE.deep + 7;
  const high = SOCKET_LEDGE.thick;
  const block = { x0: -wide / 2 - 2, x1: wide / 2 + 2, y0: -deep, y1: 0 };
  return [
    ...labelPlate(s, { ...d, filaments: [] }, wide, "", "label-plate"),
    ...values.map((platePlay) => {
      const socket = plateSocket(
        s,
        { ...d, platePlay },
        { wide, middle: 0, back: 0, front: -SOCKET_LEDGE.deep, top: high },
      );
      const text = written(s, platePlay, 5).extrude(DEEP + OVER);
      return {
        name: `play-${platePlay}`,
        solid: s.cut(s.box(block, 0, high), [
          socket,
          text.translate([10, 3.5 - deep, high - DEEP]),
        ]),
      };
    }),
  ];
}

/** Two small plates on each other for every gap, which is written on the upper one. */
function stacks(s: Shapes, values: readonly number[]): Part[] {
  return values.flatMap((stackGap) => {
    const made = buildBaseplate(s, {
      ...defaults,
      kind: "baseplate",
      width: 0.5,
      depth: 0.5,
      edgeEach: true,
      edgeFront: 8,
      edgeBack: 8,
      stackPlates: true,
      stackSets: 2,
      stackGap,
    })[0];
    if (!made) return [];
    const top = made.solid.boundingBox().max[2];
    const text = written(s, stackGap, 5).extrude(DEEP + OVER);
    return [
      {
        name: `gap-${stackGap}`,
        solid: made.solid.subtract(text.translate([0, -14.5, top - DEEP])),
      },
    ];
  });
}

/** Short walls to clamp onto a rim of the baseplate. */
function clamps(s: Shapes, d: Design, values: readonly number[]): Part[] {
  const shape = {
    cells: 1,
    outer: false,
    from: -11,
    to: 11,
    ends: [[], []] as [[], []],
    caps: [false, false] as [boolean, boolean],
  };
  return values.map((rimPlay) => {
    const plain: Design = { ...d, wallPattern: "none", heightUnits: 2, unitHeight: 7, rimPlay };
    const text = written(s, rimPlay, 5)
      .extrude(DEEP + OVER)
      .translate([0, 10, -DEEP]);
    const face = -d.panel / 2;
    return {
      name: `play-${rimPlay}`,
      solid: standingWall(s, plain, shape).subtract(s.outside("front", face, text)),
    };
  });
}

/** A short wall, and a joint to slide it into for every value; its value is below it. */
function slots(s: Shapes, d: Design, values: readonly number[]): Part[] {
  const plain: Design = { ...d, wallPattern: "none", heightUnits: 2, unitHeight: 7 };
  const wall = wallSolid(s, plain, 1);
  const { min, max } = wall.boundingBox();
  // Of a joint only the post is needed, and enough of its foot to stand.
  const post = s.box({ x0: -11, x1: 21, y0: -9, y1: 9 }, -1, 50);
  const end = { x0: min[0] - 1, x1: min[0] + 22, y0: min[1] - 1, y1: max[1] + 1 };
  return [
    { name: "wall", solid: wall.intersect(s.box(end, -1, 50)) },
    ...values.map((wallPlay) => {
      const text = written(s, wallPlay, 7)
        .mirror([1, 0])
        .extrude(DEEP + OVER)
        .translate([0, 0, -OVER]);
      return {
        name: `play-${wallPlay}`,
        solid: jointSolid(s, { ...plain, wallPlay }, "end")
          .intersect(post)
          .subtract(text),
      };
    }),
  ];
}

/** A low bin with a groove, and a lid for every value. */
function lids(s: Shapes, d: Design, values: readonly number[]): Part[] {
  const small = (lidClearance: number) =>
    buildBin(s, {
      ...defaults,
      width: 1,
      depth: 1,
      base: "flat",
      heightUnits: 2,
      wall: d.wall,
      lip: d.lip,
      lid: "sliding",
      lidThickness: d.lidThickness,
      lidClearance,
    }).parts;
  const box = small(values[0] ?? 0).find((p) => p.name === "bin");
  return [
    ...(box ? [{ name: "bin", solid: box.solid }] : []),
    ...values.flatMap((value) => {
      const lid = small(value).find((p) => p.name === "lid")?.solid;
      if (!lid) return [];
      const top = lid.boundingBox().max[2];
      const text = written(s, value, 7).extrude(DEEP + OVER);
      return [
        {
          name: `clearance-${value}`,
          solid: lid.subtract(text.translate([0, 0, top - DEEP])),
        },
      ];
    }),
  ];
}

/** Holes in a row, each with its value in front of it. */
function row(
  s: Shapes,
  name: string,
  values: readonly number[],
  high: number,
  hole: (value: number) => Manifold,
): Part[] {
  const cuts = values.map(hole);
  const sizes = cuts.map((c) => c.boundingBox());
  const wide = Math.max(12, ...sizes.map((b) => b.max[0] - b.min[0])) + 3;
  const half = Math.max(...sizes.map((b) => b.max[1]));
  const block = { x0: 0, x1: wide * values.length, y0: -half - 10, y1: half + 2 };
  return [
    {
      name,
      solid: s.cut(
        s.slab(block, 2, 0, high),
        cuts.flatMap((cut, i) => {
          const x = (i + 0.5) * wide;
          const text = written(s, values[i] ?? 0, 5).extrude(DEEP + OVER);
          return [cut.translate([x, 0, high]), text.translate([x, -half - 5, high - DEEP])];
        }),
      ),
    },
  ];
}

export function buildFitTest(s: Shapes, d: Design, key: FitKey): Part[] {
  const values = fitValues(key, d);
  switch (key) {
    case "jointClearance":
      return seam(s, d, values);
    case "rimPlay":
      return clamps(s, d, values);
    case "wallPlay":
      return slots(s, d, values);
    case "lidClearance":
      return lids(s, d, values);
    case "magnetDiameter":
      // The holes of a foot, upside down.
      return row(s, "magnets", values, d.magnetDepth + 0.8, (magnetDiameter) =>
        magnetHole(s, { ...d, magnetDiameter }).rotate([180, 0, 0]),
      );
    case "platePlay":
      return plates(s, d, values);
    case "stackGap":
      return stacks(s, values);
    case "holeClearance": {
      const deep = Math.min(d.holeDepth, 6);
      return row(s, "holes", values, deep + 0.8, (holeClearance) =>
        holeSection(s, { ...d, holeClearance })
          .extrude(deep + OVER)
          .translate([0, 0, -deep]),
      );
    }
  }
}
