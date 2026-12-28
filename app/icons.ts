// The page's own icons, drawn on a square of 24. `fill` is solid, `d` a line.
import { h, svg } from "./dom.ts";

interface Icon {
  d?: string;
  fill?: string;
}

const CUBE = "M12 3l8 4.5v9L12 21l-8-4.5v-9ZM4 7.5l8 4.5 8-4.5M12 12v9";
const LEDGE = "M3 5h18v14H3Z";

const ICONS = {
  undo: { d: "M9 14L4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3" },
  redo: { d: "M15 14l5-5-5-5M20 9H10a5.5 5.5 0 0 0 0 11h3" },
  auto: { d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", fill: "M12 3a9 9 0 0 1 0 18Z" },
  light: {
    d: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8",
  },
  dark: { d: "M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z" },
  help: { d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5.5M12 7.5v.01" },
  about: {
    d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7M12 16.8v.01",
  },
  language: {
    d: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18",
  },
  menu: { fill: "M3 10h4v4H3ZM10 10h4v4h-4ZM17 10h4v4h-4Z" },
  copy: { d: "M9 9h11v11H9ZM15 9V4H4v11h5" },
  remove: { d: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" },
  open: { d: "M3 19V5h6l2 3h8v3M3 19l3-8h15l-3 8Z" },
  store: { d: "M4 4h12l4 4v12H4ZM8 4v5h7V4M8 20v-6h8v6" },
  back: { d: "M15 5l-7 7 7 7" },
  view: { d: CUBE },
  // Where the 3D view looks from: that face is solid.
  home: { d: CUBE },
  front: { d: CUBE, fill: "M4 7.5l8 4.5v9l-8-4.5Z" },
  top: { d: CUBE, fill: "M12 3l8 4.5-8 4.5-8-4.5Z" },
  below: {
    d: "M12 3l8 4.5v9L12 21l-8-4.5v-9ZM4 16.5l8-4.5 8 4.5M12 12V3",
    fill: "M12 12l8 4.5-8 4.5-8-4.5Z",
  },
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
  "feet-1": { d: "M4 4h16v16H4Z" },
  "feet-2": { d: "M4 4h16v16H4ZM12 4v16M4 12h16" },
  "feet-4": { d: "M4 4h16v16H4ZM8 4v16M12 4v16M16 4v16M4 8h16M4 12h16M4 16h16" },
  "dotShape-round": {
    fill: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM16 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM16 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  },
  "dotShape-square": { fill: "M5 5h6v6H5ZM13 5h6v6h-6ZM5 13h6v6H5ZM13 13h6v6h-6Z" },
  "dotShape-lines": { fill: "M4 6h16v3H4ZM4 11h16v2H4ZM4 15h16v4H4Z" },
} as const satisfies Record<string, Icon>;

export type IconName = keyof typeof ICONS;
export const hasIcon = (name: string): name is IconName => name in ICONS;

/** An icon beside or in place of words; what it is on has to say what it means. */
export function icon(name: IconName): SVGSVGElement {
  const { d, fill }: Icon = ICONS[name];
  return svg(
    "svg",
    { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true" },
    ...(fill === undefined ? [] : [svg("path", { class: "solid", d: fill })]),
    ...(d === undefined ? [] : [svg("path", { d })]),
  );
}

/** A button that does something, with its words or with an icon that means them. */
export function does(text: string, run: () => void, as?: IconName): HTMLButtonElement {
  const b = as
    ? h("button", { type: "button", class: "square", "aria-label": text, title: text }, icon(as))
    : h("button", { type: "button" }, text);
  b.addEventListener("click", run);
  return b;
}
