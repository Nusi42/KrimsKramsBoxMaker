// The order of the settings on the page: none is forgotten and none is there twice.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LAYOUT, OWN } from "../app/layout.ts";
import { FIELD_KEYS, fieldOf, KINDS } from "../engine/fields.ts";

for (const { value: kind } of KINDS)
  test(`every setting of a ${kind} has one place on the page`, () => {
    const placed = LAYOUT[kind].flatMap((g) => g.keys).filter((k) => !k.startsWith("@"));
    assert.deepEqual(
      [...placed, ...OWN.filter((k) => fieldOf(k).kinds.includes(kind))].toSorted(),
      FIELD_KEYS.filter((k) => fieldOf(k).kinds.includes(kind)).toSorted(),
    );
  });
