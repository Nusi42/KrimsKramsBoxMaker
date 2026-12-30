// Drawers whose corners are cut off, round or taken by something: what is
// missing there, and the cells of the grid that have no room because of it.
import type { Design } from "./fields.ts";
import type { Box2, Vec2 } from "./shapes.ts";
import { BIN_RADIUS, GAP } from "./spec.ts";

const CORNERS = [
  { key: "cornerFrontLeft", x: -1, y: -1 },
  { key: "cornerFrontRight", x: 1, y: -1 },
  { key: "cornerBackLeft", x: -1, y: 1 },
  { key: "cornerBackRight", x: 1, y: 1 },
] as const;
/** The short lines of a quarter circle. */
const STEPS = 32;

/** Corners that meet leave at least a little of the side between them. */
export const cornerSize = (d: Design, outline: Box2) => ({
  wide: Math.min(d.cornerWidth, (outline.x1 - outline.x0) / 2 - 1),
  deep: Math.min(d.cornerDepth, (outline.y1 - outline.y0) / 2 - 1),
});

/** What is missing at the corners of a drawer with this outline. */
export function cornerCuts(d: Design, outline: Box2): Vec2[][] {
  if (d.cornerShape === "none") return [];
  const { wide, deep } = cornerSize(d, outline);
  // Seen from the corner: how far in, along both sides. It begins well outside.
  const inner: Vec2[] =
    d.cornerShape === "notch"
      ? [
          [wide, 0],
          [wide, deep],
          [0, deep],
        ]
      : d.cornerShape === "slanted"
        ? [
            [wide, 0],
            [0, deep],
          ]
        : Array.from({ length: STEPS + 1 }, (_, i): Vec2 => {
            const a = ((i / STEPS) * Math.PI) / 2;
            return [wide * (1 - Math.sin(a)), deep * (1 - Math.cos(a))];
          });
  const [first, last] = [inner[0], inner.at(-1)];
  if (!first || !last) return [];
  const loop: Vec2[] = [[-5, -5], [first[0], -5], ...inner, [-5, last[1]]];
  return CORNERS.filter((c) => d[c.key]).map(({ x, y }) =>
    loop.map(([u, v]): Vec2 => [
      x < 0 ? outline.x0 + u : outline.x1 - u,
      y < 0 ? outline.y0 + v : outline.y1 - v,
    ]),
  );
}

function within(loop: readonly Vec2[], [x, y]: Vec2): boolean {
  let inside = false;
  loop.forEach(([ax, ay], i) => {
    const [bx, by] = loop[(i + 1) % loop.length] ?? [0, 0];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** Whether a bin in this cell would reach into a corner that is missing. */
export function hitsCorner(cuts: readonly Vec2[][], cell: Box2): boolean {
  if (cuts.length === 0) return false;
  const r = BIN_RADIUS;
  // Every missing corner comes from outside, so a bin's own round corners meet it first.
  const points = [-1, 1].flatMap((sx) =>
    [-1, 1].flatMap((sy) => {
      const x = (sx < 0 ? cell.x0 : cell.x1) - sx * (GAP / 2 + r);
      const y = (sy < 0 ? cell.y0 : cell.y1) - sy * (GAP / 2 + r);
      return Array.from({ length: 7 }, (_, i): Vec2 => {
        const a = ((i / 6) * Math.PI) / 2;
        return [x + sx * r * Math.cos(a), y + sy * r * Math.sin(a)];
      });
    }),
  );
  return cuts.some((loop) => points.some((p) => within(loop, p)));
}
