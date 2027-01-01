// The order of the settings on the page: none is forgotten and none is there twice.
import assert from "node:assert/strict";
import { forPlan } from "../app/plan-model.ts";
import { test } from "node:test";
import { HELD, heldBy, isExtra, LAYOUT, MARK_LAYOUT, OWN, there } from "../app/layout.ts";
import { edited } from "../app/state.ts";
import { binSize } from "../engine/bin.ts";
import { build } from "../engine/build.ts";
import { toDesign } from "../engine/design.ts";
import { ELEMENT_KEYS, elementApplies, elementField, type Element } from "../engine/elements.ts";
import { FIELD_KEYS, fieldOf, KINDS, type Field, type FieldKey } from "../engine/fields.ts";
import { wasm } from "../engine/testing.ts";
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
      const was = new Set(order.filter((k) => there(k, before, false)));
      for (const key of keys) {
        if (!was.has(key) || heldBy(key, before, false)) continue;
        for (const value of values(fieldOf(key))) {
          const after = edited(before, { [key]: value });
          for (const fault of above(order, key, (k) => {
            if (was.has(k) !== there(k, after, false)) return true;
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
  // `colour` is what designs up to version 1.1 have in place of `filament`; both and `style` are
  // the two rows of the kit's `markLook`, the filament below the look.
  assert.deepEqual([...marks, "colour", "filament", "style"].toSorted(), MARK_KEYS.toSorted());
  look(marks, markField, (k, m) => markApplies(k, m as unknown as Mark));
  look(ELEMENT_KEYS, elementField, (k, e) => elementApplies(k, e as unknown as Element));
  assert.deepEqual([...found], []);
});

const HELD_BY = {
  columns: { kind: "bin", columnsAt: [30] },
  rows: { kind: "bin", rowsAt: [30] },
  drain: { kind: "bin", thumbscrew: true },
  drainSize: { kind: "bin", thumbscrew: true, drain: true },
  restFeet: { kind: "bin", customSize: true, base: "flat" },
  floor: { kind: "bin", interior: "solid" },
  halfAt: { kind: "bin", width: 1.5, feet: "2" },
  joints: { kind: "baseplate" },
  joining: { kind: "baseplate" },
  jointClearance: { kind: "baseplate" },
  edgeHeight: { kind: "baseplate", stackPlates: true },
} as unknown as Record<FieldKey, object>;
/** What only the drawer plan rules out. */
const HELD_IN_PLAN = ["rimAround"] as const;
/** With it the plate is cut, and with the feet of a whole unit the half counts. */
const FREE = { baseplate: { width: 9 }, bin: { width: 1.5 } };

test("what is held is there, and changes nothing in the parts", async () => {
  assert.deepEqual(
    Object.keys(HELD).toSorted(),
    [...Object.keys(HELD_BY), ...HELD_IN_PLAN].toSorted(),
  );
  for (const [key, design] of Object.entries(HELD_BY) as [FieldKey, object][]) {
    const d = toDesign(design);
    assert.ok(heldBy(key, d, false) && there(key, d, false), key);
    const free = d.kind === "baseplate" ? FREE.baseplate : FREE.bin;
    assert.equal(heldBy(key, toDesign({ kind: d.kind, ...free }), false), undefined, key);
    const { parts } = await build(wasm, d);
    for (const value of values(fieldOf(key))) {
      const other = await build(wasm, toDesign({ ...design, [key]: value }));
      assert.deepEqual(
        other.parts.map((p) => p.positions),
        parts.map((p) => p.positions),
        key,
      );
    }
  }
});

test("what the drawer plan rules out has the value there that is shown", () => {
  const d = toDesign({ kind: "walls", wallStands: "rim", rimAround: true });
  for (const key of HELD_IN_PLAN) {
    assert.equal(heldBy(key, d, false), undefined, key);
    assert.ok(there(key, d, true), key);
    assert.equal(heldBy(key, d, true)?.value(d), forPlan(d)[key], key);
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
