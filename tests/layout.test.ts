// The order of the settings on the page: none is forgotten and none is there twice.
import assert from "node:assert/strict";
import { test } from "node:test";
import { heldBy, isExtra, LAYOUT, MARK_LAYOUT, OWN, there } from "../app/layout.ts";
import { edited } from "../app/state.ts";
import { binSize } from "../engine/bin.ts";
import { toDesign } from "../engine/design.ts";
import { ELEMENT_KEYS, elementApplies, elementField, type Element } from "../engine/elements.ts";
import {
  applies,
  FIELD_KEYS,
  fieldOf,
  KINDS,
  type Field,
  type FieldKey,
} from "../engine/fields.ts";
import { MARK_KEYS, markApplies, markField, type Mark } from "../engine/marks.ts";

for (const { value: kind } of KINDS)
  test(`every setting of a ${kind} has one place on the page`, () => {
    const placed = LAYOUT[kind].flatMap((g) => g.keys).filter((k) => !k.startsWith("@"));
    assert.deepEqual(
      [...placed, ...OWN.filter((k) => fieldOf(k).kinds.includes(kind))].toSorted(),
      FIELD_KEYS.filter((k) => fieldOf(k).kinds.includes(kind)).toSorted(),
    );
  });

// A control changes only what lies below it, so that nothing moves away from under the
// pointer and a cause is read before its effect. `HELD` settings stay, disabled.
let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const of = <T>(all: readonly T[]): T => all[Math.floor(random() * all.length)] as T;

/** Values to try for a setting: enough to reach what depends on it. */
function values(field: Field): readonly unknown[] {
  switch (field.type) {
    case "bool":
      return [true, false];
    case "choice":
      return field.options.map((o) => o.value);
    case "number":
      return [field.min, field.default, Math.min(field.max, field.default + field.step * 3)];
    case "lengths":
      return [[], [30]];
    case "text":
      return ["", "A"];
    case "set":
      return [[], ["0.0"]];
    default:
      return [field.default];
  }
}
/** Settings above `key`, in the order of the page, that something is said about. */
function above<K extends string>(
  order: readonly K[],
  key: K,
  differs: (other: K) => boolean,
): string[] {
  return order.slice(0, order.indexOf(key)).flatMap((k) => (differs(k) ? [`${key}: ${k}`] : []));
}

for (const { value: kind } of KINDS)
  test(`a control of a ${kind} changes nothing above it`, () => {
    const order = LAYOUT[kind].flatMap((g) => g.keys);
    const keys = order.filter((k) => !isExtra(k));
    const found = new Set<string>();
    for (let n = 0; n < 150; n++) {
      const start = Object.fromEntries(
        keys.filter(() => random() < 0.35).map((k) => [k, of(values(fieldOf(k)))]),
      );
      const before = toDesign({ ...start, kind });
      const was = new Set(order.filter((k) => there(k, before)));
      for (const key of keys) {
        if (!was.has(key) || heldBy(key, before)) continue;
        for (const value of values(fieldOf(key))) {
          const after = edited(before, { [key]: value });
          for (const fault of above(order, key, (k) => {
            if (was.has(k) !== there(k, after)) return true;
            return (
              !isExtra(k) && was.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k])
            );
          }))
            found.add(fault);
        }
      }
    }
    assert.deepEqual([...found], []);
  });

test("a control of a text, picture or element changes nothing above it", () => {
  const found = new Set<string>();
  const look = <K extends string>(
    order: readonly K[],
    field: (key: K) => Field,
    there: (key: K, of: Record<string, unknown>) => boolean,
  ) => {
    for (let n = 0; n < 200; n++) {
      const before = Object.fromEntries(order.map((k) => [k, of(values(field(k)))]));
      for (const key of order)
        for (const value of there(key, before) ? values(field(key)) : []) {
          const after = { ...before, [key]: value };
          for (const fault of above(order, key, (k) => there(k, before) !== there(k, after)))
            found.add(fault);
        }
    }
  };
  const marks = MARK_LAYOUT.flatMap((g) => g.keys);
  assert.deepEqual(marks.toSorted(), MARK_KEYS.toSorted());
  look(marks, markField, (k, m) => markApplies(k, m as unknown as Mark));
  look(ELEMENT_KEYS, elementField, (k, e) => elementApplies(k, e as unknown as Element));
  assert.deepEqual([...found], []);
});

test("what is held is there, and has no effect of its own", () => {
  for (const [key, design] of Object.entries({
    columns: { kind: "bin", columnsAt: [30] },
    rows: { kind: "bin", rowsAt: [30] },
    drain: { kind: "bin", thumbscrew: true },
    drainSize: { kind: "bin", thumbscrew: true, drain: true },
    restFeet: { kind: "bin", customSize: true, base: "flat" },
    edgeHeight: { kind: "baseplate", stackPlates: true },
  }) as [FieldKey, object][]) {
    const d = toDesign(design);
    assert.ok(heldBy(key, d) && there(key, d) && !applies(key, d), key);
    assert.equal(heldBy(key, toDesign({ kind: d.kind })), undefined, key);
  }
});

test("the height stays when it is given in another way", () => {
  const d = toDesign({ kind: "bin", heightUnits: 10 });
  const { body } = binSize(d);
  let now = d;
  for (const heightMode of ["body", "total", "inside", "units"] as const) {
    now = edited(now, { heightMode });
    assert.ok(Math.abs(binSize(now).body - body) < 0.02, heightMode);
  }
  assert.equal(now.heightUnits, 10);
});
