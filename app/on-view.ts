// How the parts of a preview are shown in the 3D view.
import type { Look, Shown } from "../kit/view/solids.ts";
import type { Preview } from "./worker.ts";

/** From the front right, from above. */
export const HOME: Look = { turn: -0.55, tilt: 0.62 };

/** Every part in its filament's colour; those without one in the page's own. */
export const shownIn = ({ parts, seen }: Pick<Preview, "parts" | "seen">): Shown[] =>
  seen.map((one, i) => ({
    ...one,
    regions: parts[i]?.regions ?? [],
    colour: parts[i]?.colour ?? (parts[i]?.inPlace ? "--part-second" : "--part"),
    ...(parts[i]?.finish && { finish: parts[i].finish }),
    ...(parts[i]?.grew && { grew: parts[i].grew }),
  }));
