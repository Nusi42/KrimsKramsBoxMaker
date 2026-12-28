import assert from "node:assert/strict";
import { test } from "node:test";
import { historyEntry } from "../lib/history-entry.mjs";

const HISTORY = "# History\nNote.\n\n## v1.2.0 — 2026-01-02\n\n- New.\n\n## v1.1.0\n\n- Old.\n";

test("an entry ends where the next version begins", () => {
  assert.equal(historyEntry(HISTORY, "1.2.0"), "- New.");
  assert.equal(historyEntry(HISTORY, "1.1.0"), "- Old.");
});

test("a version without an entry, or only the start of one, gives nothing", () => {
  assert.equal(historyEntry(HISTORY, "1.2"), "");
  assert.equal(historyEntry(HISTORY, "1.3.0"), "");
});
