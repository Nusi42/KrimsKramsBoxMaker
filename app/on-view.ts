// How the parts of a preview are shown in the 3D view.
import type { Look, Shown } from "../kit/view/solids.ts";
import type { Preview } from "./worker.ts";

/** From the front right, from above. */
export const HOME: Look = { turn: -0.55, tilt: 0.62 };

/** Every part in its filament's colour; those without one in the page's own. */
export const shownIn = ({ parts, edges }: Preview): Shown[] =>
  parts.map((p, i) => ({
    positions: p.positions,
    triangles: p.triangles,
    regions: p.regions,
    edges: edges[i] ?? new Float32Array(),
    colour: p.colour ?? (p.inPlace ? "--part-second" : "--part"),
  }));
