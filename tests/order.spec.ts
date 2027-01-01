// A control changes only what lies below it, in every kind of part with its groups open.
import { expect, test, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { orderFaults } from "../kit/testing/order.ts";
import { asUsual } from "../kit/testing/page.ts";

const PAGE = pathToFileURL("dist/index.html").href;
const WAYS: Record<string, string> = {
  "a bin": "kind=bin&wallPattern=hexagons&floorPattern=circles&magnets=glue",
  "a bin with labels": "kind=bin&label=full&labelText=A&columns=2&scoop=true",
  "a bin of its own size": "kind=bin&customSize=true&lid=hinged&lip=none",
  "a holder": "kind=bin&interior=holes",
  "walls with joints": "kind=walls&width=3&depth=3",
  "walls on the rims": "kind=walls&width=3&depth=3&wallStands=rim&floorStyle=flat",
  "a baseplate in a drawer": "kind=baseplate&fitDrawer=true&drawerWidth=460&coveRadius=3",
  "a baseplate with magnets": "kind=baseplate&width=8&depth=8&plateStyle=solid&plateMagnets=true",
  "a cabinet": "kind=cabinet&drawerGrid=false&columns=2",
};

const unfolded = (page: Page) =>
  page.locator("#settings details").evaluateAll((all) => {
    for (const e of all) (e as HTMLDetailsElement).open = true;
  });

for (const [name, hash] of Object.entries(WAYS))
  test(`nothing above a control changes: ${name}`, async ({ page }) => {
    test.setTimeout(150_000);
    await asUsual(page, "KrimsKramsBoxMaker");
    await page.goto(`${PAGE}#${hash}`);
    await page.locator('body[data-ready="true"]').waitFor();
    await unfolded(page);
    expect(await orderFaults(page, { panel: "#settings" })).toEqual([]);
  });
