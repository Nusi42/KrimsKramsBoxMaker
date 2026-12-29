// Baseplates printed on top of each other: every second one upside down, so
// that ridges stand on ridges and flat undersides on flat undersides. Nothing
// hangs over, and a thin gap keeps them apart.
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import type { CrossSection, Manifold, Shapes } from "./shapes.ts";

/** Cut off the ridges between the cells, so that they meet on something flat. */
export const RIDGE = 0.4;
/** In mm²: outlines that differ by less are the same. */
const SAME = 3;

interface Way {
  flip: boolean;
  turn: number;
}
const TURNS = [0, 90, 180, 270];

/** Plates `top` high in as few towers as the printer's height allows. */
export function towers(s: Shapes, d: Design, plates: readonly Manifold[], top: number): Part[] {
  const high = top - RIDGE;
  const centred = plates.map((plate) => {
    const low = plate.trimByPlane([0, 0, -1], -high);
    const { min, max } = low.boundingBox();
    return {
      solid: low.translate([-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, 0]),
      size: [max[0] - min[0], max[1] - min[1]] as const,
      left: d.stackSets,
    };
  });
  type Plate = (typeof centred)[number];
  const put = ({ solid }: Plate, { flip, turn }: Way) =>
    (flip ? solid.rotate([180, 0, 0]).translate([0, 0, high]) : solid).rotate([0, 0, turn]);
  /** What a plate looks like from above, and its ridges. */
  const looks = (one: Plate, way: Way): [CrossSection, CrossSection] => {
    const solid = put(one, way);
    return [solid.project(), solid.slice(way.flip ? 0.05 : high - 0.05)];
  };
  const alike = (a: CrossSection, b: CrossSection) =>
    a.subtract(b).area() + b.subtract(a).area() < SAME;
  const most = Math.max(1, Math.floor((d.stackHeight + d.stackGap) / (high + d.stackGap) + 1e-9));
  const out: Part[] = [];
  for (const [i, first] of centred.entries()) {
    if (first.left === 0) continue;
    const shape = looks(first, { flip: false, turn: 0 });
    /** How each plate lies like the first one, the right way up and upside down. */
    const fitting = centred.slice(i).map((one) => {
      const way = (flip: boolean): Way | undefined => {
        if (one === first && !flip) return { flip, turn: 0 };
        if (one.left === 0) return undefined;
        return TURNS.map((turn) => ({ flip, turn })).find((w) => {
          const [wide, deep] = w.turn % 180 === 0 ? one.size : [one.size[1], one.size[0]];
          if (Math.abs(wide - first.size[0]) > 0.02 || Math.abs(deep - first.size[1]) > 0.02)
            return false;
          const [outline, ridges] = looks(one, w);
          return alike(outline, shape[0]) && alike(ridges, shape[1]);
        });
      };
      return { one, up: way(false), down: way(true) };
    });
    while (first.left > 0) {
      const tower: Manifold[] = [];
      while (tower.length < most) {
        const flip = tower.length % 2 === 1;
        const next = fitting.find((f) => f.one.left > 0 && (flip ? f.down : f.up));
        const way = flip ? next?.down : next?.up;
        if (!next || !way) break;
        next.one.left--;
        tower.push(put(next.one, way).translate([0, 0, tower.length * (high + d.stackGap)]));
      }
      out.push({ name: `stack-${out.length + 1}-of-${tower.length}`, solid: s.union(tower) });
    }
  }
  return out;
}
