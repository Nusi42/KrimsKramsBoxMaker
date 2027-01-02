// The built page, opened from disk like the offline file.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { LANGUAGES } from "../kit/ui/lang.ts";
import { drawsAll, loseGraphics, seenIn } from "../kit/testing/graphics.ts";
import {
  asUsual,
  chosenBy,
  covered,
  firstVisitFaults,
  inLanguage,
  keepsNothing,
  savedBy,
  sizesFaults,
  tooWide,
  untranslated,
} from "../kit/testing/page.ts";
import { alike } from "../kit/testing/pictures.ts";
import { copyFaults, devFaults } from "../kit/testing/site.ts";
import { writeStl } from "../kit/print/stl.ts";

const FILE = pathToFileURL("dist/index.html").href;

const ready = (page: Page) => page.waitForFunction(() => document.body.dataset.ready === "true");

async function open(page: Page, hash = ""): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await asUsual(page, "KrimsKramsBoxMaker");
  await page.goto(FILE + hash);
  await ready(page);
  return errors;
}

/** Saves and gives the file's name and content. */
async function saved(page: Page): Promise<{ name: string; bytes: Buffer }> {
  return savedBy(page, () => page.getByRole("button", { name: /^Export/ }).click());
}

/** Gives the page an STL file to cut out: a pyramid with a square foot. */
async function chooseModel(page: Page): Promise<void> {
  const positions = new Float32Array([-10, -10, 0, 10, -10, 0, 10, 10, 0, -10, 10, 0, 0, 0, 20]);
  const index = new Uint32Array([0, 2, 1, 0, 3, 2, 0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  await chosenBy(page, () => page.locator("#pick-model").click(), {
    name: "pyramid.stl",
    mimeType: "model/stl",
    buffer: Buffer.from(writeStl("test", [{ positions, triangles: index }])),
  });
}

/** Opens a group of settings. */
const unfold = (page: Page, name: string) =>
  page
    .locator("details > summary", { hasText: name })
    .first()
    .locator("..")
    .evaluate((e: HTMLDetailsElement) => {
      e.open = true;
    });
const triangles = (stl: Buffer) => stl.readUInt32LE(80);
const facts = (page: Page) => page.locator("#facts");

/** How many pixels of the 3D view are not the background. */
const painted = (page: Page) =>
  page.evaluate(async () => {
    const view = document.querySelector<HTMLCanvasElement>("#view");
    if (!view) return 0;
    window.dispatchEvent(new Event("resize"));
    const copy = document.createElement("canvas");
    copy.width = view.width;
    copy.height = view.height;
    const to = copy.getContext("2d");
    // The drawing is only there in the frame that made it.
    view.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
    await new Promise((done) => {
      requestAnimationFrame(done);
    });
    to?.drawImage(view, 0, 0);
    const data = to?.getImageData(0, 0, copy.width, copy.height).data ?? [];
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) n++;
    return n;
  });

test("the page builds a bin, shows it and saves it, from a file and without a network", async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  const errors = await open(page);
  await expect(facts(page)).toContainText("83.5 × 83.5 × 45.8 mm");
  expect(await painted(page)).toBeGreaterThan(50_000);
  const threemf = await saved(page);
  expect(threemf.name).toBe("bin-2x2x6.3mf");
  expect(threemf.bytes.subarray(0, 2).toString()).toBe("PK");
  await page.getByLabel("File format").selectOption("stl");
  const stl = await saved(page);
  expect(stl.name).toBe("bin-2x2x6.stl");
  expect(stl.bytes.length).toBe(84 + 50 * triangles(stl.bytes));
  expect(errors).toEqual([]);
});

test("a height in inches is taken, shown and built", async ({ page }) => {
  await open(page);
  await page.getByLabel("Height is", { exact: true }).selectOption("total");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("radio", { name: "Inches" }).check();
  const height = page.locator("#field-height");
  await height.fill("2 1/2");
  await height.press("Enter");
  await expect(facts(page)).toContainText("× 2.5 in");
  await height.fill("50 mm");
  await height.press("Enter");
  await expect(height).toHaveValue("1.9685");
  await height.fill("tall");
  await height.press("Enter");
  await expect(height).toHaveAttribute("aria-invalid", "true");
  await expect(facts(page)).toContainText("× 1.97 in");
});

test("settings show only where they count, and undo takes steps back", async ({ page }) => {
  await open(page);
  await expect(page.locator("#field-holeSize")).toBeHidden();
  await page.locator('#field-interior [value="holes"]').check();
  await expect(page.locator("#field-holeSize")).toBeVisible();
  await page.getByLabel("Holes to fit").selectOption({ label: "18650 cell" });
  await expect(page.locator("#field-holeSize")).toHaveValue("18.6");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator('#field-interior [value="compartments"]')).toBeChecked();
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.locator('#field-interior [value="holes"]')).toBeChecked();
});

test("explanations open on demand, and closed groups say what was changed", async ({ page }) => {
  await open(page, "#kind=bin&columns=2&base=flat");
  await unfold(page, "Top edge and lid");
  const help = page.getByRole("button", { name: "Help: Top edge" });
  const text = page.getByText("The lip is the ledge around the top");
  await expect(text).toBeHidden();
  await help.click();
  await expect(text).toBeVisible();
  await expect(help).toHaveAttribute("aria-expanded", "true");
  await help.click();
  await expect(text).toBeHidden();
  await expect(page.locator("summary", { hasText: "Floor and feet" })).toContainText("1 changed");
  await expect(page.locator("summary", { hasText: "Walls and" })).not.toContainText("changed");
});

test("choices with icons and the sides of a bin work with mouse and keyboard", async ({ page }) => {
  await open(page, "#kind=bin");
  await unfold(page, "Top edge and lid");
  await page.getByRole("radio", { name: "Plain" }).check();
  await expect(facts(page)).toContainText("× 42 mm");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Plain" })).not.toBeChecked();
  await unfold(page, "Walls and finger cutouts");
  const front = page.getByRole("switch", { name: "Finger cutout: front" });
  await front.click();
  await expect(front).toBeChecked();
  await page.keyboard.press("Space");
  await expect(front).not.toBeChecked();
  await expect(page.locator("#field-cutDividers")).toBeHidden();
});

test("a bin gets a free size, and its feet an alignment", async ({ page }) => {
  await open(page, "#kind=bin");
  await page.locator("#field-customSize").check();
  await expect(page.locator("#field-width")).toBeHidden();
  await page.locator("#field-outsideWidth").fill("94");
  await page.locator("#field-outsideWidth").press("Enter");
  await expect(facts(page)).toContainText("94 × 83.5");
  await page.getByRole("radio", { name: "Back right" }).check();
  await ready(page);
  expect((await saved(page)).name).toBe("bin-94x83.5mmx6.3mf");
});

test("a custom size starts as the size there is, in the same place", async ({ page }) => {
  await open(page, "#kind=bin&width=3&depth=1.5");
  const shown = (name: string) =>
    page.getByRole("textbox", { name, exact: true }).filter({ visible: true });
  const at = async () => (await shown("Width").boundingBox())?.y;
  const before = await at();
  await page.locator("#field-customSize").check();
  await expect(shown("Width")).toHaveValue("125.5");
  await expect(shown("Depth")).toHaveValue("62.5");
  await expect(facts(page)).toContainText("125.5 × 62.5");
  expect(await at()).toBe(before);
  await page.locator("#field-outsideWidth").fill("90");
  await page.locator("#field-outsideWidth").press("Enter");
  await page.locator("#field-customSize").uncheck();
  await expect(shown("Width")).toHaveValue("2");
  await expect(shown("Depth")).toHaveValue("1.5");
});

test("a click into the 3D view leads to the setting of what is there", async ({ page }) => {
  const marks = JSON.stringify([{ text: "Hi", on: "front", size: 20 }]);
  await open(page, `#kind=bin&width=2&depth=2&columns=2&marks=${encodeURIComponent(marks)}`);
  const view = page.locator("#view");
  const box = await view.boundingBox();
  if (!box) throw new Error("no view");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const text = page.locator("#mark-text");
  await expect(text).toBeHidden();
  await page.getByRole("button", { name: "Front", exact: true }).click();
  await page.mouse.move(x, y);
  await expect(view).toHaveAttribute("title", "Texts and pictures");
  await page.mouse.click(x, y);
  await expect(text).toHaveValue("Hi");
  // From above, the divider between the two compartments.
  await page.getByRole("button", { name: "Top", exact: true }).click();
  await page.mouse.click(x, y);
  await expect(page.locator('[data-piece="v1.0"]')).toBeFocused();
  // Turning the view is no click.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y, { steps: 4 });
  await page.mouse.up();
  await expect(view).toBeFocused();
  // Of a choice in pictures the chosen one takes the keys.
  await page.goto("about:blank");
  await page.goto(`${FILE}#kind=bin&width=2&depth=2`);
  await ready(page);
  await page.getByRole("button", { name: "Top", exact: true }).click();
  await page.mouse.click(x + 20, y + 20);
  await expect(page.locator('#field-interior [value="compartments"]')).toBeFocused();
});

test("the view says how large things are, in the chosen unit", async ({ page }) => {
  await open(page, "#kind=bin&width=3&depth=2");
  await expect(page.locator(".size").first()).toHaveText("125.5 mm");
  await expect(page.locator(".scale")).toHaveText("1 square = 42 mm");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("radio", { name: "Inches" }).check();
  await expect(page.locator(".size").first()).toHaveText("4.94 in");
  await expect(page.locator(".scale")).toHaveText("1 square = 1.65 in");
});

test("a bin of the drawer is chosen by a click in 3D", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").nth(0).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#plan-bin")).toBeHidden();
  await page.getByRole("radio", { name: "In 3D" }).check();
  await ready(page);
  await page.getByRole("button", { name: "Top", exact: true }).click();
  const view = page.locator("#view");
  const box = await view.boundingBox();
  if (!box) throw new Error("no view");
  // The bin stands in a corner of the drawer: look for it from the middle out.
  for (let n = 0; n < 40 && !(await view.getAttribute("title"))?.startsWith("Bin"); n++) {
    await page.mouse.move(
      box.x + box.width * (0.5 - n * 0.01),
      box.y + box.height * (0.5 + n * 0.01),
    );
    await page.waitForTimeout(30);
  }
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator("#plan-bin")).toBeVisible();
});

test("a file and a link of a newer format are refused, and what is lost is named", async ({
  page,
}) => {
  await open(page, "#kind=bin&width=3&glow=1");
  await expect(page.getByRole("alert")).toContainText("Not known to this version");
  await page.goto("about:blank");
  await open(page, "#kind=bin&width=5&format=2");
  await expect(page.getByRole("alert")).toContainText("needs a newer version");
  await expect(page.locator("#field-width")).toHaveValue("3");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.locator("#open").click(),
  ]);
  const file = { program: "KrimsKramsBoxMaker", format: 2, version: "7.0.0", design: {} };
  await chooser.setFiles({
    name: "x.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect(page.getByRole("alert")).toContainText("needs a newer version of this program");
});

test("a ledge and a wall are put in, moved and turned", async ({ page }) => {
  const errors = await open(page, "#kind=bin");
  await unfold(page, "Extra walls, ledges, scoops");
  await page.getByRole("button", { name: "Add a ledge" }).click();
  await page.getByRole("button", { name: "Add a wall" }).click();
  const wall = page.getByRole("button", { name: /^2: Wall: arrow keys/ });
  await wall.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  await page.keyboard.press("r");
  await expect(page.locator("#element-x input, input#element-x")).toHaveValue("3");
  await expect(page.locator("input#element-turn")).toHaveValue("15");
  const box = await wall.boundingBox();
  if (!box) throw new Error("no wall");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator("input#element-y")).not.toHaveValue("0");
  await ready(page);
  await expect(page.locator("#notes li")).toHaveCount(0);
  await page.getByRole("button", { name: "Remove it" }).first().click();
  await expect(wall).toHaveCount(0);
  await page.reload();
  await ready(page);
  await unfold(page, "Extra walls, ledges, scoops");
  await expect(page.getByRole("button", { name: "1: Ledge", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("walls are picked in a drawing, and the joints follow", async ({ page }) => {
  await open(page, "#kind=walls&width=3&depth=3");
  const list = page.locator(".pieces");
  await expect(list).toHaveText("To print: 4 × L joint, 4 × wall of 2 units.");
  const wall = page.getByRole("checkbox", { name: "Wall right of column 1, piece 1" });
  await wall.click();
  await expect(wall).toBeChecked();
  await expect(list).toContainText("1 × end joint, 4 × L joint, 1 × T joint");
  await unfold(page, "Parts to print");
  await page.getByLabel("Cross joints or caps", { exact: true }).fill("2");
  await page.getByLabel("Cross joints or caps", { exact: true }).press("Enter");
  await expect(list).toContainText("2 × cross joint");
  await expect(facts(page)).toContainText("Parts: 14");
  const { name } = await saved(page);
  expect(name).toBe("walls-3x3x6.3mf");
});

const fromMenu = async (page: Page, name: string) => {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name, exact: true }).click();
};

test("a wall that was added stands whatever the walls start with", async ({ page }) => {
  await open(page, "#kind=walls&width=4&depth=3");
  const wall = page.getByRole("checkbox", { name: "Wall right of column 2, piece 1" });
  await wall.click();
  await expect(wall).toBeChecked();
  await page.locator('#field-wallStart [value="all"]').check();
  await expect(wall).toBeChecked();
});

test("a bin of the plan has all its settings beside the plan", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await expect(page.getByRole("textbox", { name: "Drawer: inside width" })).toBeVisible();
  await page.locator(".plan .socket").first().click();
  await expect(page.getByRole("textbox", { name: "Drawer: inside width" })).toBeHidden();
  await page.locator("#field-columns").fill("2");
  await page.locator("#field-columns").press("Enter");
  await page.locator("#field-width").fill("2");
  await page.locator("#field-width").press("Enter");
  await expect(page.locator(".plan .item")).toHaveAttribute("aria-label", /^Bin 2×1×6/);
  // The line below stays about the whole drawer.
  await expect(facts(page)).toHaveText("1 bin and a baseplate for the drawer");
  await expect(page.getByRole("button", { name: "Export drawer" })).toBeVisible();
  // A template changes everything but the place it takes.
  await page.getByLabel("Templates").selectOption({ label: "Honeycomb basket" });
  await expect(page.locator(".plan .item")).toHaveAttribute("aria-label", /^Bin 2×1×8/);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#field-columns")).toHaveValue("2");
  // A click on a free cell lets go of the bin, and so does Escape.
  await page.locator(".plan .socket").last().click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: "Drawer: inside width" })).toBeVisible();
  await page.locator(".plan .item").click();
  await expect(page.locator("#field-columns")).toBeVisible();
  await page.locator(".plan .item").press("Escape");
  await expect(page.locator("#field-columns")).toBeHidden();
  // The single design is another one.
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(page.locator("#field-columns")).toHaveValue("1");
});

test("every kind of part keeps its own design", async ({ page }) => {
  await open(page);
  const width = page.locator("#field-width");
  const go = (name: string) => page.getByRole("button", { name, exact: true }).click();
  await width.fill("3");
  await width.press("Enter");
  await go("Baseplate");
  await expect(width).toHaveValue("2");
  await width.fill("5.5");
  await width.press("Enter");
  // The buttons go to whole units; halves are typed.
  await page.getByRole("button", { name: "Width: more" }).click();
  await expect(width).toHaveValue("6");
  await go("Bin");
  await expect(width).toHaveValue("3");
  await go("Drawer plan");
  await page.locator(".plan .socket").first().click();
  await go("Baseplate");
  await expect(width).toHaveValue("6");
  await ready(page);
  await page.reload();
  await expect(width).toHaveValue("6");
  await go("Bin");
  await expect(width).toHaveValue("3");
});

test("opening a saved bin leaves the drawer plan alone", async ({ page }) => {
  await open(page);
  const got = await savedBy(page, () => page.locator("#store").click());
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").first().click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
  await chosenBy(page, () => page.locator("#open").click(), {
    name: got.name,
    mimeType: "application/json",
    buffer: got.bytes,
  });
  await expect(page.locator(".plan")).toBeHidden();
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
});

test("the whole drawer is shown in 3D, and changes there too", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").nth(0).click();
  await page.keyboard.press("Escape");
  await page.locator(".plan .socket").nth(3).click();
  await page.getByRole("radio", { name: "In 3D" }).check();
  await expect(page.locator(".plan")).toBeHidden();
  await ready(page);
  const picture = () => seenIn(page.locator("#view"));
  const before = await picture();
  // The chosen bin keeps its settings beside the view.
  await page.locator("#field-heightUnits").fill("12");
  await page.locator("#field-heightUnits").press("Enter");
  await ready(page);
  await page.waitForTimeout(100);
  expect((await picture()).equals(before)).toBe(false);
  await page.getByRole("radio", { name: "Plan", exact: true }).check();
  await expect(page.locator(".plan .item")).toHaveCount(2);
  // The single bin has the view to itself again.
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(page.locator("#view")).toBeVisible();
  await expect(page.locator("#solid")).toBeHidden();
});

test("walls can be clamped onto the rims of the baseplate", async ({ page }) => {
  await open(page, "#kind=walls&width=4&depth=3");
  await page.getByRole("checkbox", { name: "Wall right of column 2, piece 1" }).click();
  await page.locator("#field-wallStands").selectOption("rim");
  // The wall that was added is still there, now up to the back.
  await expect(
    page.getByRole("checkbox", { name: "Wall right of column 2, piece 1" }),
  ).toBeChecked();
  await expect(facts(page)).toContainText("170.4 × 128.4");
  // On the half grid the same wall is on another line, counted from the left.
  await page.locator('#field-wallFeet [value="2"]').check();
  await expect(
    page.getByRole("checkbox", { name: "Wall right of column 4, piece 1", exact: true }),
  ).toBeChecked();
  await page.locator('#field-wallFeet [value="1"]').check();
  await expect(
    page.getByRole("checkbox", { name: "Wall right of column 2, piece 1" }),
  ).toBeChecked();
  await page.locator("#field-rimAround").uncheck();
  await expect(facts(page)).toContainText("168 × 126");
  await page.locator('#field-floorStyle [value="flat"]').check();
  await expect(page.locator(".pieces")).toContainText("floor");
});

test("bins that overlap are told", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").first().click();
  await page.locator("#field-width").fill("20");
  await page.locator("#field-width").press("Enter");
  await expect(page.locator("#notes")).toContainText("1 bin sticks out of the drawer");
});

test("a bin of another grid unit is refused where it would overlap, with a message", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const sockets = page.locator(".plan .socket");
  await sockets.nth(0).click();
  await page.keyboard.press("Escape");
  await sockets.nth(1).click();
  await page.locator(".plan .item").first().click();
  await expect(page.locator(".plan .item")).toHaveCount(2);
  await expect(page.locator("#notes")).not.toContainText("overlap");
  await page.locator("details:has(#field-pitch) > summary").click();
  await page.locator("#field-pitch").fill("50");
  await page.locator("#field-pitch").press("Enter");
  await expect(page.locator("#notes")).toContainText("2 bins overlap or stick out");
  await page.locator("#undo").click();
  await expect(page.locator("#notes")).not.toContainText("overlap");
  await page.locator(".plan .item").first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("alert")).toContainText("would overlap another bin");
});

test("walls and cabinets are shown put together or laid out", async ({ page }) => {
  await open(page, "#kind=walls&width=4&depth=3&wallStands=feet&floorStyle=tiles");
  await expect(page.locator(".pieces")).toContainText("4 × L cap, 1 × floor");
  await page.getByRole("checkbox", { name: "Floor in column 2, row 2" }).click();
  await expect(page.locator(".pieces")).toContainText("1 × floor");
  await page.getByRole("checkbox", { name: "Floor in column 3, row 2" }).click();
  await expect(page.locator(".pieces")).not.toContainText("floor");
  await ready(page);
  const before = await facts(page).textContent();
  await page.getByRole("radio", { name: "Print bed" }).check();
  await ready(page);
  await expect(page.getByRole("radio", { name: "Assembled" })).not.toBeChecked();
  expect(await facts(page).textContent()).toBe(before);
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Assembled" })).toBeHidden();
});

test("a bin with a lid is shown shut, and how much goes in is told", async ({ page }) => {
  await open(page);
  const closed = page.getByRole("radio", { name: "Closed" });
  await expect(closed).toBeDisabled();
  await expect(page.locator("#together-closed")).toHaveAttribute(
    "title",
    "Closed: This bin has no lid.",
  );
  // Nobody has changed anything yet.
  await expect(page.locator("#controls summary", { hasText: "changed" })).toHaveCount(0);
  await expect(facts(page)).toContainText(/Inside 81\.6\s×\s81\.6\s×\s35\smm, holds 231\sml/);
  await open(page, "#kind=bin&lid=click");
  await expect(facts(page)).toContainText("83.5 × 83.5 × 45.8 mm");
  await closed.check();
  await ready(page);
  // As high as it is measured in the view.
  await expect(facts(page)).toContainText("83.5 × 83.5 × 48.8 mm");
  await expect(page.locator("#model .size").last()).toHaveText("48.8 mm");
  await page.reload();
  await ready(page);
  await expect(closed).toBeChecked();
  // Without a lid it is shown as ever.
  await open(page, "#kind=bin&width=3&columns=2");
  await expect(page.getByRole("radio", { name: "On the grid" })).toBeChecked();
  await expect(closed).toBeDisabled();
  await expect(facts(page)).toContainText(/Compartments: 2, together \d+\sml/);
  await open(page, "#kind=baseplate");
  await expect(closed).toBeHidden();
  await open(page, "#kind=bin&interior=solid");
  await expect(facts(page)).not.toContainText("holds");
});

test("the drawers of a cabinet have the settings of a bin", async ({ page }) => {
  await open(page, "#kind=cabinet&drawers=2");
  await expect(page.locator("#field-columns")).toBeHidden();
  await page.locator("#field-drawerGrid").uncheck();
  await page.locator("#field-columns").fill("3");
  await page.locator("#field-columns").press("Enter");
  await page.getByRole("checkbox", { name: "Divider right of column 1, row 1" }).click();
  await expect(facts(page)).toContainText("Parts: 3");
  await page.locator("summary", { hasText: "Texts and pictures" }).click();
  await page.getByRole("button", { name: "Add a text" }).click();
  await page.locator("#mark-text").fill("Up;Down");
  await page.locator("#mark-on").selectOption("front");
  await expect(page.locator(".mark title")).toHaveText("Up");
  await page.locator("#mark-on").selectOption("cabinet-left");
  await expect(page.locator(".mark title")).toHaveText("Up;Down");
});

test("the rarer buttons lie in a menu", async ({ page }) => {
  await open(page);
  for (const name of ["Open", "Save"])
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  const store = page.getByRole("button", { name: "About", exact: true });
  await expect(store).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(store).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(store).toBeHidden();
});

test("a click on a divider opens it, by mouse and by keyboard", async ({ page }) => {
  await open(page, "#kind=bin&columns=2&rows=2");
  const wall = page.getByRole("checkbox", { name: "Divider right of column 1, row 1" });
  await expect(wall).toBeChecked();
  await wall.locator(".grab").click({ force: true });
  await expect(wall).not.toBeChecked();
  await wall.focus();
  await page.keyboard.press("Space");
  await expect(wall).toBeChecked();
  await expect(wall).toBeFocused();
});

test("the work is there again after a reload, and a link brings a design", async ({ page }) => {
  await open(page, "#kind=baseplate&width=4");
  await expect(facts(page)).toContainText("168 × 84 mm");
  expect(page.url()).not.toContain("#");
  await page.getByRole("button", { name: "more", exact: false }).first().click();
  await expect(facts(page)).toContainText("210 × 84 mm");
  await page.reload();
  await ready(page);
  await expect(facts(page)).toContainText("210 × 84 mm");
});

test("a model from an STL file is cut out of a solid bin", async ({ page }) => {
  await open(page, "#kind=bin&interior=solid");
  await page.getByLabel("File format").selectOption("stl");
  const before = triangles((await saved(page)).bytes);
  await chooseModel(page);
  await expect(page.getByText("pyramid.stl")).toBeVisible();
  await ready(page);
  expect(triangles((await saved(page)).bytes)).toBeGreaterThan(before);
});

const TOOL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="140mm" height="50mm" viewBox="0 0 140 50"><path d="M20 15h100v20h-100z"/></svg>';
/** Clicks a button that asks for a picture, and gives it a bar in an SVG. */
async function choosePicture(page: Page, button: string, svg = TOOL): Promise<void> {
  await chosenBy(page, () => page.locator(button).click(), {
    name: "a.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
}

test("a picture becomes a pocket of its true size, by its own size or by measuring", async ({
  page,
}) => {
  await open(page, "#kind=bin&width=4&interior=solid");
  await choosePicture(page, "#pick-picture");
  await ready(page);
  await expect(page.locator("#mark-pictureWidth")).toHaveValue("140");
  await expect(page.locator("#mark-on")).toHaveValue("block");
  await expect(page.locator("#notes li")).toHaveCount(0);
  // The line starts out half as long as the picture is wide.
  await page.getByRole("button", { name: "Measure…" }).click();
  await page.getByLabel("This line is long").click();
  await page.keyboard.type("50");
  await page.getByRole("button", { name: "Use this length" }).click();
  await expect(page.locator("#mark-pictureWidth")).toHaveValue("100");
  await expect(page.locator("#measured")).toBeHidden();
  // An end is moved with the keys: the line gets longer, the picture smaller.
  await page.getByRole("button", { name: "Measure…" }).click();
  await page.getByRole("button", { name: /End 2 of the line/ }).press("Shift+ArrowRight");
  await page.getByLabel("This line is long").fill("x");
  await page.getByRole("button", { name: "Use this length" }).click();
  await expect(page.locator("#measured")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("This line is long").fill("50");
  await page.getByRole("button", { name: "Use this length" }).click();
  await expect(page.locator("#mark-pictureWidth")).not.toHaveValue("100");
  expect(Number(await page.locator("#mark-pictureWidth").inputValue())).toBeLessThan(100);
});

/** Lets go of a file over the page, or pastes it. */
const bring = (page: Page, how: "drop" | "paste", name: string, type: string, text: string) =>
  page.evaluate(
    ({ how, name, type, text }) => {
      const data = new DataTransfer();
      data.items.add(new File([text], name, { type }));
      const o = { bubbles: true, cancelable: true };
      if (how === "paste")
        document.body.dispatchEvent(new ClipboardEvent("paste", { ...o, clipboardData: data }));
      else
        for (const what of ["dragover", "drop"])
          document.body.dispatchEvent(new DragEvent(what, { ...o, dataTransfer: data }));
    },
    { how, name, type, text },
  );

const chooseModelByDrop = (page: Page) =>
  bring(
    page,
    "drop",
    "wedge.stl",
    "",
    "solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 9 0 0\nvertex 0 9 0\nendloop\nendfacet\nendsolid a",
  );

test("the button opens whatever can be dropped", async ({ page }) => {
  await open(page, "#kind=bin&width=2&depth=2&heightUnits=5");
  const button = page.getByTitle("Open design, STL file or picture…");
  const pick = (name: string, mimeType: string, text: string) =>
    chosenBy(page, () => button.click(), { name, mimeType, buffer: Buffer.from(text) });
  await pick("a.svg", "image/svg+xml", TOOL);
  await expect(page.locator(".thumb img")).toHaveCount(1);
  await pick("x.txt", "text/plain", "x");
  await expect(page.locator("#toast")).toContainText("Only designs, STL files and pictures");
  const file = { program: "KrimsKramsBoxMaker", format: 1, design: { width: 3 } };
  await pick("x.json", "application/json", JSON.stringify(file));
  await expect(page.locator("#field-width")).toHaveValue("3");
});

test("the small prints to try are called in the page's language", async ({ page }) => {
  await inLanguage(page, "KrimsKramsBoxMaker", "de");
  await open(page, "#kind=bin&magnets=press");
  await unfold(page, "Magnete und Schrauben");
  const fit = page.getByRole("button", { name: "Passprobe speichern" });
  expect((await savedBy(page, () => fit.click())).name).toMatch(/^Passprobe\./);
  await page.getByRole("button", { name: "Schubladenplan" }).first().click();
  await page.locator(".plan .socket").first().click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
  await page.keyboard.press("Escape");
  const drawer = page.locator("#drawer-test");
  await expect(drawer).toBeVisible();
  expect((await savedBy(page, () => drawer.click())).name).toMatch(/^Schubladenprobe\./);
});

test("designs, models and pictures can be dropped and pasted", async ({ page }) => {
  await open(page, "#kind=bin&width=4");
  // Some systems give a drawing no type.
  await bring(page, "paste", "a.svg", "", TOOL);
  await ready(page);
  await expect(page.getByRole("button", { name: "1: Picture", exact: true })).toBeVisible();
  const stl =
    "solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 9 0 0\nvertex 0 9 0\nendloop\nendfacet\nendsolid a";
  await bring(page, "drop", "wedge.stl", "", stl);
  await expect(page.locator('#field-interior [value="solid"]')).toBeChecked();
  await expect(page.getByText("wedge.stl")).toBeVisible();
  const design = { program: "KrimsKramsBoxMaker", format: 1, name: "Lid: box", design: {} };
  await bring(page, "drop", "x.json", "", JSON.stringify({ ...design, design: { width: 3 } }));
  await expect(page.locator("#field-width")).toHaveValue("3");
  await expect(page.locator("#name")).toHaveValue("Lid: box");
  await bring(page, "drop", "x.txt", "text/plain", "x");
  await expect(page.getByRole("alert")).toContainText("Only designs, STL files and pictures");
  await page.getByRole("button", { name: "Baseplate" }).click();
  await bring(page, "drop", "a.svg", "image/svg+xml", TOOL);
  await expect(page.getByRole("alert")).toContainText("There is no place for a.svg here");
});

test("the work gets a name, which its files and the tab have", async ({ page }) => {
  await open(page);
  const name = page.locator("#name");
  await expect(name).toHaveAttribute("placeholder", "bin-2x2x6");
  await name.fill("Screws/M3");
  // It stays as typed; only a file cannot be called that.
  await expect(name).toHaveValue("Screws/M3");
  expect((await saved(page)).name).toBe("Screws M3.3mf");
  await expect(page).toHaveTitle("Screws/M3 – KrimsKramsBoxMaker");
  const got = await savedBy(page, () => page.keyboard.press("Control+s"));
  expect(got.name).toBe("Screws M3.json");
  expect(got.bytes.toString()).toContain('"name": "Screws/M3"');
  // Each kind of part has a name of its own, also after a reload.
  await page.getByRole("button", { name: "Baseplate" }).click();
  await expect(name).toHaveValue("");
  await page.reload();
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(name).toHaveValue("Screws/M3");
});

test("a slider changes a length, and the number beside it takes more", async ({ page }) => {
  await open(page);
  await unfold(page, "Walls and finger cutouts");
  const slider = page.locator('[data-key="wall"] input[type=range]');
  await slider.fill("2");
  await expect(page.locator("#field-wall")).toHaveValue("2");
  // Undo works while the slider has the focus.
  await page.keyboard.press("Control+z");
  await expect(page.locator("#field-wall")).toHaveValue("0.95");
  await expect(slider).toHaveValue("0.95");
});

test("the digits turn the view, but not while typing", async ({ page }) => {
  await open(page);
  const shot = () => seenIn(page.locator("#view"));
  const corner = await shot();
  await expect(page.getByRole("button", { name: "Top", exact: true })).toHaveAttribute(
    "title",
    "Look from: top (Shift+3)",
  );
  await page.locator("#name").press("3");
  expect((await shot()).equals(corner)).toBe(true);
  await page.locator("#name").fill("");
  await page.locator("#name").blur();
  await page.keyboard.press("3");
  await expect.poll(async () => (await shot()).equals(corner)).toBe(false);
  await page.keyboard.press("1");
  await expect.poll(async () => (await shot()).equals(corner)).toBe(true);
});

test("numbers read from the left in Arabic too", async ({ page }) => {
  await inLanguage(page, "KrimsKramsBoxMaker", "ar");
  await open(page, "#kind=walls&wallStands=rim&rimPlay=-0.05");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("#field-rimPlay")).toHaveCSS("direction", "ltr");
});

test("Escape takes back what is being pulled", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const a = await page.locator(".plan .socket").first().boundingBox();
  if (!a) throw new Error("no cell");
  await page.mouse.move(a.x + 9, a.y + 9);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width * 1.5, a.y + 9, { steps: 3 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".plan .item")).toHaveCount(0);
});

test("a worker that dies is replaced, and the page says so", async ({ page }) => {
  // Keeps the page's workers, to end one as the browser does when its memory is full.
  await page.addInitScript(() => {
    const all: Worker[] = [];
    const Real = Worker;
    Object.assign(window, {
      all,
      Worker: class extends Real {
        constructor(...how: ConstructorParameters<typeof Worker>) {
          super(...how);
          all.push(this);
        }
      },
    });
  });
  await open(page);
  await page.evaluate(() => {
    const [one] = (window as unknown as { all: Worker[] }).all;
    if (one) one.postMessage = () => one.dispatchEvent(new ErrorEvent("error"));
  });
  const width = page.locator("#field-width");
  await width.fill("3");
  await width.press("Enter");
  await expect(page.getByText("This was too much for the browser.")).toBeVisible();
  await expect(page.locator("#working")).toBeHidden();
  await width.fill("4");
  await width.press("Enter");
  await expect(page.locator("#facts")).toContainText("167.5");
  await expect(page.getByText("This was too much for the browser.")).toBeHidden();
});

test("undo works from a number box once its number is taken", async ({ page }) => {
  await open(page);
  const width = page.locator("#field-width");
  await width.fill("5");
  await width.press("Enter");
  await width.press("Control+z");
  await expect(width).toHaveValue("2");
  // What is being typed is the field's own to take back.
  await width.press("ArrowUp");
  await expect(width).toHaveValue("3");
  await width.pressSequentially("7");
  await width.press("Control+z");
  await width.press("Escape");
  await expect(page.locator("#facts")).toContainText("125.5");
});

test("undo leaves the design alone while the about box is open", async ({ page }) => {
  await open(page);
  await page.locator("#field-width").fill("5");
  await page.locator("#field-width").press("Enter");
  await page.locator("#about").evaluate((box: HTMLDialogElement) => box.showModal());
  await page.keyboard.press("Control+z");
  await expect(page.locator("#field-width")).toHaveValue("5");
});

test("what is being typed stays when a build ends", async ({ page }) => {
  await open(page);
  await unfold(page, "Walls and finger cutouts");
  const wall = page.locator("#field-wall");
  await page.locator('[data-key="wall"] input[type=range]').fill("2");
  await wall.fill("3.");
  await ready(page);
  await page.waitForTimeout(300);
  await expect(wall).toHaveValue("3.");
});

test("a long build says so", async ({ page }) => {
  await open(
    page,
    "#kind=bin&width=8&depth=8&wallPattern=voronoi&floorPattern=voronoi&patternCell=4",
  );
  await expect(page.locator("#working")).toBeHidden();
  await page.evaluate(() => {
    const seen = new MutationObserver(() => {
      if (document.querySelector("#working")?.textContent) document.body.dataset.told = "yes";
    });
    const line = document.querySelector("#working");
    if (line) seen.observe(line, { childList: true, characterData: true, subtree: true });
  });
  const before = await page.locator("#view").boundingBox();
  await page.locator("#working").evaluate((e: HTMLElement) => {
    e.hidden = false;
  });
  expect(await page.locator("#view").boundingBox()).toEqual(before);
  await page.locator("#working").evaluate((e: HTMLElement) => {
    e.hidden = true;
  });
  await page.locator("#field-width").fill("16");
  await page.locator("#field-width").press("Enter");
  await expect(page.locator("body")).toHaveAttribute("data-told", "yes", { timeout: 20_000 });
});

test("a fit test is saved beside the setting it is for", async ({ page }) => {
  await open(page, "#kind=bin&magnets=press");
  await page.getByLabel("File format").selectOption("stl");
  await unfold(page, "Magnets and screws");
  const got = await savedBy(page, () =>
    page.getByRole("button", { name: "Save fit test" }).click(),
  );
  expect(got.name).toMatch(/fit.*\.stl$/);
  expect(triangles(got.bytes)).toBeGreaterThan(500);
  await page.locator("#field-magnets").selectOption("none");
  await expect(page.getByRole("button", { name: "Save fit test" })).toHaveCount(0);
});

test("sizes that turn out of the view do not make the page larger", async ({ page }) => {
  await open(page);
  expect(await sizesFaults(page, page.locator("#view"))).toEqual([]);
});

test("view and settings are where they were in each part of the program", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 600 });
  await open(page);
  const view = page.locator("#view");
  const settings = page.locator("#settings");
  const go = (name: string) => page.locator("header").getByRole("button", { name }).click();
  /** Where the size in width is written: it moves with the view. */
  const at = async () => {
    await expect(view).toHaveAttribute("data-drawn", "true");
    return page
      .locator(".size")
      .first()
      .evaluate((e) => [parseFloat(e.style.left), parseFloat(e.style.top)]);
  };
  const scrolled = () => settings.evaluate((e) => e.scrollTop);
  await go("Bin walls");
  await expect(page.locator("#facts")).toContainText("Parts: 8");
  const walls = await at();
  await go("Drawer plan");
  await page.locator("#solid").getByText("In 3D").click();
  // The drawer is there, no longer the walls.
  await expect(page.locator(".size").first()).toContainText("336");
  await expect(view).toHaveAttribute("data-drawn", "true");
  const box = await view.boundingBox();
  if (!box) throw new Error("no view");
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -300);
  await page.waitForTimeout(100);
  const near = await at();
  await settings.evaluate((e) => {
    e.scrollTop = 200;
  });
  await go("Bin walls");
  await expect.poll(at).toEqual(walls);
  expect(await scrolled()).toBe(0);
  await go("Drawer plan");
  await expect.poll(at).toEqual(near);
  expect(await scrolled()).toBe(200);
});

test("an area of walls is pulled open in the drawer plan, beside a bin", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const cells = page.locator(".plan .socket");
  const pull = async (from: number, to: number) => {
    const a = await cells.nth(from).boundingBox();
    const b = await cells.nth(to).boundingBox();
    if (!a || !b) throw new Error("no cell");
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.up();
  };
  const back = page.getByRole("button", { name: "Back to the drawer" });
  await pull(0, 1);
  await back.click();
  const making = page.getByRole("radiogroup", { name: "Pull open" });
  await making.getByText("Bin walls").click();
  // Cells count from the front left, eight in a row.
  await pull(2, 12);
  const walls = page.getByRole("button", { name: "Walls 3×2×6 at column 3, row 1" });
  await expect(walls).toBeVisible();
  await expect(walls.locator(".stands")).toHaveCount(10);
  await expect(page.locator("#field-rimAround")).toBeDisabled();
  await page.getByRole("checkbox", { name: "Wall right of column 1, piece 1" }).click();
  await expect(walls.locator(".stands")).toHaveCount(11);
  await back.click();
  await expect(making.getByRole("radio", { name: "Bin walls" })).toBeChecked();
  await expect(page.locator("#plan-list")).toContainText("1 × walls-3x2x6");
  await expect(page.locator("#facts")).toContainText("1 area of bin walls");
  // Walls need the plate below them.
  await page.getByRole("button", { name: "One layer up" }).click();
  await expect(making.getByRole("radio", { name: "Bin walls" })).toBeDisabled();
  await expect(making.getByRole("radio", { name: "Bin", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "One layer down" }).click();
  await page.locator("#solid").getByText("In 3D").click();
  await expect(page.locator("#view canvas, canvas").first()).toHaveAttribute("data-drawn", "true");
  const got = await savedBy(page, () =>
    page.getByRole("button", { name: "Export drawer" }).click(),
  );
  expect(got.name).toMatch(/^drawer-plan/);
});

/** Pulls from the middle of one thing by a share of a cell of the plan. */
async function pullBy(page: Page, from: Locator, across: number, up: number): Promise<void> {
  const a = await from.boundingBox();
  const cell = await page.locator(".plan .socket").first().boundingBox();
  if (!a || !cell) throw new Error("nothing to pull");
  const unit = (cell.width * 42) / 40;
  const [x, y] = [a.x + a.width / 2, a.y + a.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + across * unit, y - up * unit, { steps: 5 });
  await page.mouse.up();
}
/** The handle that pulls these sides, as "1,0" for the right one. */
const handleOf = (page: Page, sides: string) => page.locator(`#plan [data-sides="${sides}"]`);

test("a bin of the plan is resized, copied and deleted right there", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").first().click();
  const bar = page.getByRole("toolbar", { name: "The chosen bin" });
  await expect(bar).toBeVisible();
  await pullBy(page, handleOf(page, "1,-1"), 2, 1);
  await expect(page.getByRole("button", { name: "Bin 3×2×6 at column 1, row 1" })).toBeVisible();
  await expect(page.locator("#field-width")).toHaveValue("3");
  // One step for undo, and never into something else.
  await page.locator("#undo").click();
  await expect(page.getByRole("button", { name: "Bin 1×1×6 at column 1, row 1" })).toBeVisible();
  await bar.getByRole("button", { name: "Copy the chosen bin" }).click();
  await expect(page.locator(".plan .item")).toHaveCount(2);
  await page.locator(".plan .item").first().click();
  await pullBy(page, handleOf(page, "0,-1"), 0, 5);
  await expect(page.getByRole("alert")).toContainText("would overlap another bin");
  await expect(page.getByRole("button", { name: "Bin 1×1×6 at column 1, row 1" })).toBeVisible();
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "Remove the chosen bin" }).click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
  await expect(bar).toBeHidden();
  await expect(page.locator("#plan .handles")).toBeHidden();
});

test("half a cell needs no switch: feet, walls and plate follow the place", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator("#making").getByText("Bin walls").click();
  await page.locator(".plan .socket").first().click();
  await pullBy(page, handleOf(page, "1,0"), 0.5, 0);
  await expect(
    page.getByRole("button", { name: "Walls 1.5×1×6 at column 1, row 1" }),
  ).toBeVisible();
  const walls = page.locator("#field-wallFeet");
  await expect(walls.getByRole("radio", { name: "Automatic" })).toBeChecked();
  await expect(page.locator(".row[data-key='wallFeet'] .used")).toHaveText("Half grid");
  await expect(page.locator(".plan .halved")).toHaveCount(2);
  const notes = page.locator("#notes");
  await expect(notes).toContainText("the baseplate has half cells");
  await page.getByRole("button", { name: "Back to the drawer" }).click();
  // A click into the half that is left beside them makes a bin for just that.
  await page.locator("#making").getByText("Bin", { exact: true }).click();
  const second = await page.locator(".plan .socket").nth(1).boundingBox();
  if (!second) throw new Error("no cell");
  await page.mouse.click(second.x + second.width * 0.75, second.y + second.height / 2);
  await expect(
    page.getByRole("button", { name: "Bin 0.5×1×6 at column 2.5, row 1" }),
  ).toBeVisible();
  const feet = page.locator("#field-feet");
  const used = page.locator(".row[data-key='feet'] .used");
  await unfold(page, "Floor and feet");
  await expect(feet.locator("input[value='auto']")).toBeChecked();
  await expect(used).toHaveText("Half grid");
  // Moved to whole cells it needs none; one that was chosen stays.
  await feet.locator("label", { has: page.locator("input[value='4']") }).click();
  await expect(used).toHaveText("");
  await page.keyboard.press("Escape");
  await page.locator(".plan .item").last().click();
  await pullBy(page, page.locator(".plan .item").last(), 1.5, 0);
  await expect(feet.locator("input[value='4']")).toBeChecked();
  await feet.locator("label", { has: page.locator("input[value='auto']") }).click();
  await pullBy(page, handleOf(page, "1,0"), 0.5, 0);
  await expect(page.getByRole("button", { name: "Bin 1×1×6 at column 4, row 1" })).toBeVisible();
  await expect(used).toHaveText("Full grid");
  await expect(page.locator(".plan .wrong")).toHaveCount(0);
  // Chosen for the full grid it is told where it does not fit.
  await page.locator("#field-width").fill("1.5");
  await page.locator("#field-width").press("Enter");
  await page.locator(".plan .item").last().focus();
  await page.keyboard.press("Shift+ArrowRight");
  await feet.locator("label", { has: page.locator("input[value='1']") }).click();
  await expect(notes).toContainText("1 part of the plan stands between two cells or on half cells");
  // By itself a bin has no place to follow.
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(feet.locator("label").first()).toBeHidden();
});

test("the plate gets half cells at its edge when something is pulled there", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  // 12 mm are left on each side, less than a third of a cell.
  await page.locator("#plan-width").fill("192");
  await page.locator("#plan-width").press("Enter");
  const cells = page.locator(".plan .socket");
  const before = await cells.count();
  await expect(page.locator(".plan .spare")).toHaveCount(1);
  await cells.nth(3).click();
  await page.getByRole("button", { name: "Back to the drawer" }).click();
  await page
    .locator("#plan-settings")
    .getByRole("button", { name: /^Fill free/ })
    .click();
  await expect(page.locator(".plan .item")).not.toHaveCount(1);
  await page
    .locator("#plan-settings")
    .getByRole("button", { name: /^Fill free/ })
    .click();
  await expect(page.getByRole("alert")).toHaveText("Only half cells are free.");
  await page.locator("#undo").click();
  await page.locator(".plan .item").first().click();
  // Wherever it is let go beyond the last cell, on the strip or outside of the drawer.
  for (const far of [0.2, 3]) {
    await pullBy(page, handleOf(page, "1,0"), far, 0);
    await expect(
      page.getByRole("button", { name: "Bin 1.5×1×6 at column 4, row 1" }),
    ).toBeVisible();
    if (far < 1) await page.locator("#undo").click();
  }
  expect(await cells.count()).toBeGreaterThan(before);
  await expect(page.locator(".plan .spare")).toHaveCount(0);
  await page.getByRole("button", { name: "Remove the chosen bin" }).click();
  await expect(cells).toHaveCount(before);
});

test("a bin of the drawer is deleted in 3D, by its button or the key", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").nth(0).click();
  await page.keyboard.press("Escape");
  await page.locator(".plan .socket").nth(4).click();
  await page.getByRole("radio", { name: "In 3D" }).check();
  await ready(page);
  const bar = page.getByRole("toolbar", { name: "The chosen bin" });
  await expect(bar).toBeVisible();
  await bar.getByRole("button", { name: "Remove the chosen bin" }).click();
  await expect(bar).toBeHidden();
  await expect(facts(page)).toContainText("1 bin and a baseplate");
  await expect(page.getByRole("alert")).toHaveText("Undo brings it back.");
  await page.locator("#undo").click();
  await expect(facts(page)).toContainText("2 bins and a baseplate");
  // The key works right after switching the view, too.
  await page.getByRole("radio", { name: "Plan", exact: true }).check();
  await page.locator(".plan .item").first().click();
  await page.getByRole("radio", { name: "In 3D" }).check();
  await page.keyboard.press("Delete");
  await expect(facts(page)).toContainText("1 bin and a baseplate");
});

test("a finger resizes a bin of the plan by one large handle", async ({ browser }) => {
  const context = await browser.newContext({
    ...{ hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } },
  });
  const page = await context.newPage();
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).tap();
  const bar = page.getByRole("toolbar", { name: "The chosen bin" });
  // In the front row, too, nothing lies over what deletes it.
  await page.locator(".plan .socket").first().tap();
  await bar.getByRole("button", { name: "Remove the chosen bin" }).tap();
  await expect(page.locator(".plan .item")).toHaveCount(0);
  await page.locator(".plan .socket").first().tap();
  const handle = page.locator("#plan [data-sides]:visible");
  await expect(handle).toHaveCount(1);
  const [grip, item] = [
    await handle.boundingBox(),
    await page.locator(".plan .item").boundingBox(),
  ];
  if (!grip || !item) throw new Error("nothing there");
  expect(grip.width).toBeGreaterThanOrEqual(44);
  // Its middle lies outside, on the side where there is room to pull it to.
  expect(grip.x + grip.width / 2).toBeGreaterThan(item.x + item.width);
  expect(grip.y + grip.height / 2).toBeLessThan(item.y);
  await pullBy(page, handle, 1, 1);
  await expect(page.locator(".plan .item")).toHaveAttribute("aria-label", /^Bin 2×2×6/);
  await context.close();
});

test("the drawer plan saves a quick print to try whether all of it fits", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.getByLabel("File format").selectOption("3mf");
  const cells = page.locator(".plan .socket");
  await cells.first().click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
  const back = page.getByRole("button", { name: "Back to the drawer" });
  if (await back.isVisible()) await back.click();
  const button = page.getByRole("button", { name: "Save drawer test" });
  const got = await savedBy(page, () => button.click());
  expect(got.name).toMatch(/^drawer-test\.(3mf|zip)$/);
  await expect(button).toBeEnabled();
});

test("a baseplate is split where a line is clicked", async ({ page }) => {
  await open(page, "#kind=baseplate&width=4&depth=2");
  await unfold(page, "Parts to print");
  await expect(facts(page)).not.toContainText("Parts:");
  await page.getByRole("checkbox", { name: "Split right of column 1" }).press("Enter");
  await expect(facts(page)).toContainText("168 × 84 mm · Parts: 3");
  await page.getByRole("checkbox", { name: "Split right of column 1" }).press("Enter");
  await expect(facts(page)).not.toContainText("Parts:");
});

test("weight and time are told, and the cost once there is a price", async ({ page }) => {
  await open(page);
  await expect(facts(page)).toContainText(/About \d+ g PETG, .*min to print$/);
  await page.getByRole("button", { name: "Menu" }).click();
  await page.locator("#price").fill("25,5");
  await page.locator("#price").press("Enter");
  await expect(facts(page)).toContainText(/filament for \d+\.\d\d$/);
  await page.reload();
  await expect(facts(page)).toContainText("filament for");
  await expect(page.locator("#price")).toHaveValue("25.5");
  // On a phone, too.
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(facts(page).getByText("g PETG")).toBeVisible();
});

test("a drawer is filled to its sides and in layers, and what is printed is ticked off", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const enter = async (name: string, value: string) => {
    await page.getByRole("textbox", { name }).fill(value);
    await page.getByRole("textbox", { name }).press("Enter");
  };
  await enter("Drawer: inside width", "190");
  await enter("Drawer: inside depth", "100");
  const fill = page.getByRole("button", { name: "Fill free cells with bins" });
  const items = page.locator(".plan .item");
  await fill.click();
  await expect(items).toHaveCount(8);
  await fill.click();
  await expect(page.getByText("Only half cells are free.")).toBeVisible();
  await page.getByRole("button", { name: "Extend edge bins to the drawer's sides" }).click();
  await expect(items.first()).toHaveClass(/item/);
  await expect(page.locator("#plan-list")).toContainText("52x49mm");

  // The second layer is empty, and its bins stand on the first.
  await page.getByRole("button", { name: "One layer up" }).click();
  await expect(page.locator("#layer")).toHaveText("2");
  await expect(items).toHaveCount(0);
  await expect(page.locator(".plan .under")).toHaveCount(8);
  await page.locator(".plan .socket").first().click();
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(1);
  await expect(page.locator("#notes .failed")).toHaveCount(0);
  await enter("Drawer: inside height", "80");
  await expect(page.locator("#notes")).toContainText("Too high for the drawer");
  await enter("Drawer: inside height", "100");
  await expect(page.locator("#notes .failed")).toHaveCount(0);
  await page.getByRole("button", { name: "One layer up" }).click();
  await page.locator(".plan .socket").nth(3).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#notes")).toContainText("does not stand firmly");
  await page.getByRole("button", { name: "Undo", exact: true }).click();

  // Everything but the baseplate is printed: only that is exported.
  const ticks = page.locator("#plan-list input");
  const count = await ticks.count();
  for (let i = 1; i < count; i++) await ticks.nth(i).check();
  await page.reload();
  await expect(ticks.last()).toBeChecked();
  await expect(ticks.first()).not.toBeChecked();
  expect((await saved(page)).name).toBe("1x-baseplate.3mf");
  await page.getByRole("button", { name: "Weight, time and cost" }).click();
  await expect(page.locator("#weighed")).toContainText(/About \d+ g PETG/, { timeout: 20_000 });
  // Another drawer needs another plate, and the weight is that of the old one.
  await ticks.first().check();
  await enter("Drawer: inside width", "200");
  await expect(ticks.first()).not.toBeChecked();
  await expect(page.locator("#weighed")).toBeHidden();
});

test("bins are pulled open in the drawer plan, moved, edited and saved together", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.getByRole("textbox", { name: "Drawer: inside width" }).fill("170");
  await page.getByRole("textbox", { name: "Drawer: inside width" }).press("Enter");
  await page.getByRole("textbox", { name: "Drawer: inside depth" }).fill("90");
  await page.getByRole("textbox", { name: "Drawer: inside depth" }).press("Enter");
  const cells = page.locator(".plan .socket");
  await expect(cells).toHaveCount(8);
  const pull = async (from: number, to: number) => {
    const a = await cells.nth(from).boundingBox();
    const b = await cells.nth(to).boundingBox();
    if (!a || !b) throw new Error("no cell");
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.up();
  };
  // Cells count from the front left.
  await pull(0, 1);
  const first = page.getByRole("button", { name: "Bin 2×1×6 at column 1, row 1" });
  await expect(first).toBeVisible();
  await pull(0, 6);
  await expect(page.getByRole("button", { name: "Bin 2×1×6 at column 3, row 2" })).toBeVisible();
  await page.getByRole("button", { name: "Copy the chosen bin" }).click();
  await page.getByRole("button", { name: "Back to the drawer" }).click();
  await expect(page.locator("#plan-list")).toContainText("2 × bin-2x1x6");

  await page.locator(".plan .item").first().dblclick();
  await expect(page.getByText("belongs to the drawer plan")).toBeVisible();
  // After a reload the plan is there, and the single bin is still another one.
  await ready(page);
  await page.reload();
  await expect(page.locator(".plan .item")).toHaveCount(2);
  await page.locator(".plan .item").first().dblclick();
  await page.locator("#field-heightUnits").fill("3");
  await page.locator("#field-heightUnits").press("Enter");
  await page.getByRole("button", { name: "Back to the plan" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#plan-list li")).toHaveCount(3);

  const all = await saved(page);
  expect(all.name).toBe("drawer-plan.zip");
  for (const name of ["1x-baseplate.3mf", "1x-bin-2x1x6.3mf", "1x-bin-2x1x3.3mf"]) {
    expect(all.bytes.includes(name)).toBe(true);
  }
});

test("a design is kept as a file and opened again; other files are refused", async ({ page }) => {
  await open(page, "#kind=cabinet&drawers=3");
  const got = await savedBy(page, () => page.locator("#store").click());
  const path = { name: got.name, mimeType: "application/json", buffer: got.bytes };
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  const pick = async (files: Parameters<Awaited<ReturnType<typeof choose>>["setFiles"]>[0]) =>
    (await choose()).setFiles(files);
  const choose = async () => {
    const [c] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator("#open").click(),
    ]);
    return c;
  };
  await pick(path);
  await expect(page.locator("#field-drawers")).toHaveValue("3");
  await pick({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("[1]") });
  await expect(page.getByRole("alert")).toContainText("holds no design");
});

test("texts are added, moved, turned and split, each compartment its own", async ({ page }) => {
  const errors = await open(page, "#kind=bin&width=3&depth=2&columns=2");
  await page.locator("summary", { hasText: "Texts and pictures" }).click();
  await page.getByRole("button", { name: "Add a text" }).click();
  await page.locator("#mark-text").fill("M3\\;M4;Nuts");
  await ready(page);
  const pieces = page.locator(".mark");
  await expect(pieces).toHaveCount(2);
  await expect(pieces.first()).toContainText("M3;M4");
  await page.getByRole("button", { name: "One for each compartment" }).click();
  await ready(page);
  await expect(page.locator(".mark-list button")).toHaveCount(2);

  // The second one, by its box in the drawing.
  await pieces.nth(1).click();
  await expect(page.locator("#mark-cell")).toHaveValue("2");
  await ready(page);
  const box = await pieces.nth(1).locator("rect").boundingBox();
  if (!box) throw new Error("no box");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 10, y - 15, { steps: 3 });
  await page.mouse.up();
  await ready(page);
  expect(Number(await page.locator("#mark-x").inputValue())).toBeLessThan(-1);
  expect(Number(await page.locator("#mark-y").inputValue())).toBeGreaterThan(1);
  await pieces.nth(1).focus();
  await page.keyboard.press("r");
  await expect(page.locator("#mark-turn")).toHaveValue("15");
  await expect(pieces.nth(1)).toBeFocused();
  // Every one of quick steps counts, without waiting for the bin.
  await ready(page);
  const before = Number(await page.locator("#mark-y").inputValue());
  await page.evaluate(() => {
    for (let i = 0; i < 5; i++)
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
  });
  await expect(page.locator("#mark-y")).toHaveValue(String(Math.round((before - 5) * 10) / 10));

  await page.locator("#mark-on").selectOption("front");
  await ready(page);
  await expect(page.locator("#mark-cell")).toBeHidden();
  await expect(pieces).toHaveCount(1);
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.locator(".mark-list button")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("a picture is converted, and is still there after a reload", async ({ page }) => {
  const errors = await open(page, "#kind=bin");
  await page.locator("summary", { hasText: "Texts and pictures" }).click();
  const pick = async (name: string, mimeType: string, content: string) => {
    await chosenBy(page, () => page.getByRole("button", { name: "Add a picture…" }).click(), {
      name,
      mimeType,
      buffer: Buffer.from(content),
    });
  };
  await pick("notes.png", "image/png", "no picture");
  await expect(page.getByText("This file is no picture the browser can read.")).toBeVisible();
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
  await pick("dot.svg", "image/svg+xml", svg);
  await expect(page.locator(".mark")).toHaveCount(1);
  await expect(page.locator("#mark-size")).toHaveValue("30");
  await expect(page.locator("#mark-threshold")).toBeHidden();
  await unfold(page, "Conversion");
  await page.locator("#mark-autoThreshold").uncheck();
  await expect(page.locator("#mark-threshold")).toBeVisible();
  await page.locator("#mark-convert").selectOption("dots");
  await expect(page.locator("#mark-dots")).toBeVisible();
  await page.locator("#mark-convert").selectOption("steps");
  await ready(page);
  await expect(page.locator("#notes li")).toHaveCount(0);
  await page.reload();
  await ready(page);
  await page.locator("summary", { hasText: "Texts and pictures" }).click();
  await expect(page.locator(".mark path")).toHaveCount(4);
  expect(errors).toEqual([]);
});

test("a picture is split into the filaments that were entered", async ({ page }) => {
  const errors = await open(page);
  await unfold(page, "Filaments in the printer");
  const add = page.getByRole("button", { name: "Add a filament" });
  const code = (n: number) => page.locator(`#field-filaments-${n - 1}`);
  const more = (n: number) => page.getByRole("button", { name: /^More about/ }).nth(n - 1);
  const type = async (n: number, colour: string) => {
    if (await code(n).isHidden()) await more(n).click();
    await code(n).fill(colour);
    await code(n).press("Enter");
  };
  // Two are there from the beginning.
  await type(1, "20 20 20");
  await type(2, "nonsense");
  await expect(code(2)).toHaveAttribute("aria-invalid");
  await type(2, "cmyk 0 100 100 0");
  await expect(code(2)).toHaveValue("#ff0000");
  await add.click();
  await type(3, "#0000ff");
  await page.getByRole("combobox", { name: "Finish" }).nth(2).selectOption("Silk");
  // Names and finishes stay with their colours when one before them goes.
  const names = page.locator(".filament-name");
  for (const [i, name] of ["Night", "Cherry", "Sea & sky"].entries()) {
    await names.nth(i).fill(name);
    await names.nth(i).press("Enter");
  }
  await add.click();
  await expect(names).toHaveCount(4);
  await page.getByRole("button", { name: "Delete Filament 4" }).click();
  await expect(names).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();

  await page.locator("summary", { hasText: "Texts and pictures" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Add a picture…" }).click(),
  ]);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><circle cx="5" cy="5" r="4" fill="#d22"/><circle cx="15" cy="5" r="4" fill="#22c"/></svg>';
  await chooser.setFiles({ name: "a.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg) });
  await unfold(page, "Conversion");
  await page.locator("#mark-convert").selectOption("colours");
  await expect(facts(page)).toContainText("Parts: 3");
  const { bytes } = await saved(page);
  expect(bytes.includes("Metadata/model_settings.config")).toBe(true);
  // A new design starts with the same filaments.
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect(code(3)).toHaveValue("#0000ff");
  await expect(names.nth(2)).toHaveValue("Sea & sky");
  await page.getByRole("button", { name: "Delete Night" }).click();
  await expect(names).toHaveCount(2);
  await expect(names.nth(0)).toHaveValue("Cherry");
  await expect(page.locator("#field-filaments-0-finish")).toHaveValue("matt");
  await expect(page.locator("#field-filaments-1-finish")).toHaveValue("silk");
  await expect(code(1)).toHaveValue("#ff0000");
  expect(errors).toEqual([]);
});

test("a baseplate's edges are entered around its plan, linked or each by itself", async ({
  page,
}) => {
  const errors = await open(page, "#kind=baseplate&width=3&depth=2");
  const field = (name: string) => page.locator(`#field-${name}`);
  const type = async (name: string, value: string) => {
    await field(name).fill(value);
    await field(name).press("Enter");
    await ready(page);
  };
  await type("edgeFront", "5");
  await expect(field("edgeBack")).toHaveValue("5");
  await expect(facts(page)).toContainText("136 × 94 mm");
  // Nothing moves, and unlinked every side starts with the width it had.
  const link = page.getByRole("button", { name: "The same on all sides" });
  const before = await link.boundingBox();
  await link.click();
  expect(await link.boundingBox()).toEqual(before);
  await expect(link).toHaveAttribute("aria-pressed", "false");
  await type("edgeLeft", "10");
  await expect(facts(page)).toContainText("141 × 94 mm");
  await expect(field("edgeBack")).toHaveValue("5");
  await type("edgeRight", "0");
  await type("edgeFront", "0");
  await type("edgeBack", "0");
  await expect(facts(page)).toContainText("136 × 84 mm");
  await expect(page.locator(".edges")).toHaveAttribute("data-lit", "back");
  await expect(field("coveLeft")).toBeHidden();
  await page.locator("summary", { hasText: "Outside edge" }).click();
  await type("edgeCorner", "30");
  await expect(page.locator("#notes")).toContainText("The corner is only 4.0 mm round");
  await type("coveRadius", "6.2");
  await expect(facts(page)).toContainText("141 × 94 mm");
  await field("coveRight").uncheck();
  await expect(facts(page)).toContainText("136 × 94 mm");
  // Linked and unlinked again, the widths of the sides are still there.
  await link.click();
  await expect(field("edgeLeft")).toHaveValue("5");
  await link.click();
  await expect(field("edgeLeft")).toHaveValue("10");
  expect(errors).toEqual([]);
});

test("in a drawer, the plan of a baseplate says what comes of its edges", async ({ page }) => {
  const errors = await open(
    page,
    "#kind=baseplate&fitDrawer=true&drawerWidth=460&drawerDepth=400&edgeEach=true&edgeLeft=5&split=false",
  );
  const got = async (...all: string[]) => {
    for (const [i, side] of ["Left", "Right", "Front", "Back"].entries())
      await expect(page.locator(`#field-edge${side}-got`)).toHaveText(all[i] ?? "");
  };
  const plan = page.locator(".plan-of-edges text");
  await expect(plan).toHaveText("10 × 9");
  await got("22.5", "17.5", "11", "11");
  await page.locator("#field-drawerGap").fill("0.5");
  await page.locator("#field-drawerGap").press("Enter");
  await got("22", "17", "10.5", "10.5");
  await expect(facts(page)).toContainText("459 × 399 mm");
  await page.locator("#field-edgeFront").fill("12");
  await page.locator("#field-edgeFront").press("Enter");
  await expect(plan).toHaveText("10 × 9");
  await page.locator("#field-edgeBack").fill("12");
  await page.locator("#field-edgeBack").press("Enter");
  await expect(plan).toHaveText("10 × 8");
  expect(errors).toEqual([]);
});

test("a setting that others rule out stays in its place and says why", async ({ page }) => {
  const errors = await open(page, "#kind=bin&width=3");
  const columns = page.locator("#field-columns");
  const at = page.locator("#field-columnsAt");
  await at.scrollIntoViewIfNeeded();
  const before = await at.boundingBox();
  await at.fill("40; 80");
  await at.press("Enter");
  expect(await at.boundingBox()).toEqual(before);
  await expect(columns).toHaveValue("3");
  await expect(columns).toBeDisabled();
  await page.getByRole("button", { name: "Help: Columns" }).click();
  await expect(page.locator("#field-columns-help")).toHaveText("Set by the distances below.");
  await at.fill("");
  await at.press("Enter");
  await expect(columns).toBeEnabled();
  await expect(columns).toHaveValue("1");
  await expect(page.getByRole("button", { name: "Help: Columns" })).toBeHidden();
  expect(errors).toEqual([]);
});

test("a control stays in its place when the rows below it go", async ({ page }) => {
  await open(page, "#kind=baseplate&width=8&depth=8");
  const split = page.locator("#field-split");
  await split.scrollIntoViewIfNeeded();
  const before = await split.boundingBox();
  await split.uncheck();
  await ready(page);
  const after = await split.boundingBox();
  expect(Math.abs((after?.y ?? NaN) - (before?.y ?? NaN))).toBeLessThan(1.5);
});

test("a drawing shows what the setting in use measures", async ({ page }) => {
  const errors = await open(page, "#kind=baseplate&fitDrawer=true&coveRadius=6");
  const figure = page.locator("#inset");
  const radius = page.locator("#field-coveRadius");
  await expect(figure).toBeHidden();
  await radius.scrollIntoViewIfNeeded();
  const before = await radius.boundingBox();
  await radius.focus();
  await expect(figure).toContainText("6 mm");
  expect(await radius.boundingBox()).toEqual(before);
  await radius.fill("9");
  await radius.press("Enter");
  await expect(figure).toContainText("9 mm");
  await page.keyboard.press("Escape");
  await expect(figure).toBeHidden();
  // Its explanation shows it as well, and it stays until that is closed.
  const help = page.getByRole("button", { name: "Help: Rounded joint in the drawer" });
  await help.click();
  await page.locator("#name").focus();
  await page.mouse.move(700, 300);
  await expect(figure).toContainText("9 mm");
  await help.click();
  await page.mouse.move(700, 300);
  await expect(figure).toBeHidden();
  // Pointing is enough with a mouse; what has no figure shows none.
  await page.locator('[data-key="drawerGap"]').hover();
  await expect(figure).toContainText("0 mm");
  await page.locator('[data-key="fitDrawer"]').hover();
  await expect(figure).toBeHidden();
  expect(errors).toEqual([]);
});

// Lengths are longest in inches, and on a phone there is the least room for them.
for (const [where, width, unit] of [
  ["on a desk", 1280, "mm"],
  ["on a phone, in inches", 390, "in"],
] as const)
  test(`every setting with a drawing gets a whole one ${where}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    for (const hash of [
      "#kind=bin&width=3&columnsAt=30&rowsAt=20&label=left&labelStyle=plate&scoop=true&cutFront=true&gripBack=true&magnets=glue&screws=true&lid=click&wallPattern=honeycomb",
      "#kind=bin&interior=solid&heightMode=inside&height=30",
      "#kind=bin&interior=holes&holeShape=rectangle&holeSize=24&holeLength=3&holeChamfer=1",
      "#kind=bin&interior=holes&holeShape=hexagon&holeSpacing=20",
      "#kind=bin&interior=holes&heightMode=total&base=flat",
      "#kind=baseplate&fitDrawer=true&coveRadius=60&cornerShape=notch&stackPlates=true",
      "#kind=baseplate&edgeHeight=5&cornerShape=slanted",
      "#kind=cabinet&drawerGrid=false&customSize=true&columnsAt=20",
      "#kind=walls&width=2.5&wallStands=rim",
      "#kind=walls",
    ]) {
      await page.goto("about:blank");
      errors.push(...(await open(page, hash)));
      // Without the menu, which would cover a phone.
      await page.locator(`#unit input[value="${unit}"]`).evaluate((e) => {
        (e as HTMLInputElement).click();
      });
      await ready(page);
      const faults = await page.evaluate(() => {
        const out: string[] = [];
        for (const d of document.querySelectorAll("#controls details"))
          (d as HTMLDetailsElement).open = true;
        const figure = document.querySelector<HTMLElement>("#inset");
        let shown = 0;
        for (const row of document.querySelectorAll<HTMLElement>("#controls [data-key]")) {
          const field = row.querySelector<HTMLElement>("input, select");
          if (!row.checkVisibility() || !field) continue;
          field.focus();
          if (!figure || figure.hidden) continue;
          shown++;
          if (/NaN|undefined|Infinity/.test(figure.innerHTML)) out.push(row.dataset.key ?? "");
          const { left, right, top, bottom } = figure.getBoundingClientRect();
          for (const text of figure.querySelectorAll("text")) {
            const r = text.getBoundingClientRect();
            if (
              r.left < left - 1 ||
              r.right > right + 1 ||
              r.top < top - 1 ||
              r.bottom > bottom + 1
            )
              out.push(`${row.dataset.key}: ${text.textContent} is cut off`);
          }
        }
        if (shown < 2) out.push("hardly any figure");
        return out;
      });
      expect(faults, hash).toEqual([]);
    }
    expect(errors).toEqual([]);
  });

test("a number that is cut off says what is used", async ({ page }) => {
  await open(page, "#kind=bin&interior=holes&width=2&depth=2");
  const row = page.locator('[data-key="holeDepth"]');
  const used = row.locator(".used");
  const field = page.locator("#field-holeDepth");
  await field.fill("20");
  await field.press("Enter");
  await expect(used).toHaveText("");
  const place = await field.boundingBox();
  await field.fill("300");
  await field.press("Enter");
  await expect(used).toHaveText(/^\d+(\.\d+)? mm$/);
  expect(await field.boundingBox()).toEqual(place);
  // The drawing says the same.
  await field.focus();
  await expect(page.locator("#inset")).toContainText((await used.textContent()) ?? "?");
});

test("the pieces of a plate lie together on the grid, and apart on the print bed", async ({
  page,
}) => {
  await open(page, "#kind=baseplate&width=11&depth=9&bedWidth=330&bedDepth=320");
  const sizes = page.locator("#model .size");
  await expect(sizes.filter({ hasText: "462 mm" })).toHaveCount(1);
  await page.getByText("Print bed", { exact: true }).click();
  await expect(sizes.filter({ hasText: "462 mm" })).toHaveCount(0);
});

test("how pieces are joined can be set once there are pieces", async ({ page }) => {
  await open(page, "#kind=baseplate&width=3&depth=3");
  const joined = ["#field-joints", "#field-joining input >> nth=0", "#field-jointClearance"];
  for (const id of joined) await expect(page.locator(id)).toBeDisabled();
  await page.getByRole("button", { name: "Help: Joined by" }).click();
  await expect(page.locator("#field-joining-help")).toContainText("The plate is one piece");
  await expect(page.locator("#field-joining-help")).toBeVisible();
  await page.locator("#field-width").fill("12");
  await page.locator("#field-width").press("Enter");
  for (const id of joined) await expect(page.locator(id)).toBeEnabled();
});

test("a setting of a picture shows how it was, and how it is", async ({ page }) => {
  await open(page, "#kind=bin&width=2&depth=2");
  await page.locator("summary", { hasText: "Texts and pictures" }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Add a picture…" }).click(),
  ]);
  const ring =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="3" fill="none" stroke="#000"/></svg>';
  await chooser.setFiles({ name: "a.svg", mimeType: "image/svg+xml", buffer: Buffer.from(ring) });
  await expect(page.locator(".mark-list button")).toHaveCount(1);
  await ready(page);
  const inset = page.locator("#inset");
  const fill = page.locator("#mark-fillHoles");
  await unfold(page, "Conversion");
  await fill.focus();
  await expect(inset.locator("g")).toHaveCount(1);
  const [was] = await inset
    .locator("path")
    .evaluateAll((all) => all.map((p) => p.getAttribute("d")));
  await fill.check();
  await ready(page);
  await expect(inset.locator("g")).toHaveCount(2);
  const both = await inset
    .locator("g path")
    .evaluateAll((all) => all.map((p) => p.getAttribute("d")));
  expect(both[0]).toBe(was);
  expect(both[1]).not.toBe(was);
  await page.keyboard.press("Escape");
  await expect(inset).toBeHidden();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("a finger on a slider shows its drawing", async ({ page }) => {
    await open(page, "#kind=bin");
    await page.locator("details:has(#field-floor)").evaluate((e: HTMLDetailsElement) => {
      e.open = true;
    });
    const slider = page.locator('[data-key="floor"] input[type="range"]');
    await slider.scrollIntoViewIfNeeded();
    await expect(page.locator("#inset")).toBeHidden();
    await slider.tap();
    await expect(page.locator("#inset")).toBeVisible();
    await page.locator("#inset").tap();
    await expect(page.locator("#inset")).toBeHidden();
  });
});

test("of parts beside each other, the first one is measured", async ({ page }) => {
  await open(page, "#kind=baseplate&width=8&depth=8");
  const first = async () => parseFloat((await page.locator(".size").first().textContent()) ?? "");
  expect(await first()).toBe(336);
  await page.getByText("Print bed", { exact: true }).click();
  await expect.poll(first).toBeLessThan(200);
});

test("the printer is chosen in the menu, and everything keeps to its bed", async ({ page }) => {
  const errors = await open(page, "#kind=baseplate&width=8&depth=8");
  const menu = page.getByRole("button", { name: "Menu" });
  const printer = page.locator("#printer");
  const bed = async (width: string, depth: string) => {
    await expect(page.getByRole("textbox", { name: "Print bed width" })).toHaveValue(width);
    await expect(page.getByRole("textbox", { name: "Print bed depth" })).toHaveValue(depth);
  };
  await expect(facts(page)).toContainText("Parts: 17");
  await page.getByRole("radio", { name: "Tabs that click in" }).check();
  await expect(facts(page)).toContainText("Parts: 4");
  // The row beside the split says for what, and leads to the menu.
  const row = page.locator("#field-printer");
  await expect(row).toHaveText("250 × 250 mm");
  await row.click();
  await expect(printer).toBeFocused();
  await printer.selectOption("Bambu Lab H3C");
  await bed("330", "320");
  await expect(row).toHaveText("Bambu Lab H3C");
  // A size of one's own is no printer of the list.
  await page.getByRole("textbox", { name: "Print bed width" }).fill("340");
  await page.getByRole("textbox", { name: "Print bed width" }).press("Enter");
  await expect(printer).toHaveValue("");
  await expect(facts(page)).toContainText("Parts: 2");
  await printer.selectOption("Bambu Lab H3C");
  await page.keyboard.press("Escape");
  await expect(printer).toBeHidden();

  // The plan has it too, and after a reset, with a file and by undo it is still there.
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await expect(page.locator("#plan-printer")).toHaveText("Bambu Lab H3C");
  await expect(page.locator("#plan-coveLeft")).toBeHidden();
  await page.locator("#plan-cove").fill("8");
  await page.locator("#plan-cove").press("Enter");
  await expect(page.locator(".plan .socket")).toHaveCount(7 * 5);
  await page.locator("#plan-coveLeft").uncheck();
  await page.locator("#plan-coveRight").uncheck();
  await expect(page.locator(".plan .socket")).toHaveCount(8 * 5);
  await page.getByRole("button", { name: "Baseplate", exact: true }).click();
  await page.locator("#reset").click();
  await expect(row).toHaveText("Bambu Lab H3C");
  await page.evaluate(() => (location.hash = "#kind=baseplate&width=8&bedWidth=180&bedDepth=180"));
  await expect(page.locator("#field-width")).toHaveValue("8");
  await expect(row).toHaveText("Bambu Lab H3C");
  await menu.click();
  await printer.selectOption("Prusa MINI, MINI+");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row).toHaveText("Prusa MINI, MINI+");

  // Not only plates: a bin that has no room on it says so.
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  const notes = page.locator("#notes");
  await expect(notes).not.toContainText("larger than your print bed");
  await page.locator("#field-width").fill("5");
  await page.locator("#field-width").press("Enter");
  await expect(notes).toContainText("larger than your print bed");
  await menu.click();
  await printer.selectOption("Bambu Lab H3C");
  await expect(notes).not.toContainText("larger than your print bed");
  await page.reload();
  await menu.click();
  await expect(printer).toHaveValue("Bambu Lab H3C");
  expect(errors).toEqual([]);
});

test("a new part starts with the grid unit entered last, until a reset", async ({ page }) => {
  const errors = await open(page);
  const kind = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const pitch = page.locator("#field-pitch");
  const enter = async (value: string) => {
    await unfold(page, "Printing");
    await pitch.fill(value);
    await pitch.press("Enter");
  };
  // Looked at, but not changed: it still counts as new.
  await kind("Baseplate");
  await kind("Bin");
  await enter("36");
  await kind("Baseplate");
  await expect(pitch).toHaveValue("36");
  await page.locator("#field-width").fill("3");
  await page.locator("#field-width").press("Enter");
  // What exists keeps its own, and so does what is opened.
  await kind("Bin");
  await enter("50");
  await kind("Baseplate");
  await expect(pitch).toHaveValue("36");
  await page.evaluate(() => (location.hash = "#kind=walls&width=3"));
  await expect(page.locator("#field-width")).toHaveValue("3");
  await expect(pitch).toHaveValue("42");
  // The drawer plan stays on its grid.
  await kind("Drawer plan");
  await page.getByRole("button", { name: "Fill free cells with bins" }).click();
  await page.locator(".plan .item").first().press("Enter");
  await expect(pitch).toHaveValue("42");
  await page.reload();
  await kind("Drawer cabinet");
  await expect(pitch).toHaveValue("50");
  await page.locator("#reset").click();
  await expect(pitch).toHaveValue("42");
  await kind("Baseplate");
  await page.locator("#reset").click();
  await expect(pitch).toHaveValue("42");
  // Undo takes back what was remembered, too.
  await enter("30");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await kind("Drawer cabinet");
  await expect(pitch).toHaveValue("42");
  expect(errors).toEqual([]);
});

test("a design from elsewhere keeps its bed until one is chosen", async ({ page }) => {
  await open(page, "#kind=baseplate&width=8&bedWidth=180&bedDepth=180");
  await expect(page.locator("#field-printer")).toHaveText("180 × 180 mm");
});

test("a text's part is printed from one of the filaments, also one that changes its colour", async ({
  page,
}) => {
  const errors = await open(page, "#kind=bin&filaments=%23102030+%23ffffff+%2300ff00");
  await unfold(page, "Texts and pictures");
  await page.getByRole("button", { name: "Add a text" }).click();
  await page.locator("#mark-text").fill("M3");
  await unfold(page, "Look");
  await page.getByRole("radio", { name: "Engraved" }).check({ force: true });
  await expect(page.locator(".word").filter({ hasText: "Flush" })).toBeVisible();
  const pick = (n: number) => page.getByRole("radio", { name: `Filament ${n}`, exact: true });
  await expect(pick(2)).toBeChecked();
  await pick(3).check({ force: true });
  await ready(page);
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeEnabled();
  await unfold(page, "Filaments in the printer");
  // It stays on its filament when one before it goes.
  await page.getByRole("button", { name: "Delete Filament 2" }).click();
  await expect(pick(2)).toBeChecked();
  await expect(pick(3)).toHaveCount(0);
  const view = page.locator("#view");
  await ready(page);
  const before = await seenIn(view);
  await page
    .getByRole("button", { name: /^More about/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Rainbow" }).first().click();
  await ready(page);
  await expect.poll(async () => (await seenIn(view)).equals(before)).toBe(false);
  // The next design begins with the same spool.
  await page.getByRole("button", { name: "Baseplate" }).click();
  await unfold(page, "Filaments in the printer");
  await expect(page.locator(".filament-head .cycle")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("reset does nothing where nothing was changed", async ({ page }) => {
  await open(page);
  const reset = page.getByRole("button", { name: "Reset to standard settings" });
  const undo = page.getByRole("button", { name: "Undo" });
  await reset.click();
  await expect(undo).toBeDisabled();
  await page.locator("#field-width").fill("5");
  await page.locator("#field-width").press("Enter");
  await reset.click();
  await expect(page.locator("#field-width")).toHaveValue("2");
  await undo.click();
  await expect(page.locator("#field-width")).toHaveValue("5");
});

test("each filament on a print bed of its own is chosen in the menu, and kept", async ({
  page,
}) => {
  const marks = encodeURIComponent('[{"text":"A;;","on":"front","style":"part","size":8}]');
  await open(page, `#kind=cabinet&marks=${marks}`);
  await ready(page);
  const facts = page.locator("#facts");
  const few = Number(/on (\d+) print beds/.exec((await facts.textContent()) ?? "")?.[1] ?? 1);
  await page.getByRole("button", { name: "Menu" }).click();
  const apart = page.getByRole("switch", { name: "A print bed for each filament" });
  await apart.check();
  await expect(facts).toContainText(`on ${few + 1} print beds`);
  await page.reload();
  await ready(page);
  await expect(facts).toContainText(`on ${few + 1} print beds`);
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(apart).toBeChecked();
});

test("a bin is seen on the grid and on the print bed", async ({ page }) => {
  await open(page);
  const scale = page.locator(".scale");
  await expect(scale).toHaveText("1 square = 42 mm");
  await page.getByText("Print bed", { exact: true }).click();
  await expect(scale).toHaveText("1 square = 10 mm");
});

test("undo after a link brings back the work before it", async ({ page }) => {
  await open(page);
  await page.locator("#field-width").fill("5");
  await page.locator("#field-width").press("Enter");
  await page.goto("about:blank");
  await open(page, "#kind=cabinet&drawers=2");
  await expect(page.locator("#field-drawers")).toHaveValue("2");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#field-width")).toHaveValue("5");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
});

test("the model is cut out of the plan's bins too", async ({ page }) => {
  await open(page);
  await page.getByLabel("File format").selectOption("stl");
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").first().click();
  await page.locator('#field-interior [value="solid"]').check();
  await ready(page);
  const size = async () => (await saved(page)).bytes.length;
  const before = await size();
  await chooseModel(page);
  expect(await size()).toBeGreaterThan(before);
});

test("the drawer in 3D forgets the model when a file is opened", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator(".plan .socket").first().click();
  await page.locator('#field-interior [value="solid"]').check();
  const got = await savedBy(page, () => page.locator("#store").click());
  const path = { name: got.name, mimeType: "application/json", buffer: got.bytes };
  await chooseModel(page);
  await expect(page.getByText("pyramid.stl")).toBeVisible();
  await page.locator(".plan .item").press("Escape");
  await page.getByRole("radio", { name: "In 3D" }).check();
  const picture = async () => {
    await ready(page);
    await page.waitForTimeout(100);
    return seenIn(page.locator("#view"));
  };
  const cut = await picture();
  expect((await picture()).equals(cut)).toBe(true);
  await chosenBy(page, () => page.locator("#open").click(), path);
  await expect.poll(async () => (await picture()).equals(cut)).toBe(false);
});

test("a drag in the plan that the browser takes away changes nothing", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const cancel = (at: string) =>
    page.locator(at).dispatchEvent("pointercancel", { pointerId: 1, bubbles: true });
  const drag = async (from: { x: number; y: number }) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 120, from.y, { steps: 4 });
  };
  const middle = async (at: string) => {
    const b = await page.locator(at).first().boundingBox();
    if (!b) throw new Error(`no ${at}`);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  // A bin pulled open, and a later click that is none of its business.
  await drag(await middle(".plan .socket"));
  await cancel(".plan");
  await page.mouse.up();
  await expect(page.locator(".plan .item")).toHaveCount(0);
  await page.locator(".plan .socket").first().click();
  await expect(page.locator(".plan .item")).toHaveCount(1);
  const name = await page.locator(".plan .item").getAttribute("aria-label");
  await drag(await middle(".plan .item"));
  await cancel(".plan .item");
  await page.mouse.up();
  await expect(page.locator(".plan .item")).toHaveAttribute("aria-label", name ?? "");
  await expect(page.locator(".plan .item")).not.toHaveClass(/wrong/);
});

test("work of version 1.1 is found, and large pictures and models are kept", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    localStorage.setItem(
      "KrimsKramsBoxMaker.work",
      JSON.stringify({ design: { kind: "bin", width: 5, depth: 3 } }),
    );
  });
  await page.reload();
  await expect(facts(page)).toContainText("209.5 × 125.5");
  // More than the 5 MB the browser has for texts.
  const picture = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'><rect width='9' height='9'/><!--${"x".repeat(6e6)}--></svg>`;
  await page.evaluate(
    ([picture]) => {
      const data = new DataTransfer();
      const design = { kind: "bin", width: 4, marks: [{ kind: "picture", picture }] };
      const file = JSON.stringify({ program: "KrimsKramsBoxMaker", format: 1, design });
      data.items.add(new File([file], "a.json"));
      document.body.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true }));
    },
    [picture],
  );
  await expect(facts(page)).toContainText("167.5");
  await page.reload();
  await expect(facts(page)).toContainText("167.5");
  await expect(page.locator("#toast")).toBeHidden();
  // A model to cut out is there again, until something else is opened.
  await page.goto("about:blank");
  await open(page, "#kind=bin&width=2&depth=2&heightUnits=5&interior=solid");
  await unfold(page, "Inside");
  await chooseModel(page);
  await expect(page.getByText("pyramid.stl")).toHaveCount(1);
  await page.reload();
  await expect(page.getByText("pyramid.stl")).toHaveCount(1);
  await page.evaluate(() => {
    location.hash = "#kind=bin&width=3";
  });
  await expect(page.getByText("pyramid.stl")).toHaveCount(0);
});

test("on a phone nothing over the 3D view lies on something else", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await inLanguage(page, "KrimsKramsBoxMaker", "de");
  await open(page, "#kind=cabinet");
  expect(await covered(page, "#tools button, #together label, .looks > button")).toEqual([]);
  expect(await tooWide(page)).toBe(0);
});

test("the colours follow the choice", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Menu" }).click();
  const theme = page.getByRole("button", { name: /^Colours: / });
  await expect(theme).toHaveAccessibleName("Colours: like the system");
  await theme.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await theme.click();
  await expect(theme).toHaveAccessibleName("Colours: dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  // Version 1.1 kept the choice elsewhere.
  await page.evaluate(() => {
    localStorage.removeItem("KrimsKramsBoxMaker.theme");
    localStorage.setItem("KrimsKramsBoxMaker.preferences", '{ "theme": "dark" }');
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("the version and the licences of what is inside are in the page", async ({ page }) => {
  await open(page);
  await fromMenu(page, "About");
  await expect(page.getByText("Made by Nusi㊷")).toBeVisible();
  const picture = page.getByRole("img", { name: /^Colourful bins/ });
  expect(await picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(400);
  await expect(page.getByText(/^Version \d+\.\d+\.\d+/)).toBeVisible();
  await page.getByText("Manifold, the geometry library").click();
  await expect(page.getByText("Apache License", { exact: false }).first()).toBeVisible();
});

test("the website opens from its copy, however bad the connection is", async ({ context }) => {
  const before = (page: Page) => asUsual(page, "KrimsKramsBoxMaker");
  expect(await copyFaults(context, { folder: "dist", before, ready })).toEqual([]);
});

test("the page also starts as npm run dev shows it", async ({ page }) => {
  const before = (page: Page) => asUsual(page, "KrimsKramsBoxMaker");
  expect(await devFaults(page, { before, ready })).toEqual([]);
});

test("the page also starts where the browser keeps nothing", async ({ page }) => {
  drawsAll(page);
  await keepsNothing(page);
  await page.goto(FILE);
  await ready(page);
  await expect(facts(page)).toContainText("83.5 × 83.5");
});

test("every text of the page can be translated", async ({ page }) => {
  test.slow();
  // This language marks what it knows with brackets.
  await inLanguage(page, "KrimsKramsBoxMaker", "test");
  const missed = new Set<string>();
  const look = async () => {
    await ready(page);
    const found = await untranslated(page, {
      // What files are called is the same everywhere, too.
      same: ["KrimsKramsBoxMaker", "a.svg", /^\d[\dx.]*mm(x[\d.]+)?$/],
      except: "#plan-list, .item, .size, #printer optgroup, .used",
    });
    for (const text of found) missed.add(text);
  };
  const marks = encodeURIComponent(
    JSON.stringify([
      { text: "7", style: "part" },
      { text: "8", on: "ledge" },
      { text: "9", cell: 9 },
    ]),
  );
  const elements = encodeURIComponent('[{"is":"ledge","length":20},{"is":"scoop"},{}]');
  for (const hash of [
    "#kind=bin&columns=2&rows=2&label=full&scoop=true&magnets=glue&screws=true&floor=0.4",
    `#kind=bin&customSize=true&columns=2&marks=${marks}&elements=${elements}`,
    "#kind=bin&wallPattern=slats&patternCell=50&floorPattern=circles&cutFront=true&wall=0.4",
    "#kind=bin&lip=none&lid=flat&heightUnits=1&insertSlots=2&filaments=%23ff0000",
    "#kind=bin&interior=holes&holeSize=200",
    "#kind=bin&interior=holes&width=20&depth=20&holeSize=1&holeSpacing=0.5",
    "#kind=bin&interior=solid",
    "#kind=bin&lid=click&lip=none&gripFront=true&heightUnits=2&drain=true",
    "#kind=bin&lid=magnetic&width=0.5&label=full&labelStyle=plate",
    "#kind=bin&lid=hinged&width=0.5",
    "#kind=baseplate&fitDrawer=true&drawerWidth=460&cornerShape=round&splitAt=x1&borderStrips=true",
    "#kind=baseplate&fitDrawer=true&borderStrips=true&coveRadius=9",
    "#kind=baseplate&stackPlates=true&width=8&joining=click",
    "#kind=walls&width=2.5&depth=3&wallStart=all&spareWalls=2",
    "#kind=walls&wallStart=none",
    "#kind=baseplate&edgeEach=true&edgeCorner=30&edgeHeight=4&coveRadius=3",
    "#kind=baseplate&fitDrawer=true&drawerWidth=50&plateStyle=solid&plateMagnets=true",
    "#kind=walls&width=4&depth=3&wallStands=feet&floorStyle=tiles&spareWalls=1",
    "#kind=walls&width=4&depth=3.5&wallStands=feet&wallsAt=lines&floorStyle=flat",
    "#kind=walls&width=4&depth=3&wallStands=rim&floorStyle=flat&spareWalls=1",
    "#kind=cabinet",
    `#kind=cabinet&drawerGrid=false&columns=2&cabinetPattern=hexagons&patternCell=50&marks=${encodeURIComponent('[{"text":"A;B","on":"front"},{"text":"C","on":"cabinet-top"}]')}`,
  ]) {
    await page.goto("about:blank");
    await open(page, hash);
    await look();
  }
  await page.goto("about:blank");
  await open(page, "#kind=bin&interior=solid&width=4");
  await choosePicture(page, "#pick-picture", TOOL.replace("140mm", "900mm"));
  await page.locator(".thumb button").last().click();
  await look();
  await page.getByRole("button", { name: /Drawer plan/ }).click();
  await page.locator("#plan-cove").fill("3");
  await page.locator("#plan-cove").press("Enter");
  await look();
  await page.locator("#plan-height").fill("20");
  await page.locator("#plan-height").press("Enter");
  await page.locator(".plan .socket").first().click();
  await look();
  // Loose bins above it, first one and then two.
  await page.keyboard.press("Escape");
  await page.locator("#layer + button").click();
  for (const cell of [1, 3]) {
    await page.locator(".plan .socket").nth(cell).click();
    await page.keyboard.press("Escape");
    await look();
  }
  await page.locator("#weighed").evaluate((e) => {
    (e.previousElementSibling as HTMLElement).click();
  });
  await expect(page.locator("#weighed")).toBeVisible();
  await look();
  await page.locator("#layer").evaluate((e) => {
    (e.previousElementSibling as HTMLElement).click();
  });
  await page.locator(".plan .item").first().click();
  await page.locator("#field-width").fill("20");
  await page.locator("#field-width").press("Enter");
  await look();
  expect([...missed]).toEqual([]);
});

test("another material than one begins with counts as a change", async ({ page }) => {
  await open(page);
  const title = page.locator("summary", { hasText: "Filaments in the printer" });
  /** The page may remember from the last visit whether it is open. Only closed it tells changes. */
  const setOpen = async (to: boolean) => {
    const group = title.locator("..");
    if (((await group.getAttribute("open")) === null) === to) await title.click();
    await expect(group).toHaveJSProperty("open", to);
  };
  await setOpen(false);
  await expect(title).not.toContainText("changed");
  await setOpen(true);
  await page.locator('#field-material [value="pla"]').check();
  await setOpen(false);
  await expect(title).toContainText("1 changed");
  // A link that names none changes none.
  await page.goto("about:blank");
  await open(page, "#kind=bin&width=3");
  await setOpen(false);
  await expect(title).not.toContainText("changed");
  await setOpen(true);
  await page.locator('#field-material [value="asa"]').check();
  await setOpen(false);
  await expect(title).toContainText("1 changed");
});

test("degrees and percent stand behind their number, which has a slider", async ({ page }) => {
  await open(page, "#kind=bin&cutFront=true");
  await unfold(page, "Walls and finger cutouts");
  const width = page.locator("#field-cutWidth");
  const row = page.locator(".row", { has: width });
  await expect(row.locator(".unit")).toHaveText("%");
  await row.locator("[type=range]").fill("80");
  await expect(width).toHaveValue("80");
  await width.fill("120");
  await width.press("Enter");
  await expect(row).toContainText("At most 100 %.");
  await expect(width).toHaveValue("100");
});

test("the switch of the view and its buttons have room beside each other", async ({ page }) => {
  test.slow();
  await asUsual(page, "KrimsKramsBoxMaker");
  const wrong: string[] = [];
  for (const [code] of LANGUAGES) {
    await page.goto("about:blank");
    await page.goto(`${FILE}#kind=bin&lid=click`);
    await page.evaluate((to) => {
      localStorage.setItem("KrimsKramsBoxMaker.language", to);
    }, code);
    await page.reload();
    await ready(page);
    for (const width of [360, 390, 600, 740, 800, 930, 1024, 1160, 1280]) {
      await page.setViewportSize({ width, height: 780 });
      const faults = await covered(page, "#together label, .looks > button");
      wrong.push(...faults.map((f) => `${code} ${width}: ${f}`));
    }
  }
  expect(wrong).toEqual([]);
});

test("what is done to the chosen bin in 3D lies on no button of the view", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, isMobile: true });
  await open(page);
  await page
    .getByRole("button", { name: "Plan", exact: true })
    .or(page.getByRole("button", { name: "Drawer plan" }))
    .first()
    .click();
  await page.locator(".plan .socket").first().click();
  await page.getByRole("radio", { name: "In 3D" }).check();
  for (const width of [360, 600, 740, 800, 930, 1024, 1160, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await expect(page.locator("#chosen")).toBeVisible();
    expect(
      await covered(page, "#solid label, #chosen button, .looks > button"),
      `${width}`,
    ).toEqual([]);
  }
  // Held sideways, with the settings folded away: the view has all the width.
  for (const width of [740, 780, 812, 844]) {
    await page.setViewportSize({ width, height: 375 });
    const fold = page.locator("#fold");
    if (!(await page.locator(".folded").count())) await fold.click();
    await expect(page.locator(".folded")).toHaveCount(1);
    expect(
      await covered(page, "#solid label, #chosen button, .looks > button"),
      `${width}`,
    ).toEqual([]);
  }
  await page.close();
});

test("the language can be changed, and Arabic reads from the right", async ({ page }) => {
  await open(page, "#kind=bin&width=3");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  const list = page.locator("#language");
  await page.getByRole("button", { name: /^(Menu|Menü)$/ }).click();
  await list.selectOption({ label: "Deutsch" });
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await ready(page);
  // The work is still there.
  await expect(facts(page)).toContainText("125.5");
  await expect(page.locator("#export")).toHaveText("Exportieren");
  // So is what a file is called, when it has no name yet.
  await expect(page.locator("#name")).toHaveAttribute("placeholder", "Box-3x2x6");
  await page.getByRole("button", { name: "Boxwände", exact: true }).click();
  await expect(page.locator(".pieces")).not.toContainText(/unit|wall/);
  await page.getByRole("button", { name: /^(Menu|Menü)$/ }).click();
  await list.selectOption({ label: "العربية" });
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});

for (const { locale, code } of [
  { locale: "zh-TW", code: "zh-Hant" },
  { locale: "zh-CN", code: "zh-Hans" },
  { locale: "pt-BR", code: "pt" },
  { locale: "fi-FI", code: "en" },
])
  test.describe(`a browser set to ${locale}`, () => {
    test.use({ locale });
    test(`gets the page in ${code}`, async ({ page }) => {
      await open(page);
      await expect(page.locator("html")).toHaveAttribute("lang", code);
    });
  });

test("a print is shown as it comes off the printer, or plainly", async ({ page }) => {
  // Without a graphics card the finer look takes its time.
  test.slow();
  const errors = await open(page, "#kind=cabinet");
  const view = page.locator("#view");
  const plain = await seenIn(view);
  const button = page.getByRole("button", { name: "Plain view" });
  await button.click();
  await page.mouse.move(2, 2);
  expect(alike(await seenIn(view), plain)).toBe(false);
  await page.reload();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  expect(errors).toEqual([]);
});

test("the view comes back after the graphics card was away", async ({ page }) => {
  await open(page);
  const view = page.locator("#view");
  const seen = () => seenIn(view);
  const first = await seen();
  await loseGraphics(view);
  expect(alike(await seen(), first)).toBe(true);
});

test("one button resets what is open: a part, the drawer plan or a bin of it", async ({ page }) => {
  const errors = await open(page, "#kind=bin&width=4&depth=1");
  const reset = page.getByRole("button", { name: "Reset to standard settings" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const width = page.locator("#field-width");
  await page.locator("#name").fill("Mine");
  await reset.click();
  await expect(width).toHaveValue("2");
  await expect(page.locator("#name")).toHaveValue("");
  await undo.click();
  await expect(width).toHaveValue("4");

  await page.getByRole("button", { name: "Drawer plan" }).click();
  const drawer = page.locator("#plan-width");
  const usual = await drawer.inputValue();
  const none = await page.locator(".plan .item").count();
  await drawer.fill("200");
  await drawer.press("Enter");
  await page.getByRole("button", { name: "Fill free cells with bins" }).click();
  const bins = await page.locator(".plan .item").count();
  expect(bins).toBeGreaterThan(none);
  // With a bin chosen it is still the whole plan.
  await page.locator(".plan .item").first().press("Space");
  await reset.click();
  await expect(drawer).toHaveValue(usual);
  await expect(page.locator(".plan .item")).toHaveCount(none);
  await undo.click();
  await expect(page.locator(".plan .item")).toHaveCount(bins);

  // A bin of the plan that is open by itself keeps its place there.
  await page.locator(".plan .item").first().press("Space");
  await page.locator("#field-width").fill("3");
  await page.locator("#field-width").press("Enter");
  await page.locator("#field-heightUnits").fill("9");
  await page.locator("#field-heightUnits").press("Enter");
  await page.getByRole("button", { name: "Show the chosen bin in 3D" }).click();
  await expect(page.locator("#editing")).toBeVisible();
  await reset.click();
  await expect(page.locator("#field-heightUnits")).toHaveValue("6");
  await expect(width).toHaveValue("3");
  await page.getByRole("button", { name: "Back to the plan" }).click();
  await expect(page.locator(".plan .item")).toHaveCount(bins);
  expect(errors).toEqual([]);
});

test("the bed of version 1.1 and the groups that are open are there on the next visit", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.length === 0)
      localStorage.setItem(
        "KrimsKramsBoxMaker.preferences",
        '{ "printer": "Bambu Lab A1 mini", "bed": { "bedWidth": 180, "bedDepth": 180 } }',
      );
  });
  await open(page, "#kind=baseplate&width=6&split=true");
  await expect(page.locator("#printer")).toHaveValue("Bambu Lab A1 mini");
  const group = page.locator("details.group", { hasText: "Printing and grid" }).first();
  await expect(group).not.toHaveAttribute("open");
  await group.locator("summary").click();
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(localStorage)))
    .toMatch(/open\.baseplate\.Printing and grid":"true"/);
  await page.reload();
  await ready(page);
  await expect(group).toHaveAttribute("open");
  await page.locator("#printer").selectOption("Bambu Lab H3C", { force: true });
  await page.reload();
  await ready(page);
  await expect(page.locator("#printer")).toHaveValue("Bambu Lab H3C");
});

test("below the view: the format is kept, and what is too large leads to the printer", async ({
  page,
}) => {
  await open(page, "#kind=bin&width=7&depth=2");
  await page.locator("#format").selectOption("stl");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.locator("#printer").selectOption("Bambu Lab A1 mini");
  await page.keyboard.press("Escape");
  await ready(page);
  const note = page.locator("#notes .failed");
  await expect(note).toContainText("larger than your print bed");
  await note.getByRole("button", { name: "Printer" }).click();
  await expect(page.locator("#printer")).toBeFocused();
  await page.locator("#printer").selectOption("Bambu Lab H3C");
  await ready(page);
  await expect(note).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(page.locator("#format")).toHaveValue("stl");
});

test("the header is one line on a desk and two on a phone, in German too", async ({ page }) => {
  await inLanguage(page, "KrimsKramsBoxMaker", "de");
  await open(page);
  const high = async () => (await page.locator("header").boundingBox())?.height ?? 0;
  await expect(page.locator("h1 img")).toBeVisible();
  // The name and the words of the tools stay on every desk, on small ones in two lines.
  for (const [width, most] of [
    [1280, 60],
    [1100, 60],
    [1024, 60],
    [1000, 100],
  ] as const) {
    await page.setViewportSize({ width, height: 740 });
    expect(await high()).toBeLessThan(most);
    expect((await page.locator("h1 span").boundingBox())?.width).toBeGreaterThan(100);
    await expect(page.locator("#open .icon")).toBeVisible();
    await expect(page.locator("#open span")).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(page.locator("h1 img")).toBeVisible();
  await expect(page.locator("#settings > #starts")).toBeVisible();
  expect(await high()).toBeLessThan(120);
});

test("the view is cut open to look inside, but not on the print bed", async ({ page }) => {
  await open(page, "#kind=cabinet");
  const cut = page.getByRole("button", { name: "Cut open" });
  const whole = await seenIn(page.locator("#view"));
  await cut.click();
  await expect(cut).toHaveAttribute("aria-pressed", "true");
  expect((await seenIn(page.locator("#view"))).equals(whole)).toBe(false);
  await page.getByText("Print bed", { exact: true }).click();
  await expect(cut).toBeDisabled();
  await expect(cut).toHaveAttribute("title", "On the print bed nothing is cut open.");
});

test("the outside of a cabinet is the same in the text and in the picture", async ({ page }) => {
  await open(page, "#kind=cabinet");
  const text = (await facts(page).textContent()) ?? "";
  const numbers = (text.match(/([\d.]+)\s×\s([\d.]+)\s×\s([\d.]+)/) ?? []).slice(1).map(Number);
  expect(numbers).toHaveLength(3);
  const seen = await page.locator(".size").allTextContents();
  const shown = seen.map(parseFloat);
  for (const n of numbers) expect(shown.some((s) => Math.abs(s - n) < 0.06)).toBe(true);
});

test("a bin can be added and removed with the keyboard alone", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^(Drawer plan|Plan)$/ }).click();
  const add = page.getByRole("button", { name: "Add a bin" });
  const bins = page.locator("#plan .item");
  await add.press("Enter");
  await add.press("Enter");
  await expect(bins).toHaveCount(2);
  await bins.first().press("Delete");
  await expect(bins).toHaveCount(1);
  await expect(bins.first()).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(bins).toHaveCount(0);
  await expect(page.locator("#plan svg")).toBeFocused();
});

test("a drawer without a height says that none is checked", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: /^(Drawer plan|Plan)$/ }).click();
  const height = page.getByRole("textbox", { name: "Drawer: inside height" });
  await expect(height).toHaveValue("");
  await height.fill("40");
  await height.press("Enter");
  await expect(height).toHaveValue("40");
  await height.fill("");
  await height.press("Enter");
  await expect(height).toHaveValue("");
  await expect(height).not.toHaveAttribute("aria-invalid", "true");
});

test("the names in the plan are large enough to read or left out", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  await page.getByRole("button", { name: /^(Drawer plan|Plan)$/ }).click();
  await page.getByRole("button", { name: "Fill free cells" }).click();
  const check = () =>
    page.locator("#plan .item").evaluateAll((items) =>
      items.every((item) => {
        const text = item.querySelector("text");
        const all = item.querySelector("rect")?.getBoundingClientRect();
        if (!text || !all || !text.textContent || getComputedStyle(text).display === "none")
          return true;
        const seen = text.getBoundingClientRect();
        return seen.height >= 9 && seen.width <= all.width + 1 && seen.height <= all.height + 1;
      }),
    );
  expect(await check()).toBe(true);
  await page.setViewportSize({ width: 1200, height: 800 });
  await expect.poll(check).toBe(true);
});

test("a text is pulled larger in its drawing", async ({ page }) => {
  await open(
    page,
    `#kind=bin&width=4&depth=4&marks=${encodeURIComponent('[{"text":"AB","size":10}]')}`,
  );
  await unfold(page, "Texts and pictures");
  await page.locator(".pulled-in").scrollIntoViewIfNeeded();
  const size = page.locator("#mark-size");
  await expect(size).toHaveValue("10");
  const handle = page.locator(".pulled-in .handle:not([hidden])").last();
  const at = await handle.boundingBox();
  if (!at) throw new Error("no handle");
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 10, { steps: 4 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(size).toHaveValue("10");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 10, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Number(await size.inputValue())).toBeGreaterThan(10);
});

test("a message goes with the next change", async ({ page }) => {
  await open(page);
  await bring(page, "drop", "x.txt", "text/plain", "x");
  await expect(page.locator("#toast")).toBeVisible();
  await page.locator("#field-width").press("ArrowUp");
  await expect(page.locator("#toast")).toBeHidden();
});

for (const [what, hash, several, filament] of [
  ["a filament of its own, from the first visit on", "", "several", "Filament 2"],
  [
    "the one that differs most",
    "&filaments=%23202020+%23303030+%23ffffff+%23404040",
    ...(["several", "Filament 3"] as const),
  ],
  ["that of the bin where there is only one", "&filaments=%23ff0000", "several", "As the bin"],
  ["that of the bin where nothing changes them", "", "one", "As the bin"],
] as const)
  test(`a new text stands out in ${what}`, async ({ page }) => {
    await page.addInitScript((answer) => {
      localStorage.setItem("KrimsKramsBoxMaker.changer", answer);
    }, several);
    await open(page, `#kind=bin${hash}`);
    await unfold(page, "Texts and pictures");
    await page.getByRole("button", { name: "Add a text" }).click();
    await page.locator("#mark-text").fill("A");
    await unfold(page, "Look");
    const look = page.locator("[data-key=mark-style]");
    const own = page.locator("[data-key=mark-filament]");
    await expect(look.getByRole("radio", { name: "Raised" })).toBeChecked();
    await expect(own.getByRole("radio", { name: filament, exact: true })).toBeChecked();
    // What is chosen afterwards stays.
    const cut = look.locator("input[value=engraved]");
    await cut.check({ force: true });
    await page.locator("#mark-text").fill("B");
    await expect(cut).toBeChecked();
    // In a filament of its own it fills the cut.
    await expect(cut).toHaveAccessibleName(filament === "As the bin" ? "Engraved" : "Flush");
  });

const colours = (page: Page) =>
  page
    .locator(".filament-head input[type=color]")
    .evaluateAll((all) => all.map((e) => (e as HTMLInputElement).value));
const LIGHT = ["#43484e", "#f4efe6"];
const DARK = LIGHT.toReversed();

test("nobody's filaments go with the page's colours, without a step to undo", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await expect.poll(() => colours(page)).toEqual(LIGHT);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => colours(page)).toEqual(DARK);
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  // At the next visit, too.
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await ready(page);
  await expect.poll(() => colours(page)).toEqual(LIGHT);
  // Once one of them was changed they stay.
  await page.getByLabel("Colour of Filament 2").fill("#ff0000");
  await page.emulateMedia({ colorScheme: "dark" });
  await ready(page);
  expect(await colours(page)).toEqual(["#43484e", "#ff0000"]);
  // Another kind of part begins with them.
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect.poll(() => colours(page)).toEqual(["#43484e", "#ff0000"]);
});

test("a design from elsewhere keeps its colours, and the lack of them", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, "#kind=bin&filaments=%23f4efe6+%2343484e");
  await page.reload();
  await ready(page);
  expect(await colours(page)).toEqual(DARK);
  await page.evaluate(() => (location.hash = "#kind=bin&width=3"));
  await expect(page.locator("#field-width")).toHaveValue("3");
  await expect(page.locator(".filament-head")).toHaveCount(0);
});

test("a reset brings the usual filaments, and undo those of before", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page);
  await page.getByLabel("Colour of Filament 1").fill("#ff0000");
  await page.locator('#field-material [value="pla"]').check();
  const reset = page.getByRole("button", { name: "Reset to standard settings" });
  await reset.click();
  await expect.poll(() => colours(page)).toEqual(DARK);
  await expect(page.locator('#field-material [value="petg"]')).toBeChecked();
  // For the next design as well, and undo for that, too.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => colours(page)).toEqual(["#ff0000", "#43484e"]);
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect.poll(() => colours(page)).toEqual(["#ff0000", "#43484e"]);
});

test("what was flush in a deleted filament is still seen", async ({ page }) => {
  const marks = encodeURIComponent('[{"text":"A","style":"inlay","filament":3}]');
  await open(page, `#kind=bin&filaments=%23101010+%23ffffff+%2300ff00&marks=${marks}`);
  await unfold(page, "Texts and pictures");
  await unfold(page, "Look");
  const look = page.locator("[data-key=mark-style]");
  await expect(look.getByRole("radio", { name: "Flush" })).toBeChecked();
  await page.getByRole("button", { name: "Delete Filament 3" }).click();
  await expect(look.getByRole("radio", { name: "Engraved" })).toBeChecked();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(look.getByRole("radio", { name: "Flush" })).toBeChecked();
});

test("undo and a reset leave alone what came from a file with the usual colours", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  // Those of a dark page, chosen by somebody.
  await open(page, "#kind=bin&width=3&filaments=%23f4efe6+%2343484e");
  await page.getByRole("button", { name: "Reset to standard settings" }).click();
  await expect.poll(() => colours(page)).toEqual(LIGHT);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#field-width")).toHaveValue("3");
  expect(await colours(page)).toEqual(DARK);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await ready(page);
  expect(await colours(page)).toEqual(DARK);
  // What was opened does not become the list for new designs; nobody has chosen one.
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect.poll(() => colours(page)).toEqual(LIGHT);
});

test("undo takes the filaments for new designs back, too, and a reload keeps them", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await page.getByLabel("Colour of Filament 2").fill("#ff0000");
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.getByRole("button", { name: "Add a bin" }).click();
  await ready(page);
  await page.reload();
  await ready(page);
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect.poll(() => colours(page)).toEqual(["#43484e", "#ff0000"]);
  // Only another material leaves that list as it is, whatever the part has that is open.
  await page.evaluate(() => (location.hash = "#kind=bin&width=3"));
  await expect(page.locator("#field-width")).toHaveValue("3");
  await page.locator('#field-material [value="pla"]').check();
  await page.getByRole("button", { name: "Baseplate" }).click();
  await expect.poll(() => colours(page)).toEqual(["#43484e", "#ff0000"]);
  // The same colours chosen by hand are somebody's choice.
  await unfold(page, "Filaments in the printer");
  await page.getByLabel("Colour of Filament 2").fill("#f4efe6");
  await page.emulateMedia({ colorScheme: "dark" });
  await ready(page);
  expect(await colours(page)).toEqual(LIGHT);
});

test("undo of the first choice brings the usual filaments for new designs, too", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await page.getByLabel("Colour of Filament 2").fill("#ff0000");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect.poll(() => colours(page)).toEqual(LIGHT);
});

test("a material that was chosen is still there after another kind had another", async ({
  page,
}) => {
  await open(page);
  const material = (name: string) => page.locator(`#field-material [value="${name}"]`);
  await material("pla").check();
  await page.getByRole("button", { name: "Cabinet" }).click();
  await expect(material("pla")).toBeChecked();
  await material("asa").check();
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(material("pla")).toBeChecked();
});

test("a reset of an empty plan takes back the filaments for its next bin", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const add = page.getByRole("button", { name: "Add a bin" });
  await add.click();
  await page.locator("#plan .item").press(" ");
  await unfold(page, "Filaments in the printer");
  await page.getByLabel("Colour of Filament 1").fill("#ff0000");
  await page.locator("#plan .item").press("Delete");
  await page.getByRole("button", { name: "Reset to standard settings" }).click();
  await add.click();
  await expect(page.locator("#plan .item")).toHaveAttribute("style", /#43484e/);
});

test("one filament for a plan leaves the ticks of bins that stay the same", async ({ page }) => {
  const errors = await open(page);
  const bin = (x: number, design: object) => ({ x, y: 0, printed: true, design });
  const label = { text: "A", on: "front", size: 20 };
  const plan = {
    ...{ width: 300, depth: 200 },
    items: [
      bin(0, { kind: "bin" }),
      bin(2, { kind: "bin", marks: [{ ...label, style: "raised", filament: 2 }] }),
      bin(4, { kind: "bin", heightUnits: 9, marks: [{ ...label, style: "part" }] }),
    ],
  };
  const file = { format: 1, program: "KrimsKramsBoxMaker", plan };
  await bring(page, "drop", "plan.json", "application/json", JSON.stringify(file));
  const printed = page.locator("[id^=print-]:checked");
  await expect(printed).toHaveCount(3);
  await page.getByRole("button", { name: "Weight, time and cost" }).click();
  await page.locator("#weighed").getByRole("button", { name: "One filament" }).click();
  await expect(printed).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("work of version 1.4 without filaments gets those it was shown in", async ({ page }) => {
  await open(page, "#kind=bin&width=3");
  await ready(page);
  await page.evaluate(async () => {
    localStorage.setItem(
      "KrimsKramsBoxMaker.preferences",
      JSON.stringify({ filaments: ["#ff0000", "#ffffff"] }),
    );
    const db = await new Promise<IDBDatabase>((done) => {
      const ask = indexedDB.open("KrimsKramsBoxMaker");
      ask.onsuccess = () => {
        done(ask.result);
      };
    });
    await new Promise<void>((done) => {
      const t = db.transaction("work", "readwrite");
      const all = t.objectStore("work");
      const ask = all.get("work-1");
      ask.onsuccess = () => {
        const {
          list: _,
          untouched: __,
          untouchedItems: ___,
          ...old
        } = ask.result as Record<string, unknown>;
        all.put(old, "work-1");
        all.delete("work-1: untouched");
      };
      t.oncomplete = () => {
        done();
      };
    });
  });
  await page.reload();
  await ready(page);
  await expect(page.locator("#field-width")).toHaveValue("3");
  expect(await colours(page)).toEqual(["#ff0000", "#ffffff"]);
});

test("the text of a plate has the plate's filament where there is no other", async ({ page }) => {
  await open(page, "#kind=bin&label=full&labelText=A&labelStyle=plate");
  await unfold(page, "Labels");
  const own = page.locator("[data-key=label-filament]");
  await expect(own.getByRole("radio", { name: "As the bin" })).toBeChecked();
  await expect(own.getByRole("radio").first()).toBeDisabled();
  await expect(own).toContainText("Add a second filament first.");
  await expect(facts(page)).toContainText("Parts: 2");
});

test("a new bin of a plan has the filaments of the one it is like", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const add = page.getByRole("button", { name: "Add a bin" });
  await add.click();
  await add.click();
  await page.locator("#plan .item").last().press(" ");
  await unfold(page, "Filaments in the printer");
  await page.getByLabel("Colour of Filament 1").fill("#ff0000");
  await page.keyboard.press("Escape");
  await add.click();
  const parts = () =>
    page
      .locator("#plan .item")
      .evaluateAll((all) => all.map((e) => getComputedStyle(e).getPropertyValue("--part").trim()));
  expect(await parts()).toEqual(["#43484e", "#ff0000", "#ff0000"]);
  // Only what nobody has touched goes with the page.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(parts).toEqual(["#f4efe6", "#ff0000", "#ff0000"]);
});

test("the last filament can be deleted, which brings the usual ones", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, "#kind=bin&filaments=%23ff0000");
  await page.getByRole("button", { name: "Delete Filament 1" }).click();
  await expect.poll(() => colours(page)).toEqual(LIGHT);
  await expect(page.locator("#toast")).toHaveText(/^The usual filaments are back\./);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => colours(page)).toEqual(["#ff0000"]);
});

test("a label begins as a text does, and its filament can be chosen", async ({ page }) => {
  await open(page);
  await unfold(page, "Labels");
  await page.getByRole("radio", { name: "Full width" }).check({ force: true });
  await page.locator("#field-labelText").fill("M3");
  const own = page.locator("[data-key=label-filament]");
  await expect(own.getByRole("radio", { name: "Filament 2" })).toBeChecked();
  await expect(facts(page)).toContainText("Parts: 2");
  await own.getByRole("radio", { name: "As the bin" }).check({ force: true });
  await expect(facts(page)).not.toContainText("Parts:");
  await page.getByRole("radio", { name: "On a plate to swap" }).check({ force: true });
  // The text of a plate has a filament as well.
  await expect(own.getByRole("radio", { name: "As the bin" })).toBeChecked();
  await expect(facts(page)).toContainText("Parts: 2");
  await own.getByRole("radio", { name: "Filament 2" }).check({ force: true });
  await expect(facts(page)).toContainText("Parts: 3");
});

test("each bin of a plan is drawn in its own filament", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const add = page.getByRole("button", { name: "Add a bin" });
  await add.click();
  await add.click();
  const part = (of: string) =>
    page
      .locator(of)
      .evaluateAll((all) => all.map((e) => getComputedStyle(e).getPropertyValue("--part").trim()));
  expect(await part("#plan .item")).toEqual(["#43484e", "#43484e"]);
  await page.locator("#plan .item").last().press(" ");
  await unfold(page, "Filaments in the printer");
  await page.getByLabel("Colour of Filament 1").fill("#ff0000");
  await expect.poll(() => part("#plan .item")).toEqual(["#43484e", "#ff0000"]);
  expect(await part("body")).toEqual(["#ff0000"]);
});

test("after a 3MF of several filaments was saved it is said how to open it", async ({ page }) => {
  const marks = encodeURIComponent('[{"text":"A","style":"part"}]');
  await open(page, `#kind=bin&width=1&depth=1&marks=${marks}`);
  const hint = page.locator("#toast", { hasText: "Filaments missing in the slicer?" });
  const save = async (format: string) => {
    await page.locator("#format").selectOption(format);
    const button = page.locator("#export");
    await Promise.all([page.waitForEvent("download"), button.click()]);
    await expect(button).toBeEnabled();
  };
  await save("stl");
  await expect(hint).toBeHidden();
  await save("3mf");
  await expect(hint).toBeVisible();
  await page.goto("about:blank");
  await open(page, "#kind=bin&width=1&depth=1");
  await save("3mf");
  await expect(hint).toBeHidden();
});

test("one press puts all into one filament where the changes take long", async ({ page }) => {
  const marks = encodeURIComponent(
    '[{"text":"ABC","on":"front","style":"part","size":20},{"text":"D","style":"inlay"}]',
  );
  await open(page, `#kind=bin&heightUnits=9&marks=${marks}`);
  const line = facts(page).locator("span").last();
  await expect(line).toContainText("Filament changes with one nozzle");
  await line.getByRole("button", { name: "One filament" }).click();
  await expect(facts(page)).not.toContainText("Filament changes");
  await expect(facts(page)).not.toContainText("Parts:");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(facts(page)).toContainText("Filament changes");
});

test("a bin can be removed while another layer has some", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const add = page.getByRole("button", { name: "Add a bin" });
  await add.click();
  await page.getByRole("button", { name: "One layer up" }).click();
  await add.click();
  await page.getByRole("button", { name: "One layer down" }).click();
  await add.click();
  const bins = page.locator("#plan .item");
  await expect(bins).toHaveCount(2);
  await bins.first().press("Delete");
  await expect(page.locator("#toast")).toHaveText("Undo brings it back.");
  await expect(bins).toHaveCount(1);
  await expect(bins).toBeFocused();
  expect(errors).toEqual([]);
});

test("after undo no other bin is the chosen one", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Add a bin" }).click();
  const bins = page.locator("#plan .item");
  await bins.first().press("Delete");
  await bins.last().press(" ");
  await expect(page.locator("#plan .chosen")).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(bins).toHaveCount(3);
  await expect(page.locator("#plan .chosen")).toHaveCount(0);
});

test("undo brings back the model that a link took away", async ({ page }) => {
  await open(page, "#kind=bin");
  const stl =
    "solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 9 0 0\nvertex 0 9 0\nendloop\nendfacet\nendsolid a";
  await bring(page, "drop", "wedge.stl", "", stl);
  await expect(page.getByText("wedge.stl")).toBeVisible();
  await page.evaluate(() => {
    location.hash = "#kind=bin&interior=solid&width=3";
  });
  await expect(page.locator("#field-width")).toHaveValue("3");
  await expect(page.getByText("wedge.stl")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("wedge.stl")).toBeVisible();
});

test("a drawer goes to its limits and says so", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const width = page.locator("#plan-width");
  await width.fill("5");
  await width.press("Enter");
  await expect(width).toHaveValue("21");
  await expect(page.locator(".told")).toHaveText("At least 21 mm.");
});

test("a first visit is led to the printer, and only that one", async ({ page }) => {
  const visit = async () => {
    await page.goto(FILE);
    await ready(page);
  };
  expect(await firstVisitFaults(page, visit)).toEqual([]);
});

test("a key while a bin is pulled ends the pull", async ({ page }) => {
  const errors = await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  const add = page.getByRole("button", { name: "Add a bin" });
  await add.click();
  await add.click();
  const bins = page.locator("#plan .item");
  const at = await bins.last().boundingBox();
  if (!at) throw new Error("no bin");
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2, at.y - at.height, { steps: 4 });
  await page.keyboard.press("Control+z");
  await page.mouse.up();
  await expect(bins).toHaveCount(1);
  await page.keyboard.press("Control+y");
  await expect(bins).toHaveCount(2);
  expect(errors).toEqual([]);
});

test("in the open menu a key removes no bin", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.getByRole("button", { name: "Add a bin" }).click();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.keyboard.press("Delete");
  await expect(page.locator("#plan .item")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.locator("#plan .item").press("Delete");
  await expect(page.locator("#plan .item")).toHaveCount(0);
});

test("half cells that an older plan asks for can be switched off", async ({ page }) => {
  await open(page);
  const plan = {
    ...{ program: "KrimsKramsBoxMaker", format: 1, version: "1.2.0" },
    plan: { width: 189, depth: 189, cove: 0, half: true, items: [] },
  };
  await bring(page, "drop", "plan.json", "application/json", JSON.stringify(plan));
  const half = page.getByRole("switch", { name: "Use half units to fill up" });
  await expect(half).toBeChecked();
  await half.uncheck();
  await expect(half).toBeHidden();
});

test("undo keeps a model that was chosen after a link was opened", async ({ page }) => {
  await open(page, "#kind=bin&width=3");
  await chooseModelByDrop(page);
  const name = page.getByText("wedge.stl");
  await expect(name).toBeVisible();
  await page.locator("#field-width").fill("4");
  await page.locator("#field-width").press("Enter");
  await page.keyboard.press("Control+z");
  await expect(page.locator("#field-width")).toHaveValue("3");
  await expect(name).toBeVisible();
  await page.keyboard.press("Control+y");
  await expect(page.locator("#field-width")).toHaveValue("4");
  await expect(name).toBeVisible();
});

test("walls in the plan keep all outer walls when half a cell is typed", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Drawer plan" }).click();
  await page.locator("#making").getByText("Bin walls").click();
  await page.locator(".plan .socket").first().click();
  await page.locator("#field-width").fill("2.5");
  await page.locator("#field-width").press("Enter");
  await expect(page.getByRole("button", { name: /^Walls 2\.5×1×6/ })).toBeVisible();
  // The front and the back have five pieces each, the sides two.
  await expect(page.locator("#plan .stands")).toHaveCount(14);
});

test("undo of what came before a model was chosen keeps it until its own step", async ({
  page,
}) => {
  await open(page, "#kind=bin&width=3&interior=solid");
  const width = page.locator("#field-width");
  await width.fill("4");
  await width.press("Enter");
  await chooseModelByDrop(page);
  const name = page.getByText("wedge.stl");
  await expect(name).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(name).toBeHidden();
  await expect(width).toHaveValue("4");
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(name).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(name).toBeVisible();
});

test("undo while a text is pulled changes no other", async ({ page }) => {
  await open(page, "#kind=bin");
  await unfold(page, "Texts and pictures");
  for (const text of ["AB", "CD"]) {
    await page.getByRole("button", { name: "Add a text" }).click();
    await page.locator("#mark-text").fill(text);
    await page.locator("#mark-text").press("Enter");
  }
  await ready(page);
  const handle = page.locator(".pulled-in .handle:visible").last();
  await handle.scrollIntoViewIfNeeded();
  const at = await handle.boundingBox();
  if (!at) throw new Error("no handle");
  const size = await page.locator("#mark-size").inputValue();
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y + 60, { steps: 3 });
  await page.keyboard.press("Control+z");
  await page.mouse.up();
  await expect(page.locator("#mark-size")).toHaveValue(size);
  await expect(page.getByRole("button", { name: "Redo" })).toBeEnabled();
});
