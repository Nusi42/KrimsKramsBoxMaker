// How much a print takes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { estimate, printedVolume } from "./estimate.ts";

test("a thin wall is printed solid, a block mostly hollow", () => {
  // 1 mm thick, 100 by 100 mm; and a cube of 100 mm.
  assert.equal(printedVolume(10_000, 20_400), 10_000);
  const cube = printedVolume(1e6, 6e4);
  assert.ok(cube > 0.15e6 && cube < 0.25e6);
});

test("weight and time grow with what is laid down, and each print takes a start", () => {
  const { weight, time } = estimate(9 * 3600);
  assert.ok(Math.abs(weight - 40.176) < 1e-6);
  assert.equal(time, 66);
  assert.equal(estimate(9 * 3600, 3).time, 78);
});
