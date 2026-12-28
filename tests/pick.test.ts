// What a click into the 3D view means.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LAYOUT } from "../app/layout.ts";
import { firstHit, targetOf } from "../app/pick.ts";
import { build } from "../engine/build.ts";
import type { Design } from "../engine/design.ts";
import { regionAt } from "../engine/regions.ts";
import { design, wasm } from "../engine/testing.ts";

test("a ray meets the nearest face, and nothing beside the part", async () => {
  const { parts } = await build(wasm, design({ width: 2, depth: 2 }));
  const down = firstHit(parts, [0, 0, 500], [0, 0, -1]);
  assert.equal(down?.part, 0);
  assert.ok(down.place[2] > 4 && down.place[2] < 8, "the floor, not what is below it");
  assert.equal(regionAt(parts[0]?.regions ?? [], down.place)?.name, "inside");
  const front = firstHit(parts, [3, -500, 20], [0, 2, 0]);
  assert.ok(front && Math.abs(front.place[1] + 41.75) < 1e-3);
  assert.equal(regionAt(parts[0]?.regions ?? [], front.place)?.name, "wall:front");
  assert.equal(firstHit(parts, [90, 0, 500], [0, 0, -1]), undefined);
});

test("every place of every kind leads to a setting that is on its page", async () => {
  const cases: Partial<Design>[] = [
    { columns: 2, rows: 2, scoop: true, label: "full", lid: "flat", insertSlots: 0 },
    { insertSlots: 2, lid: "sliding" },
    { interior: "holes" },
    { kind: "walls", width: 3, depth: 3, wallStands: "feet", floorStyle: "tiles" },
    { kind: "walls", width: 3, depth: 3 },
    { kind: "baseplate", width: 3, depth: 3, edge: 3 },
    { kind: "cabinet", width: 2 },
  ];
  for (const over of cases) {
    const d = design(over);
    const keys = new Set(LAYOUT[d.kind].flatMap((g) => g.keys));
    for (const assembled of [false, true])
      for (const p of (await build(wasm, d, { assembled })).parts)
        for (const region of [undefined, ...p.regions.map((r) => r.name)]) {
          const { key } = targetOf(d.kind, p.name, region);
          assert.ok(keys.has(key), `${d.kind}, ${p.name}, ${region}: ${key}`);
        }
  }
  assert.deepEqual(targetOf("bin", "bin", "mark:3"), { key: "marks", item: 3 });
  assert.deepEqual(targetOf("bin", "bin", "divider:v1.0"), { key: "openWalls", piece: "v1.0" });
});
