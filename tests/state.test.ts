// What the page works on, without the page: work as released versions kept it, and going from
// one kind of part to another.
import assert from "node:assert/strict";
import { test } from "node:test";
import { HOLDER, samePrint } from "../app/filaments.ts";
import { toDesign, type Design } from "../engine/design.ts";
import { inOne, removed } from "../kit/work/filaments.ts";

const small = new Map<string, string>();
const stand = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, { value, configurable: true });
stand("VERSION", "1.5.0");
stand("localStorage", {
  getItem: (key: string) => small.get(key) ?? null,
  setItem: (key: string, text: string) => small.set(key, text),
});
stand("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
stand("addEventListener", () => undefined);
stand("document", {
  documentElement: { dataset: {}, lang: "en" },
  addEventListener: () => undefined,
  hidden: false,
});
// It looks at the page while it is loaded.
const { State } = await import("../app/state.ts");

/** The state at a visit with this in the browser. */
async function visit(work: object | undefined, preferences?: object) {
  small.clear();
  if (preferences)
    small.set("KrimsKramsBoxMaker.preferences", JSON.stringify({ unit: "mm", ...preferences }));
  const all = new Map<string, unknown>([["work-1", work]]);
  const state = await State.start({
    store: {
      keep: (key, value) => {
        all.set(key, value);
        return Promise.resolve();
      },
      kept: (key) => Promise.resolve(all.get(key)),
    },
    changed: () => undefined,
    lost: () => undefined,
  });
  state.followTheme();
  return state;
}
/** As version 1.4 kept it. */
const before = (more: object) => ({
  ...{ format: 1, program: "KrimsKramsBoxMaker", version: "1.4.0" },
  ...{ design: { kind: "bin", width: 3 }, others: [], units: { pitch: 42, unitHeight: 7 } },
  ...more,
});
const said = ({ pitch, material, filaments }: Design) => ({ pitch, material, filaments });
const RED = ["#ff0000", "#ffffff"];
const USUAL = ["#43484e", "#f4efe6"];

test("a part of version 1.4 that nobody set anything on begins anew, on the grid of now", async () => {
  const work = before({
    design: { kind: "bin", width: 3, pitch: 50 },
    others: [{ kind: "baseplate" }],
    units: { pitch: 50, unitHeight: 7 },
  });
  const plain = await visit(work);
  plain.go("baseplate");
  assert.deepEqual(said(plain.work.design), { pitch: 50, material: "petg", filaments: USUAL });
  const own = await visit(work, { filaments: RED });
  own.go("baseplate");
  assert.equal(own.work.design.pitch, 50);
  assert.deepEqual(own.work.design.filaments, RED);
});

test("work of version 1.4 is shown in the filaments it had, and weighed as before", async () => {
  const plan = {
    ...{ width: 300, depth: 200 },
    items: [
      { x: 0, y: 0, design: { kind: "bin" } },
      { x: 2, y: 0, design: { kind: "bin", filaments: ["#00ff00"] } },
    ],
  };
  const { work } = await visit(before({ plan }), { filaments: RED });
  assert.deepEqual(said(work.design), { pitch: 42, material: "pla", filaments: RED });
  assert.deepEqual(
    work.plan.items.map((i) => [i.design.filaments, i.design.material]),
    [
      [[], "pla"],
      [["#00ff00"], "pla"],
    ],
  );
});

test("a part whose filaments were chosen keeps them, on the grid of now", async () => {
  const state = await visit(undefined);
  state.set({ filaments: RED });
  state.go("baseplate");
  state.set({ filaments: ["#0000ff", "#ffffff"] });
  state.set({ pitch: 50 });
  state.go("bin");
  assert.deepEqual(said(state.work.design), { pitch: 50, material: "petg", filaments: RED });
});

test("a design from a file stays as it is there, until it is reset", async () => {
  const state = await visit(undefined);
  const file = toDesign({ kind: "baseplate", pitch: 50, bedWidth: 180, bedDepth: 180 });
  state.open(file, { name: "Theirs", untouched: false, opened: true });
  state.go("bin");
  state.go("baseplate");
  assert.deepEqual(state.work.design, file);
  state.reset();
  state.go("bin");
  state.set({ pitch: 45 });
  state.go("baseplate");
  assert.equal(state.work.design.pitch, 45);
  state.undo();
  state.undo();
  state.undo();
  state.undo();
  assert.deepEqual(state.work.design, file);
});

test("a label that is not shown loses a deleted filament as well", () => {
  const all = ["#000000", "#ffffff", "#ff0000"];
  for (const label of ["none", "full"])
    for (const filaments of [all, all.slice(0, 2)]) {
      const d = toDesign({ kind: "bin", label, labelText: "A", labelStyle: "inlay", filaments });
      const after = removed(HOLDER, d, 1);
      assert.deepEqual([after.labelStyle, after.labelFilament], ["engraved", 1], label);
    }
});

test("one filament leaves alone what is in one already", () => {
  const label = { label: "full", labelText: "A" };
  const mark = { text: "A", on: "front", size: 20 };
  const same = (more: object) => {
    const d = toDesign({ kind: "bin", ...more });
    return samePrint(d, inOne(HOLDER, d));
  };
  const two = { filaments: RED };
  assert.ok(same({ ...two, marks: [{ ...mark, style: "part", filament: 1 }] }));
  assert.ok(same({ ...two, marks: [{ ...mark, style: "raised", filament: 2 }] }));
  assert.ok(same({ ...two, marks: [{ ...mark, style: "part", colour: RED[0] }] }), "by colour");
  assert.ok(same({ ...two, ...label, labelStyle: "part", labelFilament: 1 }));
  assert.ok(same({ ...label, labelStyle: "plate" }));
  assert.ok(same({ ...two, labelStyle: "inlay" }), "no label");
  assert.ok(!same({ ...two, marks: [{ ...mark, style: "part", filament: 2 }] }));
  assert.ok(!same({ ...two, ...label, labelStyle: "plate" }));
  assert.ok(!same({ ...two, ...label, labelStyle: "inlay" }));
});

test("the price that version 1.5 kept among the preferences is still there", async () => {
  const state = await visit(undefined, { price: 24.5 });
  assert.equal(state.price.get(), 24.5);
  state.price.put(20);
  assert.equal(small.get("KrimsKramsBoxMaker.price"), "20");
});
