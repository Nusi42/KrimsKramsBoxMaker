// The scenes of the README's animations, played on the built page.
import { test, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { Recorder } from "../../kit/readme/recorder.ts";

const FILE = pathToFileURL("dist/index.html").href;

/** The cutlery drawer and the socks need this much; many printers have it. */
const BED = { bedWidth: 256, bedDepth: 256, printer: "" };

async function open(page: Page, hash: string): Promise<Recorder> {
  await page.addInitScript((bed) => {
    localStorage.setItem("KrimsKramsBoxMaker.bed", bed);
    localStorage.setItem("KrimsKramsBoxMaker.welcome", "seen");
  }, JSON.stringify(BED));
  // As at a first visit on a light page.
  const usual = hash.includes("filaments=") ? "" : "&material=petg&filaments=%2343484e+%23f4efe6";
  await page.goto(`${FILE}#${hash}${usual}`);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  return new Recorder(page, { ready: 'body[data-ready="true"]', view: 820 });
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
  await r.click(page.getByRole("radio", { name: "Full width", includeHidden: true }), 500);
  await r.type(field(page, "labelText"), "M3;M4;M5;Nuts;Keys;???", 700);
  await r.turn(-110, 60, 7, 900);
  await r.turn(170, -30, 7, 700);
  await r.click(page.getByRole("button", { name: "Menu" }), 300);
  await r.click(page.getByRole("button", { name: /^Colours: / }), 300);
  await r.click(page.getByRole("button", { name: /^Colours: / }), 500);
  await r.click(page.getByRole("button", { name: "Menu" }), 1500);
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
  await page.getByRole("textbox", { name: "Drawer: inside width" }).fill("300");
  await page.getByRole("textbox", { name: "Drawer: inside width" }).press("Enter");
  await page.getByRole("textbox", { name: "Drawer: inside depth" }).fill("215");
  await page.getByRole("textbox", { name: "Drawer: inside depth" }).press("Enter");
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
  // Pulled open too small, and made larger by its handle.
  await pull("0.2", "0.3");
  const grip = await page.locator("#plan [data-sides='0,-1']").boundingBox();
  if (!grip) throw new Error("no handle");
  const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  await r.drag(
    from,
    { x: from.x, y: from.y + (await centre(0, 4)).y - (await centre(0, 3)).y },
    7,
    500,
  );
  // One cell: a mere click would only let go of the bin that is chosen.
  const { x, y } = await centre(1, 2);
  await r.drag({ x: x - 8, y: y + 6 }, { x: x + 8, y: y - 6 }, 4, 350);
  await pull("5.1", "6.2");
  // The rest gets single walls.
  await r.click(page.getByRole("button", { name: "Back to the drawer" }), 500);
  await r.click(page.locator("#making").getByText("Bin walls"), 700);
  await pull("1.3", "6.4");
  for (const name of ["Wall right of column 2, piece 1", "Wall right of column 2, piece 2"])
    await r.click(page.getByRole("checkbox", { name }), 500);
  for (const piece of [3, 4, 5, 6])
    await r.click(page.getByRole("checkbox", { name: `Wall behind row 1, piece ${piece}` }), 350);
  await r.click(page.getByRole("radio", { name: "In 3D" }), 900);
  await r.turn(120, 40, 12, 1800);
  r.save("plan");
});

test("walls", async ({ page }) => {
  const r = await open(page, "kind=walls&width=5&depth=4&heightUnits=4");
  const wall = (name: string) => page.getByRole("checkbox", { name });
  await r.start();
  for (const piece of [1, 2, 3]) await r.click(wall(`Wall right of column 2, piece ${piece}`), 450);
  await r.click(wall("Wall behind row 2, piece 3"), 450);
  await r.click(wall("Wall behind row 2, piece 4"), 1200);
  await r.choose(field(page, "wallPattern"), "Honeycomb", 1200);
  await r.turn(130, 30, 12, 1200);
  r.save("walls");
});

test("elements", async ({ page }) => {
  const r = await open(page, "kind=bin&width=2&depth=2&heightUnits=4");
  await r.start();
  await r.click(field(page, "customSize"), 600);
  await r.type(field(page, "outsideWidth"), "113", 700);
  await r.click(page.getByRole("radio", { name: "Front right" }), 900);
  await r.click(page.getByRole("button", { name: "Add a ledge", includeHidden: true }), 700);
  await r.click(page.getByRole("button", { name: "Add a wall", includeHidden: true }), 700);
  await r.type(page.locator("#element-length"), "60", 500);
  await r.type(page.locator("#element-turn"), "60", 700);
  // The drawing may have been scrolled away.
  await r.moveTo(page.locator(".mark.chosen .ink"));
  const wall = await page.locator(".mark.chosen .ink").boundingBox();
  if (!wall) throw new Error("no wall to drag");
  const at = { x: wall.x + wall.width / 2, y: wall.y + wall.height / 2 };
  await r.drag(at, { x: at.x + 28, y: at.y + 12 }, 8, 1000);
  await r.turn(130, 30, 12, 1200);
  r.save("elements");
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
  await r.turn(130, 30, 12, 1500);
  r.save("baseplate");
});

test("floors", async ({ page }) => {
  const r = await open(page, "kind=walls&width=5&depth=4&heightUnits=5&wallsTurned=v2.0 v2.1");
  const box = (name: string) => page.getByRole("checkbox", { name });
  await r.start();
  await r.choose(field(page, "wallStands"), "Baseplate rims", 1200);
  await r.click(box("Wall behind row 2, piece 3"), 450);
  await r.click(box("Wall behind row 2, piece 4"), 900);
  await r.choose(field(page, "floorStyle"), "Tiles with feet", 1200);
  await r.choose(field(page, "floorPattern"), "Honeycomb", 1000);
  await r.turn(110, 40, 12, 900);
  await r.click(page.getByRole("radio", { name: "Print bed" }), 1800);
  r.save("floors");
});

test("cabinet", async ({ page }) => {
  const r = await open(page, "kind=cabinet&width=3&depth=2&drawers=3&drawerUnits=3");
  await r.start();
  await r.click(field(page, "drawerGrid"), 700);
  await r.click(more(page, "columns"), 300);
  await r.click(more(page, "columns"), 500);
  await r.click(field(page, "scoop"), 700);
  await r.click(page.getByRole("button", { name: "Add a text", includeHidden: true }), 400);
  await r.type(page.locator("#mark-text"), "Bolts;Nuts;Lost", 900);
  await r.choose(field(page, "handle"), "On the right", 900);
  await r.choose(field(page, "cabinetPattern"), "Honeycomb", 900);
  await r.turn(110, 30, 14, 1800);
  r.save("cabinet");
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
  await r.click(page.getByRole("button", { name: "Add a text", includeHidden: true }), 400);
  await r.type(page.locator("#mark-text"), "Knives;Forks;Spoons;Misc;Tea", 900);
  await r.choose(page.locator("#mark-font"), "Rounded (Nunito)", 500);
  await r.turn(-110, 60, 12, 2200);
  r.save("cutlery");
});

test("socks", async ({ page }) => {
  const r = await open(page, "kind=bin&width=6&depth=4&heightUnits=10");
  await r.start();
  for (const hold of [250, 250, 500]) await r.click(more(page, "columns"), hold);
  await r.click(more(page, "rows"), 700);
  await r.click(page.getByRole("radio", { name: "Full width", includeHidden: true }), 500);
  await r.type(field(page, "labelText"), "Mon;Tue;Wed;Thu;Fri;Sat;Sun;Odd", 700);
  await r.choose(field(page, "wallPattern"), "Honeycomb", 900);
  await r.turn(-110, 50, 12, 2200);
  r.save("socks");
});

/** A sleeping cat, drawn for this page. */
const CAT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><g fill="#222">
<path d="M12 62C8 34 34 20 62 24C92 26 112 42 110 60C109 72 96 74 84 74H34C22 74 14 72 12 62Z"/>
<path d="M14 40L12 18L26 28C32 25 40 25 46 28L58 18L58 42C58 56 48 62 36 62C24 62 14 54 14 40Z" stroke="#fff" stroke-width="3"/>
<path d="M22 43q5 5 10 0M40 43q5 5 10 0M34 50l2 2l2-2" fill="none" stroke="#fff" stroke-width="2.5"/></g></svg>`;

const FISH =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><path d="M84 40L114 14Q106 40 114 66Z" fill="#f07818"/><path d="M40 16Q56 0 74 18Z" fill="#f07818"/><ellipse cx="50" cy="40" rx="42" ry="28" fill="#f07818"/><path d="M34 14Q24 40 34 66L46 68Q36 40 46 12Z" fill="#fff"/><path d="M66 14Q58 40 66 66L77 61Q70 40 77 19Z" fill="#fff"/><circle cx="21" cy="34" r="7" fill="#fff"/><circle cx="20" cy="34" r="4" fill="#111"/><path d="M10 50Q18 56 24 50" fill="none" stroke="#111" stroke-width="3"/></svg>';

test("colours", async ({ page }) => {
  const r = await open(page, "kind=bin&width=3&depth=2&heightUnits=3&filaments=");
  await r.start(400);
  await r.click(page.getByRole("button", { name: "Top", exact: true }), 400);
  const add = page.getByRole("button", { name: "Add a filament", includeHidden: true });
  for (const [i, colour] of ["40 90 170", "#f07818", "cmyk 0 0 0 0", "#111111"].entries()) {
    await r.click(add, 100);
    const more = page.getByRole("button", { name: /^More about/, includeHidden: true });
    await r.click(more.nth(i), 100);
    await r.type(page.locator(`#field-filaments-${i}`), colour, 400);
  }
  const chooser = page.waitForEvent("filechooser");
  await r.click(page.getByRole("button", { name: "Add a picture…", includeHidden: true }), 100);
  await (
    await chooser
  ).setFiles({ name: "fish.svg", mimeType: "image/svg+xml", buffer: Buffer.from(FISH) });
  await page.locator(".mark-list button").first().waitFor();
  await r.shot(700);
  await r.type(page.locator("#mark-size"), "95", 600);
  await r.choose(page.locator("#mark-convert"), "Colours: a part for each", 1200);
  await r.click(page.getByRole("button", { name: "Corner", exact: true }), 900);
  await r.turn(-50, 30, 12, 2200);
  r.save("colours");
});

const WRENCH =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 50"><path d="M5 20h80l10-12h30l8 8-16 2v14l16 2-8 8h-30l-10-12h-80z"/></svg>';

test("pocket", async ({ page }) => {
  const r = await open(page, "kind=bin&width=4&depth=2&interior=solid");
  await r.start(500);
  const chooser = page.waitForEvent("filechooser");
  await r.click(page.locator("#pick-picture"), 100);
  await (
    await chooser
  ).setFiles({ name: "wrench.svg", mimeType: "image/svg+xml", buffer: Buffer.from(WRENCH) });
  await page.locator(".mark-list button").first().waitFor();
  await r.shot(900);
  await r.click(page.getByRole("button", { name: "Measure…" }), 700);
  const end = async (name: RegExp, x: number) => {
    const knob = await page.getByRole("button", { name }).boundingBox();
    const picture = await page.locator(".measured").boundingBox();
    if (!knob || !picture) throw new Error("nothing to measure");
    const from = { x: knob.x + knob.width / 2, y: knob.y + knob.height / 2 };
    await r.drag(from, { x: picture.x + picture.width * x, y: from.y }, 5, 400);
  };
  // From one end of the wrench to the other.
  await end(/End 1/, 5 / 140);
  await end(/End 2/, 117 / 140);
  await r.type(page.locator("#measured"), "112", 500);
  await r.click(page.getByRole("button", { name: "Use this length" }), 1200);
  await r.type(page.locator("#mark-notch"), "22", 1000);
  await r.turn(-50, 30, 12, 2200);
  r.save("pocket");
});

test("marks", async ({ page }) => {
  const r = await open(page, "kind=bin&width=3&depth=2&heightUnits=6");
  const shape = page.locator(".mark.chosen rect");
  const middle = async () => {
    const box = await shape.boundingBox();
    if (!box) throw new Error("nothing to drag");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await r.start(400);
  await r.click(page.getByRole("button", { name: "Top", exact: true }), 400);
  await r.click(page.getByRole("button", { name: "Add a text", includeHidden: true }), 300);
  await r.type(page.locator("#mark-text"), "Do not wake", 500);
  await r.choose(page.locator("#mark-font"), "Handwriting (Caveat)", 700);
  await r.moveTo(page.locator(".mark-list").last());
  const at = await middle();
  await r.drag(at, { x: at.x, y: at.y + 36 }, 6, 700);
  // The file dialogue belongs to the system, so the picture comes without one.
  const chooser = page.waitForEvent("filechooser");
  await r.click(page.getByRole("button", { name: "Add a picture…" }), 100);
  await (
    await chooser
  ).setFiles({ name: "cat.svg", mimeType: "image/svg+xml", buffer: Buffer.from(CAT) });
  await page.locator(".mark-list button").nth(1).waitFor();
  await r.shot(900);
  const cat = await middle();
  await r.drag(cat, { x: cat.x, y: cat.y - 22 }, 6, 900);
  await r.click(page.getByRole("button", { name: "Copy it" }), 500);
  await r.choose(page.locator("#mark-on"), "Front wall, outside", 500);
  await r.click(page.getByRole("button", { name: "Corner", exact: true }), 900);
  await r.turn(-50, 30, 12, 2200);
  r.save("marks");
});
