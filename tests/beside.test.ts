// Where a figure lies while the keyboard of a phone covers part of the page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { besideKeyboard } from "../app/beside.ts";

test("a figure never covers the row it explains", () => {
  const seen = { top: 300, bottom: 780 };
  const high = 100;
  for (let top = 300; top <= 740; top += 20) {
    const row = { top, bottom: top + 40 };
    const y = besideKeyboard(seen, row, high);
    assert.ok(y >= seen.top && y + high <= seen.bottom, `out of sight at ${top}`);
    assert.ok(y + high <= row.top || y >= row.bottom, `over the row at ${top}`);
  }
});
