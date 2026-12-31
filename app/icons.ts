// The page's own icons beside those of the kit.
import { COMMON, iconSet } from "../kit/ui/icons.ts";
import { h } from "./dom.ts";
import { t } from "./lang.ts";

const LEDGE = "M3 5h18v14H3Z";
const PLATE = "M3 4h18v16H3Z";

export const icons = iconSet({
  // Where the 3D view looks from at first.
  home: COMMON.cube,
  about: {
    d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7M12 16.8v.01",
  },
  copy: { d: "M9 9h11v11H9ZM15 9V4H4v11h5" },
  back: { d: "M15 5l-7 7 7 7" },
  linked: { d: "M10 8H7a4 4 0 0 0 0 8h3M14 8h3a4 4 0 0 1 0 8h-3M8.5 12h7" },
  unlinked: { d: "M9 8H7a4 4 0 0 0 0 8h2M15 8h2a4 4 0 0 1 0 8h-2" },
  // Settings, as `key-value`.
  "holeShape-circle": { d: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z" },
  "holeShape-hexagon": { d: "M8 5h8l4 7-4 7H8l-4-7Z" },
  "holeShape-rectangle": { d: "M4 7h16v10H4Z" },
  "lip-standard": { fill: "M4 22V2h3l11 8v4l-7 5v3Z" },
  "lip-slim": { fill: "M4 22V2h3l5 5v15Z" },
  "lip-none": { fill: "M4 22V9h6v13Z" },
  "label-none": { d: LEDGE },
  "label-full": { d: LEDGE, fill: "M3 5h18v5H3Z" },
  "label-left": { d: LEDGE, fill: "M3 5h8v5H3Z" },
  "label-center": { d: LEDGE, fill: "M8 5h8v5H8Z" },
  "label-right": { d: LEDGE, fill: "M13 5h8v5h-8Z" },
  // The grid in the plate, with what is left over beside it.
  "borderX-center": { d: PLATE, fill: "M7 4h10v16H7Z" },
  "borderX-start": { d: PLATE, fill: "M3 4h11v16H3Z" },
  "borderX-end": { d: PLATE, fill: "M10 4h11v16H10Z" },
  "borderY-center": { d: PLATE, fill: "M3 8h18v8H3Z" },
  "borderY-start": { d: PLATE, fill: "M3 11h18v9H3Z" },
  "borderY-end": { d: PLATE, fill: "M3 4h18v9H3Z" },
  "feet-auto": { d: "M4 4h16v16H4ZM8.5 16.5L12 7.5l3.5 9M9.7 13.5h4.6" },
  "feet-1": { d: "M4 4h16v16H4Z" },
  "feet-2": { d: "M4 4h16v16H4ZM12 4v16M4 12h16" },
  "feet-4": { d: "M4 4h16v16H4ZM8 4v16M12 4v16M16 4v16M4 8h16M4 12h16M4 16h16" },
  "dotShape-round": {
    fill: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM16 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM16 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  },
  "dotShape-square": { fill: "M5 5h6v6H5ZM13 5h6v6h-6ZM5 13h6v6H5ZM13 13h6v6h-6Z" },
  "dotShape-lines": { fill: "M4 6h16v3H4ZM4 11h16v2H4ZM4 15h16v4H4Z" },
});

export const { icon, has: hasIcon } = icons;
export type IconName = Parameters<typeof icon>[0];

/** A button that does something, with its words or with an icon that means them. */
export function does(text: string, run: () => void, as?: IconName): HTMLButtonElement {
  if (as) return icons.does(as, t(text), run);
  const b = h("button", { type: "button" }, text);
  b.addEventListener("click", run);
  return b;
}
