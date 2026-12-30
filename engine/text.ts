// The words of the labels, as they are typed into one field.

/** The words between the semicolons; `\;` is a semicolon in a word, `\\` a backslash. */
export function labelWords(text: string): string[] {
  const words: string[] = [];
  let word = "";
  for (const [piece] of text.matchAll(/\\[;\\]|[^]/gu)) {
    if (piece === ";") {
      words.push(word);
      word = "";
    } else word += /^\\./.test(piece) ? piece.slice(1) : piece;
  }
  return [...words, word].map((w) => w.trim());
}
