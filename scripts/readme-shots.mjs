#!/usr/bin/env node
// Makes the README's pictures (docs/media) from the built page:
//
//   npm run readme:media
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const OUT = join(ROOT, "docs", "media");
const PAGE = pathToFileURL(join(ROOT, "dist", "index.html")).href;

/** The designs shown, as the links that open them. */
const SHOTS = {
  bin: "kind=bin&width=3&depth=2&columns=3&rows=2&openWalls=v1.0&scoop=true&label=full&labelText=M3;M4;M5;Nuts;Washers",
  basket: "kind=bin&width=3&depth=2&heightUnits=8&wallPattern=honeycomb&base=lite",
  holder: "kind=bin&interior=holes&holeSize=14.5&holeDepth=25&heightUnits=5",
  baseplate: "kind=baseplate&width=4&depth=3&plateStyle=skeleton&plateMagnets=true",
  cabinet: "kind=cabinet&drawers=3",
};
/** Bins for the picture of the drawer plan: x, y, width, depth. */
const PLAN = [
  [0, 0, 2, 2],
  [2, 0, 1, 3],
  [3, 0, 3, 1],
  [3, 1, 2, 2],
  [5, 1, 1, 2],
  [0, 2, 1, 4],
  [1, 2, 1, 1],
  [1, 3, 4, 2],
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1280, height: 800 },
  locale: "de-DE",
  colorScheme: "light",
});
page.on("pageerror", (e) => {
  throw e;
});
const ready = () => page.waitForFunction(() => document.body.dataset.ready === "true");
const shoot = async (name) => {
  await ready();
  // One more frame, so that the view is drawn at its final size.
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`docs/media/${name}.png`);
};

for (const [name, hash] of Object.entries(SHOTS)) {
  // A new page load: a changed hash alone would keep the camera where it was.
  await page.goto("about:blank");
  await page.goto(`${PAGE}#${hash}`);
  await shoot(name);
}

const plan = {
  design: { kind: "bin" },
  planning: true,
  plan: {
    width: 260,
    depth: 260,
    half: false,
    items: PLAN.map(([x, y, width, depth]) => ({ x, y, design: { kind: "bin", width, depth } })),
  },
};
const [chooser] = await Promise.all([
  page.waitForEvent("filechooser"),
  page.getByRole("button", { name: "Open…" }).click(),
]);
await chooser.setFiles({
  name: "plan.json",
  mimeType: "application/json",
  buffer: Buffer.from(JSON.stringify(plan)),
});
await page.getByRole("button", { name: "Back to the plan" }).waitFor({ state: "hidden" });
await shoot("plan");
await browser.close();
