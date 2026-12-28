// The scenes of the README's animations, played on the built page.
import { test, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { Recorder } from "./recorder.ts";

const FILE = pathToFileURL("dist/index.html").href;

async function open(page: Page, hash: string): Promise<Recorder> {
  await page.goto(`${FILE}#${hash}`);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  return new Recorder(page);
}
const field = (page: Page, name: string) => page.locator(`#field-${name}`);
const more = (page: Page, name: string) =>
  page.locator(`[data-key="${name}"]`).getByRole("button").last();

test("hero", async ({ page }) => {
  const r = await open(page, "kind=bin&width=2&depth=2&heightUnits=5");
  await r.start(700);
  await r.click(more(page, "width"), 300);
  await r.click(more(page, "width"), 500);
  await r.click(more(page, "columns"), 350);
  await r.click(more(page, "columns"), 350);
  await r.click(more(page, "rows"), 500);
  await r.click(field(page, "scoop"), 500);
  await r.choose(field(page, "label"), "Full width", 500);
  await r.type(field(page, "labelText"), "M3;M4;M5;Nuts;Keys;???", 700);
  await r.turn(-110, 60, 14, 900);
  await r.turn(170, -30, 14, 700);
  await r.choose(page.getByLabel("Colours"), "Dark", 1500);
  r.save("hero");
});

test("dividers", async ({ page }) => {
  const r = await open(page, "kind=bin&width=3&depth=2&heightUnits=4&columns=3&rows=2");
  const wall = (name: string) => page.getByRole("checkbox", { name });
  await r.start();
  await r.click(wall("Divider right of column 1, row 1"));
  await r.click(wall("Divider behind row 1, column 3"));
  await r.click(wall("Divider right of column 2, row 2"), 1200);
  await r.click(wall("Divider right of column 1, row 1"), 1500);
  r.save("dividers");
});

test("patterns", async ({ page }) => {
  const r = await open(page, "kind=bin&width=3&depth=2&heightUnits=8&wallPattern=honeycomb");
  await r.start();
  await r.turn(160, 0, 8, 500);
  for (const name of ["Voronoi", "Star lattice (asanoha)", "Bricks", "Triangles"])
    await r.choose(field(page, "wallPattern"), name, 1300);
  r.save("patterns");
});

test("holders", async ({ page }) => {
  const r = await open(page, "kind=bin&width=2&depth=2&heightUnits=5");
  await r.start();
  await r.choose(field(page, "interior"), "Item holder: holes");
  const fit = page.getByLabel("Holes to fit");
  for (const name of ["AA battery", "1/4″ hex bit", "SD card", "18650 cell"])
    await r.choose(fit, name, 1300);
  r.save("holders");
});

test("plan", async ({ page }) => {
  const r = await open(page, "kind=bin");
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.getByLabel("Drawer: inside width").fill("300");
  await page.getByLabel("Drawer: inside width").press("Enter");
  await page.getByLabel("Drawer: inside depth").fill("215");
  await page.getByLabel("Drawer: inside depth").press("Enter");
  await r.start();
  // Cells from the front left, seven in a row.
  const centre = async (x: number, y: number) => {
    const box = await page
      .locator(".plan .socket")
      .nth(y * 7 + x)
      .boundingBox();
    if (!box) throw new Error("no cell");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const cells: Record<string, { x: number; y: number }> = {};
  for (const y of [0, 1, 2, 3, 4])
    for (const x of [0, 1, 2, 3, 4, 5, 6]) cells[`${x}.${y}`] = await centre(x, y);
  const pull = async (from: string, to: string) => {
    const [a, b] = [cells[from], cells[to]];
    if (a && b) await r.drag(a, b, 7, 350);
  };
  await pull("0.0", "1.1");
  await pull("2.0", "2.2");
  await pull("3.0", "6.0");
  await pull("3.1", "4.2");
  await pull("5.1", "6.3");
  await pull("0.2", "0.4");
  await pull("1.3", "4.4");
  await pull("1.2", "1.2");
  await pull("5.4", "6.4");
  await r.moveTo(page.getByRole("button", { name: "Save", exact: true }));
  await r.shot(1600);
  r.save("plan");
});

test("baseplate", async ({ page }) => {
  const r = await open(
    page,
    "kind=baseplate&width=4&depth=3&plateStyle=skeleton&plateMagnets=true",
  );
  const cell = (name: string) => page.getByRole("checkbox", { name });
  await r.start();
  await r.click(cell("Cell 4, row 3"));
  await r.click(cell("Cell 4, row 2"));
  await r.click(cell("Cell 1, row 1"), 1200);
  await r.click(page.getByRole("button", { name: "Drawer cabinet" }), 900);
  await r.turn(130, 30, 12, 1500);
  r.save("baseplate");
});

test("cutlery", async ({ page }) => {
  // 251.5 mm on each side: it holds full-size cutlery and fits a 256 mm print bed.
  const r = await open(page, "kind=bin&width=6&depth=6&heightUnits=6");
  const wall = (name: string) => page.getByRole("checkbox", { name });
  await r.start();
  await r.type(field(page, "columnsAt"), "55;110;165", 700);
  await r.type(field(page, "rowsAt"), "155", 700);
  for (const column of [1, 2, 3])
    await r.click(wall(`Divider behind row 1, column ${column}`), 500);
  await r.choose(field(page, "label"), "Full width", 500);
  await r.type(field(page, "labelText"), "Knives;Forks;Spoons;Misc;Tea", 1200);
  await r.turn(-110, 60, 12, 2200);
  r.save("cutlery");
});

test("socks", async ({ page }) => {
  const r = await open(page, "kind=bin&width=6&depth=4&heightUnits=10");
  await r.start();
  for (const hold of [250, 250, 500]) await r.click(more(page, "columns"), hold);
  await r.click(more(page, "rows"), 700);
  await r.choose(field(page, "label"), "Full width", 500);
  await r.type(field(page, "labelText"), "Mon;Tue;Wed;Thu;Fri;Sat;Sun;Odd", 700);
  await r.choose(field(page, "wallPattern"), "Honeycomb", 900);
  await r.turn(-110, 50, 12, 2200);
  r.save("socks");
});
