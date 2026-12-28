// Writes engine/fonts.ts: the letters of the label fonts as outlines. Run it
// with `npm run fonts` after changing the list below or updating a font.
import { readFileSync, writeFileSync } from "node:fs";
import opentype from "opentype.js";
import { decompress } from "wawoff2";

/** Bold ones: thin strokes get lost in print. */
const FONTS = {
  rounded: ["nunito", 800],
  sans: ["inter", 700],
  narrow: ["oswald", 600],
  slab: ["roboto-slab", 700],
  hand: ["caveat", 700],
  stencil: ["saira-stencil-one", 400],
};
/** Every outline is scaled so that a capital is this high. */
const CAP = 600;

const letters = [];
for (let c = 0x21; c <= 0xff; c++)
  if ((c <= 0x7e || c >= 0xa1) && c !== 0xad) letters.push(String.fromCodePoint(c));
letters.push("Œ", "œ", "–", "—", "‘", "’", "“", "”", "„", "•", "…", "€");

const fonts = {};
for (const [name, [family, weight]] of Object.entries(FONTS)) {
  const file = `node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`;
  const bytes = Uint8Array.from(await decompress(readFileSync(file)));
  const font = opentype.parse(bytes.buffer);
  const box = font.charToGlyph("H").getBoundingBox();
  const scale = CAP / box.y2;
  const n = (v) => Math.round(v * scale);
  const glyphs = {};
  const missing = [];
  for (const letter of [" ", ...letters]) {
    const glyph = font.charToGlyph(letter);
    if (glyph.index === 0) {
      missing.push(letter);
      continue;
    }
    let [x, y] = [0, 0];
    const path = glyph.path.commands.map((c) => {
      const p = [c.x1, c.y1, c.x2, c.y2, c.x, c.y].filter((v) => v !== undefined).map(n);
      // Every point is given from the end of the piece before it, which is shorter.
      const text = p
        .map((v, i) => v - (i % 2 === 0 ? x : y))
        .join(" ")
        .replaceAll(" -", "-");
      if (p.length > 0) [x, y] = p.slice(-2);
      return c.type === "L" && text === "0 0" ? "" : c.type.toLowerCase() + text;
    });
    glyphs[letter] = `${n(glyph.advanceWidth)}${path.join("")}`;
  }
  if (missing.length > 0) console.log(`${family} lacks ${missing.join(" ")}`);
  fonts[name] = glyphs;
}
const kind = Object.entries(fonts)
  .map(([name, glyphs]) => `  ${name}: ${JSON.stringify(glyphs)},`)
  .join("\n");
writeFileSync(
  "engine/fonts.ts",
  `// Written by scripts/fonts.mjs; do not edit.\n
/** The height of a capital. */
export const CAPITAL = ${CAP};
/** Each letter: its step to the next, then its outline as in an SVG path, y up. */
export const OUTLINES: Record<string, Record<string, string>> = {\n${kind}\n};\n`,
);
