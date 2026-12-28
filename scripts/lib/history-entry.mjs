/**
 * The text below a version's `## vX.Y.Z` heading, up to the next version;
 * empty when the version has no entry.
 *
 * @param {string} history the text of HISTORY.md
 * @param {string} version
 */
export function historyEntry(history, version) {
  const sections = history.split(/^(?=## v\d)/m);
  const own = sections.find((s) => s.split(/\s/, 2)[1] === `v${version}`);
  return own?.replace(/^.*\r?\n?/, "").trim() ?? "";
}
