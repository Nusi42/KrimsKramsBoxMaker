// The picture in the about box: bins on a baseplate, built by the engine and
// shown by the page's own 3D view.
import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "vite";
import { build, type PartMesh } from "../../engine/build.ts";
import { toDesign } from "../../engine/design.ts";
import { readyForView } from "../../kit/view/ready.ts";
import { PITCH } from "../../engine/spec.ts";

const wasm = new Uint8Array(readFileSync("node_modules/manifold-3d/manifold.wasm"));
const SCENE: [x: number, y: number, z: number, colour: string, design: object][] = [
  [0, 0, 0, "#59636f", { kind: "baseplate", width: 4, depth: 3 }],
  [
    -1,
    0.5,
    0,
    "#e8743b",
    {
      width: 2,
      depth: 2,
      heightUnits: 4,
      columns: 2,
      rows: 2,
      scoop: true,
      label: "full",
      labelText: "M3;M4;M5;M6",
    },
  ],
  [0.5, 0, 0, "#2f7fb8", { width: 1, depth: 3, heightUnits: 3, rows: 3, scoop: true }],
  [1.5, 0.5, 0, "#3f9b6c", { width: 1, depth: 2, heightUnits: 7, wallPattern: "honeycomb" }],
  [
    -1.5,
    -1,
    0,
    "#f2b632",
    {
      width: 1,
      depth: 1,
      heightUnits: 3,
      interior: "holes",
      holeShape: "hexagon",
      holeSize: 6.35,
      holeDepth: 12,
      holeSpacing: 3,
    },
  ],
  [-0.5, -1, 0, "#8a5fb0", { width: 1, depth: 1, heightUnits: 5, wallPattern: "voronoi" }],
  [1.5, -1, 0, "#d94f5c", { width: 1, depth: 1, heightUnits: 4 }],
];

test("about", async ({ page }) => {
  const parts: PartMesh[] = [];
  for (const [x, y, z, colour, design] of SCENE) {
    const [first, ...rest] = (await build(wasm, toDesign({ kind: "bin", ...design }))).parts;
    for (const p of first ? [first, ...rest.filter((r) => r.inPlace)] : []) {
      const by = [x * PITCH, y * PITCH, z] as const;
      const move = (v: readonly number[]) => v.map((n, i) => n + (by[i % 3] ?? 0));
      parts.push({
        ...p,
        positions: new Float32Array(move([...p.positions])),
        min: move(p.min) as PartMesh["min"],
        max: move(p.max) as PartMesh["max"],
        colour: p.inPlace ? "#ffffff" : colour,
      });
    }
  }
  // Only plain lists get through to the page.
  const plain = parts.map(({ positions, triangles, ...p }) => {
    const seen = readyForView({ positions, triangles });
    return {
      ...p,
      positions: [...seen.positions],
      triangles: [...seen.triangles],
      ups: [...seen.ups],
      edges: [...seen.edges],
    };
  });
  const server = await createServer({ configFile: false, root: ".", logLevel: "error" });
  await server.listen();
  await page.setViewportSize({ width: 920, height: 560 });
  await page.goto(`${server.resolvedUrls?.local[0] ?? ""}tests/readme/about.html`);
  await page.waitForFunction(() => "showScene" in globalThis);
  const picture = await page.evaluate(async (all) => {
    const seen = all.map((p) => ({
      positions: new Float32Array(p.positions),
      triangles: new Uint32Array(p.triangles),
      ups: new Int16Array(p.ups),
      edges: new Float32Array(p.edges),
    }));
    const { showScene } = globalThis as unknown as { showScene: (p: object) => void };
    showScene({ parts: all, seen });
    // The canvas is read in the frame it is drawn in.
    return new Promise<string>((done) => {
      requestAnimationFrame(() => {
        done(document.querySelector("canvas")?.toDataURL("image/png") ?? "");
      });
    });
  }, plain);
  await server.close();
  const bytes = Buffer.from(picture.split(",")[1] ?? "", "base64");
  expect(bytes.length).toBeGreaterThan(5000);
  writeFileSync("docs/media/about.png", bytes);
  console.log(`docs/media/about.png: ${Math.round(bytes.length / 1024)} KiB`);
});
