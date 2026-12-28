// The lids that sit in the stacking lip like the foot of a bin.
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import { sockets } from "./baseplate.ts";
import { unitsOf } from "./base.ts";
import { centred, insetAt, OVER, type Shapes } from "./shapes.ts";
import { BIN_RADIUS, FOOT, FOOT_HEIGHT, GAP, SOCKET_HEIGHT } from "./spec.ts";

/** The rim around the hollow under a flat lid. */
const RIM = 1.6;

export function dropInLid(s: Shapes, d: Design): Part {
  const outer = centred(d.width * d.pitch - GAP, d.depth * d.pitch - GAP);
  const plate = FOOT_HEIGHT + d.lidThickness;
  const foot = s.loft(outer, BIN_RADIUS, FOOT);
  if (d.lid === "stackable") {
    const units = unitsOf(d);
    const top = s.slab(outer, BIN_RADIUS, FOOT_HEIGHT, plate + SOCKET_HEIGHT);
    return { name: "lid", solid: s.cut(foot.add(top), sockets(s, units.x, units.y, plate)) };
  }
  const reach = insetAt(FOOT, 0) + RIM;
  const inner = {
    x0: outer.x0 + reach,
    x1: outer.x1 - reach,
    y0: outer.y0 + reach,
    y1: outer.y1 - reach,
  };
  const lid = foot
    .add(s.slab(outer, BIN_RADIUS, FOOT_HEIGHT, plate))
    .subtract(s.slab(inner, 1, -OVER, FOOT_HEIGHT));
  // Upside down: the smooth top lies on the bed and nothing hangs over.
  return { name: "lid", solid: lid.rotate([180, 0, 0]) };
}
