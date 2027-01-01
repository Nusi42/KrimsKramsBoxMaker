// The picture in the about box: bins on a baseplate, built by the engine and
// shown by the page's own 3D view.
import { test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { build } from "../../engine/build.ts";
import { toDesign } from "../../engine/design.ts";
import { recordAbout, type Posed } from "../../kit/readme/about.ts";
import { moved, readyForView } from "../../kit/view/ready.ts";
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
  const solids: Posed[] = [];
  for (const [x, y, z, colour, design] of SCENE) {
    const [first, ...rest] = (await build(wasm, toDesign({ kind: "bin", ...design }))).parts;
    for (const p of first ? [first, ...rest.filter((r) => r.inPlace)] : [])
      solids.push({
        ...moved(readyForView(p), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x * PITCH, y * PITCH, z, 1]),
        colour: p.inPlace ? "#ffffff" : colour,
      });
  }
  await recordAbout(page, solids, { zoom: 1.28 });
});
