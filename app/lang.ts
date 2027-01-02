// The page's language. Everything is written in English in the code; `t` puts
// another language's words in its place where the elements are made (dom.ts).
// A text with values in it is found by its pattern: `{0} parts`.
import { PSEUDO, setDirection } from "../kit/ui/lang.ts";
import { pageLanguage, type Words } from "../kit/ui/words.ts";
import { allTexts } from "./texts.ts";

const page = pageLanguage(
  "KrimsKramsBoxMaker.language",
  import.meta.glob<Words>("./lang/*.json", { eager: true, import: "default" }),
);
export const { language, changeLanguage } = page;

/** What the kit says is in each of its languages alike. */
const ofKit = import.meta.glob<Words>("../kit/words/de.json", { eager: true, import: "default" });
const words = new Map(
  language === PSEUDO
    ? [...allTexts(), ...Object.values(ofKit).flatMap((all) => Object.keys(all))].map((text) => [
        text,
        `⟦${text}⟧`,
      ])
    : Object.entries(page.words),
);

/** Texts with values, those with the most words of their own first. */
const patterns = [...words]
  .filter(([text]) => text.includes("{0}"))
  .map(([text, to]) => ({
    to,
    own: text.replace(/\{\d\}/g, "").length,
    find: new RegExp(
      `^${text.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "([^]+?)")}$`,
    ),
  }))
  .sort((a, b) => b.own - a.own);

function known(text: string): string | undefined {
  const same = words.get(text);
  if (same !== undefined) return same;
  for (const { find, to } of patterns) {
    const values = find.exec(text)?.slice(1).map(value);
    if (values) return to.replace(/\{(\d)\}/g, (_, i: string) => values[Number(i)] ?? "");
  }
  return undefined;
}

/** A value may be a text, or several with commas between them; each is looked up by itself first. */
function value(text: string): string {
  const parts = text.split(", ").map((part) => known(part));
  if (parts.length > 1 && parts.every((part) => part !== undefined)) return parts.join(", ");
  return known(text) ?? text;
}

/** The text in the page's language, with the values in their places; as it is without a translation. */
export const t = (text: string, ...values: (string | number)[]): string =>
  (words.size === 0 ? text : (known(text) ?? text)).replace(/\{(\d)\}/g, (place, i: string) =>
    String(values[Number(i)] ?? place),
  );

/** The attributes of an element that people read or hear. */
export const SPOKEN: ReadonlySet<string> = new Set(["aria-label", "title", "alt", "data-word"]);

/** Translates what index.html itself holds, and sets the direction to read in. */
export function translatePage(): void {
  setDirection(language);
  const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = all.nextNode(); n; n = all.nextNode()) {
    const text = n.textContent?.trim().replace(/\s+/g, " ") ?? "";
    if (text !== "" && n.parentElement?.tagName !== "SCRIPT") n.textContent = t(text);
  }
  for (const e of document.body.querySelectorAll("*"))
    for (const name of SPOKEN) {
      const text = e.getAttribute(name);
      if (text !== null) e.setAttribute(name, t(text));
    }
}
