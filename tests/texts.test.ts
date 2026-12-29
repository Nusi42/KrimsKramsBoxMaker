// The languages: every text is translated, with its values, and none is forgotten.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { allTexts } from "../app/texts.ts";
import { wordFaults } from "../kit/testing/words.ts";

const texts = allTexts();

/** The strings of a source file that read like a sentence, with `{n}` for their values. */
function sentences(source: string): string[] {
  const code = source.replace(/^\s*(\/\/|\*|\/\*).*$/gm, "");
  return [...code.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)]
    .map((m) => {
      let n = 0;
      return (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, () => `{${n++}}`);
    })
    .filter((s) => /^(\{0\} |[A-Z]).* .* .*\.$/.test(s));
}

test("what the engine says is among the texts to translate", () => {
  const engine = new URL("../engine/", import.meta.url);
  const missing = readdirSync(engine)
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "testing.ts")
    .flatMap((f) => sentences(readFileSync(new URL(f, engine), "utf8")))
    .filter((s) => !texts.includes(s.replaceAll("\\\\", "\\")));
  assert.deepEqual(missing, []);
});

test("every language has every text and no other", () => {
  assert.deepEqual(wordFaults(texts, "app/lang"), []);
});
