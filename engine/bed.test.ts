// What is known of the user's print bed: parts lie on it, or it is said that they do not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, TOO_LARGE } from "./build.ts";
import { fitsBed } from "./parts.ts";
import { design, wasm } from "./testing.ts";

const bed = (bedWidth: number, bedDepth: number) => ({ bedWidth, bedDepth });

test("a part fits on a bed either way round", () => {
  assert.ok(fitsBed(100, 200, bed(200, 100)));
  assert.ok(!fitsBed(150, 150, bed(200, 100)));
});

test("a part without room on the bed is told, once the bed is known", async () => {
  const d = design({ width: 5, depth: 1 });
  assert.ok(!(await build(wasm, d)).notes.includes(TOO_LARGE));
  assert.ok(!(await build(wasm, d, { bed: bed(180, 220) })).notes.includes(TOO_LARGE));
  assert.ok((await build(wasm, d, { bed: bed(180, 180) })).notes.includes(TOO_LARGE));
  const plate = { kind: "baseplate", width: 5, depth: 1, bedWidth: 180, bedDepth: 180 } as const;
  const small = { bed: bed(180, 180) };
  assert.ok(!(await build(wasm, design(plate), small)).notes.includes(TOO_LARGE));
  assert.ok(
    (await build(wasm, design({ ...plate, split: false }), small)).notes.includes(TOO_LARGE),
  );
});

test("the parts are laid out on the bed where they fit", async () => {
  const d = design({ kind: "walls", width: 3, depth: 3 });
  const size = async (b?: ReturnType<typeof bed>) => {
    const { parts } = await build(wasm, d, b && { bed: b });
    const along = (a: 0 | 1) =>
      Math.max(...parts.map((p) => p.max[a])) - Math.min(...parts.map((p) => p.min[a]));
    return [along(0), along(1)] as const;
  };
  const [free] = await size();
  assert.ok(free > 150, String(free));
  const [wide] = await size(bed(150, 400));
  assert.ok(wide <= 150, String(wide));
  // Too many for one bed: nothing is gained by a long column.
  assert.deepEqual(await size(bed(150, 150)), await size());
});
