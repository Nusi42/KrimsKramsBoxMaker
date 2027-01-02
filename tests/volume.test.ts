// The volume of a bin in words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { roughVolume } from "../app/volume.ts";

test("a volume is told in millilitres or fluid ounces", () => {
  const said = (mm3: number, unit: "mm" | "in") => roughVolume(mm3, unit).replaceAll("\u00a0", " ");
  assert.equal(said(211_600, "mm"), "212 ml");
  assert.equal(said(4_240, "mm"), "4.2 ml");
  assert.equal(said(29_573.5, "in"), "1 fl oz");
  assert.equal(said(1_000_000, "in"), "34 fl oz");
});
