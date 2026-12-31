// What is known of the user's print bed: parts lie on it, or it is said that they do not.
import assert from "node:assert/strict";
import { test } from "node:test";
import { build, TOO_LARGE } from "./build.ts";
import { writeFile } from "./files.ts";
import { unzip } from "../kit/print/zip.ts";
import { design, wasm } from "./testing.ts";

const bed = (bedWidth: number, bedDepth: number) => ({ bedWidth, bedDepth });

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

test("the parts lie on as few beds as it takes, and each is a file", async () => {
  const d = design({ kind: "walls", width: 3, depth: 3 });
  const free = await build(wasm, d);
  assert.deepEqual(free.beds, []);
  const large = await build(wasm, d, { bed: bed(256, 256) });
  assert.equal(large.beds.length, 1);
  assert.equal((await writeFile(large, "3mf", "walls")).name, "walls.3mf");

  const small = await build(wasm, d, { bed: bed(150, 150) });
  assert.ok(small.beds.length > 1);
  // Put together or laid out, it takes as many prints.
  assert.equal(small.prints, small.beds.length);
  const whole = await build(wasm, d, { bed: bed(150, 150), assembled: true });
  assert.equal(whole.prints, small.prints);
  assert.equal(free.prints, 1);
  assert.deepEqual(
    small.parts.map((p) => p.name),
    free.parts.map((p) => p.name),
  );
  for (const p of small.parts) {
    const on = small.beds[p.plate];
    assert.ok(on);
    for (const a of [0, 1] as const) {
      assert.ok(p.min[a] > on.middle[a] - 75.01, p.name);
      assert.ok(p.max[a] < on.middle[a] + 75.01, p.name);
    }
    assert.ok(Math.abs(p.min[2]) < 1e-3);
  }
  const all = await writeFile(small, "3mf", "walls");
  assert.equal(all.name, "walls.zip");
  const names = [...(await unzip(all.bytes)).keys()];
  assert.deepEqual(
    names,
    small.beds.map((_, i) => `walls-plate-${i + 1}.3mf`),
  );
});

test("what a place belongs to turns with its part", async () => {
  // Longer than the bed is wide: it can only lie turned.
  const d = design({ width: 5, depth: 1, columns: 5 });
  const { parts } = await build(wasm, d, { bed: bed(180, 220) });
  const [bin] = parts;
  assert.ok(bin && bin.max[1] - bin.min[1] > 200);
  const middles = bin.regions.map((r) => r.middle);
  const along = (a: 0 | 1) =>
    Math.max(...middles.map((m) => m[a])) - Math.min(...middles.map((m) => m[a]));
  assert.ok(along(1) > 150 && along(0) < 45, `${along(0)} x ${along(1)}`);
});
