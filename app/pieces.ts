// What the lists of texts, pictures and elements in the settings have in
// common: one of them is chosen, and can be copied and removed.
import { h } from "./dom.ts";
import { does } from "./icons.ts";

/** A place in a drawing as it is kept: to a tenth of a millimetre. */
export const toTenth = (mm: number): number => Math.round(mm * 10) / 10;

/** The chosen one of a list that may have become shorter. */
export const within = (chosen: number, all: readonly unknown[]): number =>
  Math.max(0, Math.min(chosen, all.length - 1));

/** A button for each, to choose it. */
export const choices = (
  names: readonly string[],
  chosen: number,
  choose: (index: number) => void,
): HTMLButtonElement[] =>
  names.map((name, i) => {
    const b = h("button", { type: "button", "aria-pressed": String(i === chosen) }, name);
    b.addEventListener("click", () => {
      choose(i);
    });
    return b;
  });

/** The buttons for the chosen one; `replace` takes the new list and which one is chosen then. */
export const copyAndRemove = <T>(
  now: () => { all: readonly T[]; chosen: number },
  replace: (all: readonly T[], choose: number) => void,
): HTMLButtonElement[] => [
  does(
    "Copy it",
    () => {
      const { all, chosen } = now();
      const one = all[chosen];
      if (one !== undefined) replace([...all, one], all.length);
    },
    "copy",
  ),
  does(
    "Remove it",
    () => {
      const { all, chosen } = now();
      replace(all.toSpliced(chosen, 1), Math.max(0, chosen - 1));
    },
    "remove",
  ),
];
