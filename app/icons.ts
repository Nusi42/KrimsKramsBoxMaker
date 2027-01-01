// The page's own icons beside those of the kit.
import { COMMON, iconSet } from "../kit/ui/icons.ts";
import { h } from "./dom.ts";
import { t } from "./lang.ts";

const LEDGE = "M3 5h18v14H3Z";
const PLATE = "M3 4h18v16H3Z";
const CELL = "M4 4h16v16H4Z";
const HALVES = `${CELL}M12 4v16M4 12h16`;
const BY_ITSELF = "M4 4h16v16H4ZM8.5 16.5L12 7.5l3.5 9M9.7 13.5h4.6";
const AROUND = "M3 3h18v18H3ZM6 6v12h12V6Z";
const BETWEEN = "M2.5 5H5v14H2.5ZM19 5h2.5v14H19Z";
const FRONT = "M3 6h18v12H3Z";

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
  // One cell of a plate from above, with its floor.
  "plateStyle-frame": { d: CELL },
  "plateStyle-solid": { d: CELL, fill: "M7 7h10v10H7Z" },
  "plateStyle-skeleton": {
    d: CELL,
    fill: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z",
  },
  "plateStyle-weighted": {
    fill: "M3 3h18v18H3ZM7 7v4h4V7ZM13 7v4h4V7ZM7 13v4h4v-4ZM13 13v4h4v-4Z",
  },
  "plateGrid-1": { d: CELL },
  "plateGrid-2": { d: HALVES },
  "wallFeet-auto": { d: BY_ITSELF },
  "wallFeet-1": { d: CELL },
  "wallFeet-2": { d: HALVES },
  // A bin cut through.
  "base-standard": { fill: "M3 4h2.5v9h13V4H21v12h-2l-1 4H6l-1-4H3Z" },
  "base-lite": {
    fill: "M3 4h2.5v10h1.6l1 3.6h7.8l1-3.6h1.6V4H21v12h-2l-1 4H6l-1-4H3Z",
  },
  "base-flat": { fill: "M3 4h2.5v13.5h13V4H21v16H3Z" },
  "base-riser": { fill: "M3 4h2.5v10l2 6H6l-1-4H3ZM21 4h-2.5v10l-2 6H18l1-4h2Z" },
  "interior-compartments": { d: `${PLATE}M12 4v16M3 12h18` },
  "interior-holes": {
    d: PLATE,
    fill: "M8 6.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM16 6.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM8 13.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM16 13.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  },
  "interior-solid": { d: PLATE, fill: PLATE },
  "labelRows-all": { d: `${PLATE}M3 12h18`, fill: "M3 4h18v4H3ZM3 12h18v4H3Z" },
  "labelRows-back": { d: `${PLATE}M3 12h18`, fill: "M3 4h18v4H3Z" },
  // Walls from above, and the cells they stand on.
  "wallsAt-middle": { d: "M5 5h14v14H5Z", fill: "M10.5 2h3v20h-3Z" },
  "wallsAt-lines": { d: "M2 7.5h7v9H2ZM15 7.5h7v9h-7Z", fill: "M10.5 2h3v20h-3Z" },
  "wallStart-outer": { fill: AROUND },
  "wallStart-all": { fill: `${AROUND}M10.5 3h3v18h-3ZM3 10.5h18v3H3Z` },
  "wallStart-none": {
    fill: "M3 3h3v3H3ZM10.5 3h3v3h-3ZM18 3h3v3h-3ZM3 10.5h3v3H3ZM10.5 10.5h3v3h-3ZM18 10.5h3v3h-3ZM3 18h3v3H3ZM10.5 18h3v3h-3ZM18 18h3v3h-3Z",
  },
  // Two walls cut through, and the floor between them.
  "floorStyle-none": { fill: BETWEEN },
  "floorStyle-tiles": { fill: `${BETWEEN}M7 11h10v3h-1.5l-1 5h-5l-1-5H7Z` },
  "floorStyle-flat": { fill: `${BETWEEN}M7 15.5h10V19H7Z` },
  "handle-center": { d: FRONT, fill: "M8.5 10h7v4h-7Z" },
  "handle-left": { d: FRONT, fill: "M5.5 10h6v4h-6Z" },
  "handle-right": { d: FRONT, fill: "M12.5 10h6v4h-6Z" },
  "handle-none": { d: FRONT },
  "cornerShape-none": { d: CELL },
  "cornerShape-slanted": { d: "M9 4h6l5 5v6l-5 5H9l-5-5V9Z" },
  "cornerShape-round": {
    d: "M10 4h4a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-4a6 6 0 0 1 6-6Z",
  },
  "cornerShape-notch": { d: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5Z" },
  // A floor cut through at a screw.
  "mountHoles-none": { fill: "M2 8h20v8H2Z" },
  "mountHoles-plain": { fill: "M2 8h8v8H2ZM14 8h8v8h-8Z" },
  "mountHoles-countersunk": { fill: "M2 8h4l4 5v3H2ZM22 8h-4l-4 5v3h8Z" },
  "mountHoles-counterbore": { fill: "M2 8h4v4h4v4H2ZM22 8h-4v4h-4v4h8Z" },
  // Two pieces of a plate from above: a key of its own across the seam, or a tab of one of them.
  "joining-keys": { d: "M3 5h18v14H3ZM12 5v6M12 13v6", fill: "M7 8l5 3 5-3v8l-5-3-5 3Z" },
  "joining-click": {
    d: "M12 5h9v14h-9",
    fill: "M2.3 4.3H12v6.2h2.5V7.3h3.7v9.4h-3.7v-3.2H12v6.2H2.3Z",
  },
  "feet-auto": { d: BY_ITSELF },
  "feet-1": { d: CELL },
  "feet-2": { d: HALVES },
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
