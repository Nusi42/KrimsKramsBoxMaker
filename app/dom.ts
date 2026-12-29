// Makes elements with their texts in the page's language; what the kit makes,
// it leaves as it is.
import * as kit from "../kit/ui/dom.ts";
import { SPOKEN, t } from "./lang.ts";

export { arrowWay, byId, follow, placeIn, redraw } from "../kit/ui/dom.ts";

const said = (attributes: kit.Attributes): kit.Attributes =>
  Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => [
      key,
      SPOKEN.has(key) && typeof value === "string" ? t(value) : value,
    ]),
  );
const words = (children: (Node | string)[]) =>
  children.map((c) => (typeof c === "string" ? t(c) : c));

export const h = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: kit.Attributes = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] => kit.h(tag, said(attributes), ...words(children));

export const svg = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: kit.Attributes = {},
  ...children: (Node | string)[]
): SVGElementTagNameMap[K] => kit.svg(tag, said(attributes), ...words(children));

/** Makes a drawn shape work like a checkbox, with the mouse and the keyboard. */
export const toggles: typeof kit.toggles = (shape, label, ...rest) =>
  kit.toggles(shape, t(label), ...rest);
