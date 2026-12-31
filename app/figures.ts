// Small drawings of what a setting measures: from where to where, in the design as it is.
// They lie over the 3D view while a setting is used, so nothing on the page moves for them.
import { binSize, gridOf, holeMeasures } from "../engine/bin.ts";
import { FOOT_HEIGHT } from "../engine/spec.ts";
import { cabinetSize } from "../engine/cabinet.ts";
import { dividers } from "../engine/compartments.ts";
import type { Design } from "../engine/design.ts";
import { byThemselves, isStacked, type FieldKey } from "../engine/fields.ts";
import { MM_PER_INCH, type LengthUnit } from "../kit/print/lengths.ts";
import { usedInstead } from "../engine/used.ts";
import { wallPlan } from "../engine/walls.ts";
import { svg } from "./dom.ts";
import {
  across,
  between,
  drawing,
  HIGH,
  path,
  rect,
  upright,
  WIDE,
  word,
  type Kind,
} from "../kit/ui/drawings.ts";
import { insideOf } from "./editors.ts";

type Shape = SVGElement;
type Draw = (d: Design, say: (mm: number) => string) => Shape[];

/** A bin cut through from the side, its front on the left. */
function section(of: Design) {
  const d = insideOf(of);
  const m = binSize(d);
  const long = m.outer.y1 - m.outer.y0;
  // What is measured beside it needs room for a length in inches, too.
  const scale = Math.min(118 / m.top, 134 / long);
  const width = between(80, long * scale, 134);
  const [x0, x1] = [16, 16 + width];
  const y = (mm: number) => HIGH - 14 - mm * scale;
  const wall = Math.max(4, d.wall * scale);
  const feet = d.base === "flat" ? 0 : FOOT_HEIGHT;
  const count = feet > 0 ? Math.max(1, Math.round(long / d.pitch)) : 0;
  const foot = width / Math.max(1, count);
  const shapes: Shape[] = [];
  for (let i = 0; i < count; i++) {
    const [a, b] = [x0 + i * foot, x0 + (i + 1) * foot];
    shapes.push(
      path("body", `M${a + 1} ${y(feet)}L${a + 5} ${y(0)}H${b - 5}L${b - 1} ${y(feet)}Z`),
    );
  }
  shapes.push(
    rect("body", x0, y(m.floor), width, y(feet) - y(m.floor)),
    rect("body", x0, y(m.body), wall, y(m.floor) - y(m.body)),
    rect("body", x1 - wall, y(m.body), wall, y(m.floor) - y(m.body)),
  );
  if (m.top > m.body)
    shapes.push(
      path("body", `M${x0} ${y(m.body)}V${y(m.top)}l${wall + 2} ${y(m.body) - y(m.top)}Z`),
      path("body", `M${x1} ${y(m.body)}V${y(m.top)}l${-wall - 2} ${y(m.body) - y(m.top)}Z`),
    );
  return { d, m, x0, x1, y, wall, feet, scale, shapes };
}
type Section = ReturnType<typeof section>;
const cut =
  (more: (s: Section, say: (mm: number) => string) => Shape[]): Draw =>
  (d, say) => {
    const s = section(d);
    return [...s.shapes, ...more(s, say)];
  };

/** How high a bin is, measured the chosen way. */
const height = cut(({ d, m, x1, y }, say) => {
  const [from, to] = {
    units: [0, m.body],
    body: [0, m.body],
    total: [0, m.top],
    inside: [m.floor, m.body],
  }[d.heightMode] as [number, number];
  return [
    path("guide", `M10 ${y(from)}H${x1 + 18}M10 ${y(to)}H${x1 + 18}`),
    ...upright(y(from), y(to), x1 + 14, say(to - from)),
  ];
});

/** Two corners of a room with what is put into it, and the same gap on each side. */
const gap =
  (key: FieldKey): Draw =>
  (d, say) => {
    const value = d[key] as number;
    const wide = between(5, value * 14, 26);
    const [a, b] = [62, 198];
    return [
      path("other", `M30 34H${a}V118H${b}V34H230V136H30Z`),
      rect("body", a + wide, 22, b - a - 2 * wide, 92),
      rect("lit", a, 34, wide, 80),
      rect("lit", b - wide, 34, wide, 80),
      word(Math.max(82, a + wide / 2), 18, say(value), "end"),
      word(Math.min(WIDE - 82, b - wide / 2), 18, say(value), "start"),
    ];
  };

/** A wall seen from the front, with an opening in it. */
const front = (d: Design) => {
  const m = binSize(insideOf(d));
  const scale = Math.min(200 / (m.outer.x1 - m.outer.x0), 105 / (m.top - m.floor));
  const width = Math.max(90, (m.outer.x1 - m.outer.x0) * scale);
  const deep = Math.max(50, (m.body - m.floor) * scale);
  return { scale, x: (WIDE - width) / 2, width, y: (HIGH - deep) / 2, deep };
};
const cutout =
  (which: "wide" | "deep"): Draw =>
  (d) => {
    const { x, width, y, deep } = front(d);
    const [w, h] = [(width * d.cutWidth) / 100, (deep * d.cutDepth) / 100];
    const [a, b] = [WIDE / 2 - w / 2, WIDE / 2 + w / 2];
    return [
      rect("body", x, y, width, deep),
      path("opening", `M${a} ${y - 1}H${b}V${y + h}H${a}Z`),
      ...(which === "wide"
        ? across(a, b, y - 6 + 14, `${d.cutWidth} %`, true)
        : upright(y, y + h, WIDE / 2, `${d.cutDepth} %`)),
    ];
  };
const grip =
  (which: "wide" | "high"): Draw =>
  (d, say) => {
    const { x, width, y, deep, scale } = front(d);
    const w = between(24, d.gripWidth * scale, width - 16);
    const h = between(10, d.gripHeight * scale, deep - 16);
    const [a, top] = [WIDE / 2 - w / 2, y + 10];
    return [
      rect("body", x, y, width, deep),
      rect("opening", a, top, w, h),
      ...(which === "wide"
        ? across(a, a + w, top + h + 10, say(d.gripWidth), true)
        : upright(top, top + h, WIDE / 2 - 34, say(d.gripHeight))),
    ];
  };

/** A piece of wall with openings: one of them, the bar between two, or the edge is lit. */
const pattern =
  (which: "cell" | "rib" | "border"): Draw =>
  (d, say) => {
    const [size, bar, edge] = [38, 12, 28];
    const at = (i: number) => 36 + edge + i * (size + bar);
    const holes = [0, 1, 2].map((i) => rect("opening", at(i), 26 + edge, size, size));
    const base = [rect("body", 36, 38, 224, 112), ...holes];
    if (which === "cell")
      return [
        ...base,
        rect("lit", at(1), 26 + edge, size, size),
        ...across(at(1), at(1) + size, 26 + edge + size + 12, say(d.patternCell), true),
      ];
    if (which === "rib")
      return [
        ...base,
        rect("lit", at(0) + size, 26 + edge, bar, size),
        ...across(at(0) + size, at(1), 26 + edge + size + 12, say(d.patternRib), true),
      ];
    return [
      ...base,
      rect("lit", 36, 38, edge, 112),
      ...across(36, 36 + edge, 30, say(d.patternBorder)),
    ];
  };

/** The bottom of a foot with its holes. */
const foot =
  (which: "magnet" | "screw", way: "deep" | "wide" = "deep"): Draw =>
  (d, say) => {
    const scale = 9;
    const under = 128;
    const depth = (mm: number) => between(8, mm * scale, 84);
    const hole = (x: number, wide: number, deep: number, kind: Kind) =>
      rect(kind, x - wide / 2, under - deep, wide, deep);
    const magnet = d.magnets !== "none" ? depth(d.magnetDepth) : 0;
    const lit = which === "screw" ? depth(d.screwDepth) : magnet;
    const width = which === "screw" ? 26 : 56;
    const measure =
      way === "wide"
        ? across(
            110 - width / 2,
            110 + width / 2,
            under - lit - 8,
            say(which === "screw" ? d.screwDiameter : d.magnetDiameter),
          )
        : undefined;
    return [
      path("body", `M30 26H190V70L176 ${under}H44L30 84Z`),
      ...(d.screws ? [hole(110, 26, depth(d.screwDepth), "opening")] : []),
      ...(magnet > 0 ? [hole(110, 56, magnet, "opening")] : []),
      ...(measure ?? [
        path("guide", `M20 ${under}H214M110 ${under - lit}H214`),
        ...upright(
          under,
          under - lit,
          206,
          say(which === "screw" ? d.screwDepth : d.magnetDepth),
          true,
        ),
      ]),
    ];
  };

/** Where a drawer's floor and side meet, cut through, with the plate that lies on it. */
const joint: Draw = (d, say) => {
  const r = d.coveRadius;
  const scale = between(2, 90 / Math.max(r, 1), 9);
  const [x, y] = [24, 134];
  const high = 4.65 * scale;
  const round = r * scale;
  const rise = Math.min(high, round);
  const reach = round - Math.sqrt(Math.max(0, round ** 2 - (round - rise) ** 2));
  const right = Math.min(154, x + Math.max(round + 60, 130));
  return [
    path("line", `M${x} 14V${y}H${WIDE - 10}`),
    path(
      "body",
      `M${x + round} ${y - 1}A${round} ${round} 0 0 1 ${x + reach} ${y - rise}V${y - high}H${right}V${y - 1}Z`,
    ),
    ...(round > 0
      ? [
          path("lit-line", `M${x} ${y - round}A${round} ${round} 0 0 0 ${x + round} ${y}`),
          path("guide", `M${x} ${y - round}H168`),
        ]
      : []),
    ...upright(y, y - round, 164, say(r)),
  ];
};

/** The outer end of a plate, cut through, with the rim on it. */
const rim: Draw = (d, say) => {
  const top = 104;
  const high = between(4, d.edgeHeight * 6, 78);
  return [
    rect("body", 24, top, 120, 28),
    path("body", `M100 ${top}l8 -10l8 10Z`),
    rect("lit", 24, top - high, 60, high),
    path("line", "M10 133H240"),
    path("guide", `M24 ${top}H176M84 ${top - high}H176`),
    ...upright(top, top - high, 166, say(d.edgeHeight)),
  ];
};

/** A round corner seen from above. */
const corner =
  (key: "edgeCorner" | "cornerRadius" | "floorEdge"): Draw =>
  (d, say) => {
    const r = between(4, d[key] * 6, 96);
    const [x, y] = [40, 22];
    // The edge at the floor is seen from the side: there the corner is at the bottom.
    const flip = key === "floorEdge" ? `translate(0 ${HIGH}) scale(1 -1)` : undefined;
    const [cx, cy] = [x + r, y + r];
    return [
      svg(
        "g",
        flip === undefined ? {} : { transform: flip },
        path(
          key === "edgeCorner" ? "body" : "room",
          `M${x} ${HIGH - 8}V${cy}A${r} ${r} 0 0 1 ${cx} ${y}H${WIDE - 20}V${HIGH - 8}Z`,
        ),
        path("lit-line", `M${x} ${cy}A${r} ${r} 0 0 1 ${cx} ${y}`),
        path("dim", `M${cx} ${cy}L${cx - r * Math.SQRT1_2} ${cy - r * Math.SQRT1_2}`),
        svg("circle", { class: "dot", cx, cy, r: 3 }),
      ),
      word(cx + 10, (flip === undefined ? cy : HIGH - cy) + 5, say(d[key]), "start"),
    ];
  };

/** A drawer from above without its back left corner. */
const missing =
  (which: "wide" | "deep"): Draw =>
  (d, say) => {
    const [x, y, w, h] = [96, 36, 148, 104];
    const a = between(16, d.cornerWidth * 0.8, 100);
    const b = between(16, d.cornerDepth * 0.8, 70);
    const edge = {
      none: `L${x} ${y}L`,
      cut: "L",
      round: `A${a} ${b} 0 0 1 `,
      notch: `H${x + a}V`,
    }[d.cornerShape as string];
    const turn =
      d.cornerShape === "notch"
        ? `M${x} ${y + b}H${x + a}V${y}`
        : `M${x} ${y + b}${edge ?? "L"}${x + a} ${y}`;
    return [
      path("body", `${turn}H${x + w}V${y + h}H${x}Z`),
      path("lit-line", turn),
      path("guide", `M${x} ${y + b}V${y}H${x + a}`),
      ...(which === "wide"
        ? across(x, x + a, y - 8 + 2, say(d.cornerWidth))
        : upright(y, y + b, x - 8, say(d.cornerDepth), true)),
    ];
  };

/** A bin from above, to scale. */
function above(of: Design) {
  const d = insideOf(of);
  const { outer } = binSize(d);
  const [w, h] = [outer.x1 - outer.x0, outer.y1 - outer.y0];
  const scale = Math.min(230 / w, 124 / h);
  const x = (mm: number) => WIDE / 2 + mm * scale;
  const y = (mm: number) => HIGH / 2 - mm * scale;
  const wall = Math.max(3, d.wall * scale);
  return {
    d,
    outer,
    x,
    y,
    wall,
    scale,
    shapes: [
      rect("body", x(outer.x0), y(outer.y1), w * scale, h * scale),
      rect(
        "room",
        x(outer.x0) + wall,
        y(outer.y1) + wall,
        w * scale - 2 * wall,
        h * scale - 2 * wall,
      ),
    ],
  };
}

/** Where the dividers stand: each measured from the same wall to its middle. */
const places =
  (way: "columns" | "rows"): Draw =>
  (of, say) => {
    const { d, outer, x, y, wall, shapes } = above(of);
    const uprights = way === "columns";
    const all = [
      ...new Set(
        dividers(gridOf(d))
          .filter((v) => v.upright === uprights)
          .map((v) => v.at),
      ),
    ].toSorted((a, b) => a - b);
    // Without one yet, an example.
    const none = all.length === 0;
    if (none) all.push(uprights ? (2 * outer.x0 + outer.x1) / 3 : (2 * outer.y0 + outer.y1) / 3);
    const start = (uprights ? outer.x0 : outer.y0) + d.wall;
    const [left, right] = [x(outer.x0) + wall, x(outer.x1) - wall];
    const [top, bottom] = [y(outer.y1) + wall, y(outer.y0) - wall];
    return [
      ...shapes,
      ...all.map((at) =>
        path("lit-line", uprights ? `M${x(at)} ${top}V${bottom}` : `M${left} ${y(at)}H${right}`),
      ),
      ...all
        .slice(0, 4)
        .flatMap((at, i) =>
          uprights
            ? across(
                left,
                x(at),
                top + ((bottom - top) * (i + 1)) / 5 + 6,
                none ? "" : say(at - start),
              )
            : upright(
                bottom,
                y(at),
                left + 14 + ((right - left) * i) / 4,
                none ? "" : say(at - start),
              ),
        ),
    ];
  };

/** How far the pocket's middle lies from the middle of the bin. */
const offset =
  (way: "x" | "y"): Draw =>
  (of, say) => {
    const { d, x, y, shapes } = above(of);
    const [cx, cy] = [x(0), y(0)];
    const px = between(34, x(d.cutterX), WIDE - 34);
    const py = between(28, y(d.cutterY), HIGH - 28);
    return [
      ...shapes,
      svg("ellipse", { class: "opening", cx: px, cy: py, rx: 26, ry: 15 }),
      path("guide", `M${cx - 9} ${cy}h18M${cx} ${cy - 9}v18M${px - 6} ${py}h12M${px} ${py - 6}v12`),
      ...(way === "x"
        ? across(cx, px, cy, say(d.cutterX), true)
        : upright(cy, py, cx, say(d.cutterY))),
    ];
  };

/** The outline of a hole from above, `wide` by `long` around a place, by its shape. */
const outline = (d: Design, kind: Kind, x: number, y: number, wide: number, long: number) => {
  if (d.holeShape === "rectangle") return rect(kind, x - wide / 2, y - long / 2, wide, long);
  if (d.holeShape === "circle") return svg("circle", { class: kind, cx: x, cy: y, r: wide / 2 });
  const [a, b] = [wide / 2, long / 2];
  return path(
    kind,
    `M${x - a} ${y}L${x - a / 2} ${y - b}h${a}L${x + a} ${y}l${-a / 2} ${b}h${-a}Z`,
  );
};

/** A hole from above: its shape, how wide and long the item is, and the room around it. */
const hole =
  (which: "shape" | "wide" | "long" | "room"): Draw =>
  (d, say) => {
    const [x, y] = [which === "shape" ? WIDE / 2 : 82, 74];
    const real = holeMeasures({ ...d, holeClearance: 0 });
    const scale = Math.min((which === "room" ? 100 : 140) / real.across, 88 / real.long);
    // A slot that is long and thin still is to be seen.
    const [wide, long] = [Math.max(10, real.across * scale), Math.max(10, real.long * scale)];
    const more = which === "room" ? between(6, d.holeClearance * 10, 20) : 0;
    const item = outline(d, which === "shape" ? "lit" : "other", x, y, wide, long);
    if (which === "shape") return [item];
    if (which === "room") {
      const grown = outline(d, "lit", x, y, wide + more, long + more);
      const from = 150;
      return [
        grown,
        item,
        word(from, 60, `${say(d.holeSize)} +`, "start"),
        word(from, 82, `${say(d.holeClearance)} =`, "start"),
        word(from, 104, say(d.holeSize + d.holeClearance), "start"),
      ];
    }
    // A hexagon is measured from flat to flat, which are above and below here.
    const upwards = which === "long" || d.holeShape === "hexagon";
    return [
      item,
      ...(upwards
        ? upright(
            y - long / 2,
            y + long / 2,
            x + wide / 2 + 12,
            say(which === "long" ? d.holeLength : d.holeSize),
          )
        : across(x - wide / 2, x + wide / 2, y + long / 2 + 10, say(d.holeSize), true)),
    ];
  };

/** Two holes from above, and the bar between them. */
const holeBar: Draw = (d, say) => {
  const { across: wide, long } = holeMeasures(d);
  const scale = Math.min(200 / (2 * wide + d.holeSpacing), 90 / long);
  const [w, l] = [Math.max(8, wide * scale), Math.max(8, long * scale)];
  const bar = between(4, d.holeSpacing * scale, 90);
  const [x, y] = [WIDE / 2, 62];
  return [
    rect("body", 0, 0, WIDE, 116),
    rect("lit", x - bar / 2, y - l / 2, bar, l),
    outline(d, "opening", x - (bar + w) / 2, y, w, l),
    outline(d, "opening", x + (bar + w) / 2, y, w, l),
    ...across(x - bar / 2, x + bar / 2, 124, say(d.holeSpacing), true),
  ];
};

/** The upper edge of a hole, cut through, with its bevel. */
const bevel: Draw = (d, say) => {
  const c = usedInstead("holeChamfer", d) ?? d.holeChamfer;
  const wide = c > 0 ? between(8, c * 14, 44) : 0;
  const [a, b, top] = [70, 150, 46];
  return [
    path("body", `M10 ${top}H${a - wide}L${a} ${top + wide}V${HIGH}H10Z`),
    path("body", `M210 ${top}H${b + wide}L${b} ${top + wide}V${HIGH}H210Z`),
    path(
      "lit-line",
      `M${a - wide} ${top}L${a} ${top + wide}M${b + wide} ${top}L${b} ${top + wide}`,
    ),
    path("guide", `M${a} ${top + wide}V20`),
    ...across(a - wide, a, 26, say(c)),
  ];
};

/** A wall, a divider or a lid cut through, with a break: how thick it is. */
const thick =
  (key: "wall" | "dividerThickness" | "lidThickness" | "panel"): Draw =>
  (d, say) => {
    const wide = between(6, d[key] * 14, 90);
    if (key === "lidThickness") {
      const high = Math.min(wide, 60);
      return [
        rect("body", 28, 96, 12, 54),
        rect("body", 130, 96, 12, 54),
        rect("lit", 18, 90 - high, 134, high),
        ...upright(90 - high, 90, 166, say(d[key])),
      ];
    }
    const x = WIDE / 2;
    const [a, b] = [x - wide / 2, x + wide / 2];
    return [
      ...(key === "panel"
        ? []
        : [rect("body", key === "wall" ? a : 20, 112, key === "wall" ? 100 + wide : 220, 22)]),
      rect("lit", a, 46, wide, key === "panel" ? 88 : 66),
      ...across(a, b, 34, say(d[key])),
    ];
  };

/** One drawer in its cabinet, from above. */
const drawer =
  (way: "wide" | "deep"): Draw =>
  (d, say) => {
    const m = cabinetSize(d);
    const scale = Math.min(150 / m.width, 100 / m.depth);
    const [x, y] = [56, 14];
    const [w, h] = [m.drawer.width * scale, m.drawer.depth * scale];
    const side = ((m.width - m.drawer.width) / 2) * scale;
    const back = (m.depth - m.drawer.depth) * scale;
    return [
      rect("body", x, y, m.width * scale, m.depth * scale),
      rect("lit", x + side, y + back, w, h),
      ...(way === "wide"
        ? across(x + side, x + side + w, y + back + h + 10, say(m.drawer.width), true)
        : upright(y + back, y + back + h, x + m.width * scale + 12, say(m.drawer.depth))),
    ];
  };

/** The cells of a baseplate that walls take, and where the walls run on them. */
const cells: Draw = (d) => {
  const { cols, rows, step } = wallPlan(d);
  const [across, deep] = [(cols * step) / d.pitch, (rows * step) / d.pitch];
  const size = Math.min(200 / across, 120 / deep);
  const [x, y] = [(WIDE - across * size) / 2, (HIGH - deep * size) / 2];
  const lines: Shape[] = [];
  for (let c = 0; c < across; c++)
    for (let r = 0; r < deep; r++)
      lines.push(
        rect(
          "room",
          x + c * size + 1,
          y + r * size + 1,
          Math.min(1, across - c) * size - 2,
          Math.min(1, deep - r) * size - 2,
        ),
      );
  // Held by joints they stand on the cells; by themselves, around them.
  const inset = byThemselves(d) ? 0 : ((step / d.pitch) * size) / 2;
  const line = rect(
    "lit-line",
    x + inset,
    y + inset,
    across * size - 2 * inset,
    deep * size - 2 * inset,
  );
  return [...lines, line, word(WIDE / 2, HIGH / 2 + 5, `${across} × ${deep}`)];
};

/** Plates printed on each other. */
const tower =
  (which: "gap" | "high"): Draw =>
  (d, say) => {
    const [x, w, h] = [20, 126, 20];
    const space = 9;
    const at = (i: number) => 128 - h - i * (h + space);
    const plates = [0, 1, 2, 3].map((i) => rect("body", x, at(i), w, h));
    return [
      path("line", "M8 129H190"),
      ...plates,
      ...(which === "gap"
        ? [
            rect("lit", x, at(1) + h, w, space),
            ...upright(at(1) + h, at(0), x + w + 14, say(d.stackGap)),
          ]
        : [
            path("guide", `M${x + w} ${at(3)}h26`),
            ...upright(128, at(3), x + w + 18, say(d.stackHeight)),
          ]),
    ];
  };

/** The feet of a bin and what is between them and its inside, cut through. */
const feet: Draw = (d) => {
  const [x0, x1, low, floor] = [30, 230, 132, 82];
  const walls = [rect("body", x0, 24, 9, floor - 24), rect("body", x1 - 9, 24, 9, floor - 24)];
  if (d.base === "flat")
    return [
      rect("body", x0, 24, 9, 108),
      rect("body", x1 - 9, 24, 9, 108),
      rect("lit", x0, low - 13, x1 - x0, 13),
    ];
  const foot = {
    standard: (a: number, b: number) => `M${a} ${floor}L${a + 9} ${low}H${b - 9}L${b} ${floor}Z`,
    lite: (a: number, b: number) =>
      `M${a} ${floor}L${a + 9} ${low}H${b - 9}L${b} ${floor}h-9L${b - 16} ${low - 8}H${a + 16}L${a + 9} ${floor}Z`,
    riser: (a: number, b: number) =>
      `M${a} ${floor}L${a + 9} ${low}h8L${a + 9} ${floor}ZM${b} ${floor}L${b - 9} ${low}h-8L${b - 9} ${floor}Z`,
  }[d.base];
  return [
    ...walls,
    ...(d.base === "standard" ? [rect("lit", x0, floor - 9, x1 - x0, 9)] : []),
    path("lit", foot(x0, 129) + foot(131, x1)),
  ];
};

/** How a lid holds on the bin, both cut through. */
const lids: Draw = (d) => {
  const lip = (x: number, way: 1 | -1) =>
    path("body", `M${x} 140V34l${way * 5} 0 ${way * 7} 14v12l${way * -2} 6V140Z`);
  const straight = (x: number) => rect("body", x, 34, 10, 106);
  const bin = (sides: Shape[]) => [...sides, rect("body", 40, 128, 180, 12)];
  const lipped = bin([lip(40, 1), lip(220, -1)]);
  switch (d.lid) {
    case "flat":
      return [...lipped, rect("lit", 52, 38, 156, 10)];
    case "stackable":
      return [...lipped, path("lit", "M47 48V34H52L60 40H124L130 32L136 40H200L208 34H213V48Z")];
    case "sliding":
      return [
        ...bin([
          path("body", "M40 140V34H56V46H46V56H56V62L50 68V140Z"),
          path("body", "M220 140V34H204V46H214V56H204V62L210 68V140Z"),
        ]),
        rect("lit", 47, 47, 166, 8),
      ];
    case "click":
      return [
        ...lipped,
        rect("lit", 40, 23, 180, 10),
        path("lit", "M55 33V64L50 68L55 74H61V33ZM205 33V64L210 68L205 74H199V33Z"),
      ];
    case "magnetic":
      return [
        ...bin([straight(40), straight(210)]),
        rect("body", 50, 34, 14, 20),
        rect("body", 196, 34, 14, 20),
        rect("lit", 40, 20, 180, 13),
        ...[48, 196].flatMap((x) => [rect("other", x, 25, 16, 8), rect("other", x, 34, 16, 8)]),
      ];
    case "hinged":
      return [
        ...bin([straight(40), straight(210)]),
        rect("lit", 40, 23, 176, 10),
        svg("circle", { class: "lit", cx: 222, cy: 34, r: 11 }),
        svg("circle", { class: "opening", cx: 222, cy: 34, r: 4 }),
      ];
    default:
      return [];
  }
};

/** Two cells of a plate, cut through: what is below their sockets. */
const plates: Draw = (d) => {
  const rib = (x: number) => `M${x - 5} 40h10L${x + 12} 92H${x - 12}Z`;
  const below = {
    frame: [],
    solid: [rect("lit", 28, 92, 204, 18)],
    skeleton: [28, 98, 130, 200].map((x) => rect("lit", x, 92, 32, 18)),
    weighted: [
      rect("lit", 28, 92, 204, 30),
      ...[56, 158].map((x) => rect("opening", x, 100, 46, 22)),
    ],
  }[d.plateStyle];
  return [path(d.plateStyle === "frame" ? "lit" : "body", rib(40) + rib(130) + rib(220)), ...below];
};

/** A seam from above: the key or the tab in its pocket, with the play around it. */
const seam =
  (which: "how" | "play"): Draw =>
  (d, say) => {
    const click = d.joining === "click" && !isStacked(d);
    const more = which === "play" ? between(0, d.jointClearance * 30, 9) : 2;
    const shape = (by: number) =>
      click
        ? `M128 ${73 - by - 8}H152V${73 - by - 18}H${190 + by}V${73 + by + 18}H152V${73 + by + 8}H128Z`
        : `M${80 - by} ${73 - by - 22}L130 ${73 - by - 9}L${180 + by} ${73 - by - 22}V${73 + by + 22}L130 ${73 + by + 9}L${80 - by} ${73 + by + 22}Z`;
    return [
      rect("body", 24, 24, 105, 98),
      rect("other", 131, 24, 105, 98),
      path("opening", shape(more)),
      path("lit", shape(0)),
      ...(which === "play" ? [word(130, 142, say(d.jointClearance))] : []),
    ];
  };

/** A bin from above whose size is no whole number of units: where the rest lies. */
const rest: Draw = (d) => {
  const size = Math.min(200 / d.width, 116 / d.depth);
  const [x, y] = [(WIDE - d.width * size) / 2, (HIGH - d.depth * size) / 2];
  const along = (units: number, end: boolean) => {
    const [whole, left] = [Math.floor(units), units % 1];
    const sizes = Array.from({ length: whole }, () => 1);
    if (left > 0) sizes.splice(end ? whole : 0, 0, left);
    let at = 0;
    return sizes.map((s) => ({ from: (at += s) - s, size: s }));
  };
  const cols = along(d.width, d.halfAt === "end");
  // The front is at the bottom.
  const rows = along(d.depth, d.halfAt !== "end");
  return cols.flatMap((c) =>
    rows.map((r) =>
      rect(
        c.size < 1 || r.size < 1 ? "lit" : "body",
        x + c.from * size + 1,
        y + r.from * size + 1,
        c.size * size - 2,
        r.size * size - 2,
      ),
    ),
  );
};

const FIGURES: Partial<Record<FieldKey, Draw>> = {
  heightMode: height,
  heightUnits: height,
  height,
  floor: cut(({ m, x0, x1, y, feet }, say) => [
    rect("lit", x0, y(m.floor), x1 - x0, y(feet) - y(m.floor)),
    path("guide", `M${x1} ${y(m.floor)}h20M${x1} ${y(feet)}h20`),
    ...upright(y(feet), y(m.floor), x1 + 14, say(m.floor - feet)),
  ]),
  dividerDrop: cut(({ m, x0, x1, y }, say) => [
    rect("lit", (x0 + x1) / 2 - 3, y(m.dividers), 6, y(m.floor) - y(m.dividers)),
    path("guide", `M${x0} ${y(m.roof)}H${x1 + 20}M${(x0 + x1) / 2} ${y(m.dividers)}H${x1 + 20}`),
    ...upright(y(m.roof), y(m.dividers), x1 + 14, say(m.roof - m.dividers)),
  ]),
  fillDrop: cut(({ d, m, x0, x1, y, wall }, say) => {
    const top = Math.max(m.floor, m.roof - d.fillDrop);
    return [
      rect("lit", x0 + wall, y(top), x1 - x0 - 2 * wall, y(m.floor) - y(top)),
      path("guide", `M${x0} ${y(m.roof)}H${x1 + 20}M${x1 - wall} ${y(top)}H${x1 + 20}`),
      ...upright(y(m.roof), y(top), x1 + 14, say(m.roof - top)),
    ];
  }),
  holeDepth: cut(({ d, m, x0, x1, y, wall }, say) => {
    const top = Math.max(m.floor, m.roof - d.fillDrop);
    const deep = usedInstead("holeDepth", d) ?? d.holeDepth;
    const [a, long] = [x0 + wall + 8, (x1 - x0 - 2 * wall - 16) / 5];
    return [
      rect("body", x0 + wall, y(top), x1 - x0 - 2 * wall, y(m.floor) - y(top)),
      ...[0, 2, 4].map((i) =>
        path("opening", `M${a + i * long} ${y(top)}V${y(top - deep)}h${long}V${y(top)}Z`),
      ),
      path("guide", `M${a} ${y(top)}H${x1 + 20}M${a} ${y(top - deep)}H${x1 + 20}`),
      ...upright(y(top), y(top - deep), x1 + 14, say(deep)),
    ];
  }),
  cutterSink: cut(({ d, m, x0, x1, y, wall }, say) => {
    const top = Math.max(m.floor, m.roof - d.fillDrop);
    const deep = Math.max(m.floor, top - d.cutterSink);
    const [a, b] = [x0 + (x1 - x0) * 0.3, x0 + (x1 - x0) * 0.7];
    return [
      rect("body", x0 + wall, y(top), x1 - x0 - 2 * wall, y(m.floor) - y(top)),
      path("opening", `M${a} ${y(top)}V${y(deep)}H${b}V${y(top)}Z`),
      path("guide", `M${a} ${y(top)}H${x1 + 20}M${a} ${y(deep)}H${x1 + 20}`),
      ...upright(y(top), y(deep), x1 + 14, say(d.cutterSink)),
    ];
  }),
  scoopRadius: cut(({ d, m, x0, x1, y, wall, scale }, say) => {
    const r = Math.min(d.scoopRadius * scale, x1 - x0 - 2 * wall, y(m.floor) - y(m.roof));
    const [x, low] = [x0 + wall, y(m.floor)];
    return [
      path("lit", `M${x} ${low}V${low - r}A${r} ${r} 0 0 0 ${x + r} ${low}Z`),
      path("guide", `M${x} ${low - r}H${x1 + 20}`),
      ...upright(low, low - r, x1 + 14, say(d.scoopRadius)),
    ];
  }),
  labelDepth: cut(({ d, m, x1, y, wall, scale }, say) => {
    const end = x1 - wall;
    const long = between(8, d.labelDepth * scale, 110);
    return [
      path("lit", `M${end} ${y(m.roof)}h${-long}v4L${end} ${y(m.roof) + 4 + long * 0.6}Z`),
      ...across(end - long, end, y(m.roof) - 14 + 40 + long * 0.6, say(d.labelDepth), true),
    ];
  }),
  labelWidth: (of, say) => {
    const { d, outer, x, y, wall, scale, shapes } = above(of);
    const room = x(outer.x1) - x(outer.x0) - 2 * wall;
    const long = Math.min(room, d.labelWidth * scale);
    const from = {
      left: x(outer.x0) + wall,
      center: WIDE / 2 - long / 2,
      right: x(outer.x1) - wall - long,
    }[d.label as string];
    const at = from ?? x(outer.x0) + wall;
    const top = y(outer.y1) + wall;
    return [
      ...shapes,
      rect("lit", at, top, long, between(8, d.labelDepth * scale, 40)),
      ...across(
        at,
        at + long,
        top + between(8, d.labelDepth * scale, 40) + 10,
        say(d.labelWidth),
        true,
      ),
    ];
  },
  cutWidth: cutout("wide"),
  cutDepth: cutout("deep"),
  gripWidth: grip("wide"),
  gripHeight: grip("high"),
  patternCell: pattern("cell"),
  patternRib: pattern("rib"),
  patternBorder: pattern("border"),
  screwDepth: foot("screw"),
  screwDiameter: foot("screw", "wide"),
  coveRadius: joint,
  edgeHeight: rim,
  edgeCorner: corner("edgeCorner"),
  cornerRadius: corner("cornerRadius"),
  floorEdge: corner("floorEdge"),
  cornerWidth: missing("wide"),
  cornerDepth: missing("deep"),
  columnsAt: places("columns"),
  rowsAt: places("rows"),
  cutterX: offset("x"),
  cutterY: offset("y"),
  holeShape: hole("shape"),
  holeSize: hole("wide"),
  holeLength: hole("long"),
  holeClearance: hole("room"),
  holeSpacing: holeBar,
  holeChamfer: bevel,
  wall: thick("wall"),
  dividerThickness: thick("dividerThickness"),
  lidThickness: thick("lidThickness"),
  panel: thick("panel"),
  drawerGap: gap("drawerGap"),
  drawerClearance: gap("drawerClearance"),
  wallPlay: gap("wallPlay"),
  rimPlay: gap("rimPlay"),
  platePlay: gap("platePlay"),
  lidClearance: gap("lidClearance"),
  stackGap: tower("gap"),
  stackHeight: tower("high"),
  base: feet,
  lid: lids,
  plateStyle: plates,
  joining: seam("how"),
  jointClearance: seam("play"),
  halfAt: rest,
};
/** Those that mean something else for one kind of part, or only there need a figure. */
const OWN: Partial<Record<Design["kind"], Partial<Record<FieldKey, Draw>>>> = {
  baseplate: { magnetDepth: undefined },
  bin: { magnetDepth: foot("magnet"), magnetDiameter: foot("magnet", "wide") },
  cabinet: {
    width: drawer("wide"),
    outsideWidth: drawer("wide"),
    depth: drawer("deep"),
    outsideDepth: drawer("deep"),
  },
  walls: { width: cells, depth: cells },
};

const drawOf = (key: FieldKey, d: Design): Draw | undefined => OWN[d.kind]?.[key] ?? FIGURES[key];

/** What a setting measures in this design, if a drawing says it better than its name. */
export function figureOf(key: FieldKey, d: Design, unit: LengthUnit): SVGSVGElement | undefined {
  const draw = drawOf(key, d);
  if (!draw) return undefined;
  // Play is told to the hundredth.
  const shapes = draw(d, (mm) =>
    unit === "mm" ? `${Number(mm.toFixed(2))} mm` : `${Number((mm / MM_PER_INCH).toFixed(3))} in`,
  );
  if (shapes.length === 0) return undefined;
  return drawing(...shapes);
}
