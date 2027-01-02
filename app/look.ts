// The rows "Look" and "Filament" of a text, a picture or a label.
import type { FilamentChoice } from "../kit/ui/filaments.ts";
import { coloursOf } from "../kit/print/colour.ts";
import { draw } from "../kit/ui/icons.ts";
import { markLook } from "../kit/ui/marks.ts";
import { Rows } from "../kit/ui/rows.ts";
import { filamentsOf, type Design } from "../engine/design.ts";
import { h } from "./dom.ts";
import { toChoose } from "./filaments.ts";
import { icon } from "./icons.ts";
import { t } from "./lang.ts";

type Style = "engraved" | "raised" | "part" | "inlay";
export interface LookOf<S extends string> {
  style: S;
  /** As `filamentsOf` counts, from 0; -1 for a colour that is none of them. */
  filament: number;
  /** A picture split into colours. */
  split: boolean;
}

/** An own part is what has a filament of its own, standing out or flush. */
const styleOf = (look: "raised" | "engraved", own: boolean): Style =>
  look === "raised" ? (own ? "part" : "raised") : own ? "inlay" : "engraved";

/**
 * `put` gets the number of the filament only where one was chosen. With `plate` a label can lie
 * on a plate to swap, too.
 */
export function lookRows<S extends Style | "plate">(o: {
  id: string;
  help: string | undefined;
  plate: boolean;
  design: () => Design | undefined;
  get: () => LookOf<S> | undefined;
  put: (style: S, filament?: number) => void;
}): { element: HTMLElement; sync: () => void } {
  const rows = new Rows({ t });
  const now = () => o.get() ?? { style: "raised", filament: 0, split: false };
  const onPlate = () => now().style === "plate";
  // The text of a plate is a part of its own in any filament but the first.
  const isOwn = () =>
    now().style === "part" ||
    now().style === "inlay" ||
    (onPlate() && now().filament > 0 && (o.design()?.filaments.length ?? 0) > 1);
  const body = () => {
    const design = o.design();
    const [first] = design ? filamentsOf(design) : [];
    return first ? coloursOf(first) : [];
  };
  const all: FilamentChoice["all"] = () => {
    const design = o.design();
    if (!design) return [];
    // A plate has its text in one filament with it, unless another one is listed.
    return onPlate() && design.filaments.length < 2
      ? filamentsOf(design).slice(0, 1)
      : toChoose(design);
  };
  const [look, filament] = markLook<"plate">({
    ...{ rows, t, id: `${o.id}-filament`, all },
    object: { label: t("As the bin"), icon: () => icon("linked"), colours: body },
    get: () => {
      const { style, filament, split } = now();
      const look: "plate" | "raised" | "engraved" =
        style === "plate"
          ? "plate"
          : style === "raised" || style === "part"
            ? "raised"
            : "engraved";
      // No single one, and no filament of the list, is none of the choices.
      const none = split || (isOwn() && filament < 0);
      return { look, filament: none ? NaN : isOwn() ? filament : -1 };
    },
    put: (to) => {
      if (onPlate() && "filament" in to) o.put("plate" as S, Math.max(0, to.filament));
      else if ("filament" in to) {
        const look = now().style === "raised" || now().style === "part" ? "raised" : "engraved";
        const style = styleOf(look, to.filament >= 0) as S;
        if (to.filament < 0) o.put(style);
        else o.put(style, to.filament);
      } else if (to.look === "plate") o.put("plate" as S, isOwn() ? now().filament : 0);
      else o.put(styleOf(to.look, isOwn()) as S);
    },
    more: o.plate
      ? [
          {
            value: "plate",
            label: t("On a plate to swap"),
            inside: draw({ d: "M2 12h4v6h12v-6h4", fill: "M8 9h8v6H8Z" }),
          },
        ]
      : [],
    blocked: () => (now().split ? t("Each colour has its own filament.") : undefined),
    row: o.help === undefined ? {} : { help: t(o.help) },
  });
  if (look) look.dataset.key = `${o.id}-style`;
  if (filament) filament.dataset.key = `${o.id}-filament`;
  const element = h("div", { class: "rows" }, ...(look && filament ? [look, filament] : []));
  return {
    element,
    sync: () => {
      rows.sync(element);
    },
  };
}
