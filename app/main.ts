// The page: ties the settings, the 3D view, the drawer plan and the files together.
import manifoldLicense from "../node_modules/manifold-3d/LICENSE?raw";
import caveat from "../node_modules/@fontsource/caveat/LICENSE?raw";
import inter from "../node_modules/@fontsource/inter/LICENSE?raw";
import nunito from "../node_modules/@fontsource/nunito/LICENSE?raw";
import oswald from "../node_modules/@fontsource/oswald/LICENSE?raw";
import robotoSlab from "../node_modules/@fontsource/roboto-slab/LICENSE?raw";
import saira from "../node_modules/@fontsource/saira-stencil-one/LICENSE?raw";
import ownLicense from "../LICENSE?raw";
import aboutPicture from "../docs/media/about.png?inline";
import { outsideSize } from "../engine/build.ts";
import { openHash, toDesign, toHash, type Design } from "../engine/design.ts";
import { reachOf } from "../engine/base.ts";
import { applies, fieldOf, KINDS, type Kind } from "../engine/fields.ts";
import { FIT_KEYS, type FitKey } from "../engine/fittest.ts";
import { FORMATS, nameOf, type Format } from "../engine/files.ts";
import { estimate, type Estimate } from "../engine/estimate.ts";
import { PITCH } from "../engine/spec.ts";
import { readStl, type Triangles } from "../kit/print/stl.ts";
import { formatLength, parseLength, roughLength } from "../engine/units.ts";
import { Controls } from "./controls.ts";
import { typing } from "../kit/ui/dom.ts";
import { byId, h } from "./dom.ts";
import { Inputs } from "./inputs.ts";
import { does, icon, type IconName } from "./icons.ts";
import { changeLanguage, language, LANGUAGES, t, translatePage } from "./lang.ts";
import { save, saveTest, show, showDrawer, weigh } from "./maker.ts";
import { messageOf } from "./message.ts";
import {
  drawerParts,
  fillings,
  freePlace,
  grown,
  layerOf,
  misplaced,
  MOST_ITEMS,
  MOST_LAYERS,
  PLATE_KEYS,
  plateOf,
  printList,
  standings,
  toPlan,
  type Plan,
} from "./plan-model.ts";
import { bedOf, PRINTERS } from "../kit/print/printers.ts";
import { explained, rowsOf } from "./rows.ts";
import { PlanView } from "./plan.ts";
import { openFile, saveFile } from "../kit/ui/files.ts";
import { ITEMS, STARTS } from "./presets.ts";
import { fromFile, PROGRAM, toFile } from "./design-file.ts";
import { targetOf, type Target } from "./pick.ts";
import { State } from "./state.ts";
import { Viewer, type DIRECTIONS, type Hit } from "./viewer.ts";
import type { Preview } from "./worker.ts";

const SOURCE = "https://github.com/Nusi42/KrimsKramsBoxMaker";

const FONT_LICENSES = [
  ["Nunito (OFL 1.1)", nunito],
  ["Inter (OFL 1.1)", inter],
  ["Oswald (OFL 1.1)", oswald],
  ["Roboto Slab (Apache 2.0)", robotoSlab],
  ["Caveat (OFL 1.1)", caveat],
  ["Saira Stencil One (OFL 1.1)", saira],
] as const;

const button = (id: string) => byId(id, HTMLButtonElement);
const select = (id: string) => byId(id, HTMLSelectElement);
const box = (id: string) => byId(id, HTMLElement);

translatePage();

const state = new State(() => {
  render();
});
/** The model to cut out of a solid bin; it is not kept between visits. */
let cutter: { mesh: Triangles; name: string } | undefined;
/** Goes up with every change of the model, so that nothing built with another one is kept. */
let models = 0;
function setCutter(next: typeof cutter): void {
  cutter = next;
  models++;
}

let viewer: Viewer | undefined;
let viewerProblem = "";
try {
  viewer = new Viewer(byId("view", HTMLCanvasElement));
} catch (e) {
  viewerProblem = messageOf(e);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(text: string): void {
  const line = box("toast");
  line.textContent = t(text);
  line.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    line.hidden = true;
  }, 5000);
}

/** Whether what is saved has a model cut out that no file or link holds. */
const cutsModel = () =>
  cutter !== undefined &&
  (state.work.planning ? state.work.plan.items.map((i) => i.design) : [state.work.design]).some(
    (d) => applies("cutterX", d),
  );

/** Says that something is being built once that takes a moment, and for how long already. */
let building = 0;
let since = 0;
let clock: ReturnType<typeof setInterval> | undefined;
async function working<T>(work: () => Promise<T>): Promise<T> {
  const line = box("working");
  if (building++ === 0) {
    since = performance.now();
    clock = setInterval(() => {
      const seconds = Math.floor((performance.now() - since) / 1000);
      if (seconds < 1) return;
      line.hidden = false;
      line.textContent = t(
        seconds < 3 ? "Building the parts…" : `Building the parts… ${seconds} s`,
      );
    }, 500);
  }
  try {
    return await work();
  } finally {
    if (--building === 0) {
      clearInterval(clock);
      line.hidden = true;
      line.textContent = "";
    }
  }
}

/** Runs what a button asks for and says what went wrong. */
function act(work: () => Promise<void>): void {
  work().catch((e: unknown) => {
    toast(messageOf(e));
  });
}

/** Says what a file or link had that is not in the design now. */
function tellLost(lost: readonly string[]): void {
  if (lost.length === 0) return;
  const names = lost.slice(0, 6).map((name) => t(name));
  toast(
    `Not known to this version, so left out or changed: ${names.join(", ")}${lost.length > 6 ? "…" : ""}`,
  );
}

/** The chosen bin of the plan, and the layer that is drawn. */
let chosen: number | undefined;
let layer = 0;
/** Changes the settings of what is shown: the design, or the chosen bin of the plan. */
const set = (values: Partial<Design>, name = "") => {
  const which = state.work.planning ? chosen : undefined;
  state.set(values, name && `${name} ${which ?? ""}`, which);
};

// ---- Rows that are no setting -------------------------------------------------

const items = h(
  "select",
  { id: "items" },
  h("option", { value: "" }, "Choose…"),
  ...ITEMS.map((i, n) => h("option", { value: n }, i.label)),
);
items.addEventListener("change", () => {
  const item = ITEMS[Number(items.value)];
  if (items.value !== "" && item) set(item.values);
  items.value = "";
});
const itemRow = h("div", { class: "row" }, h("label", { for: "items" }, "Holes to fit"), items);

async function openModel(file: File): Promise<void> {
  setCutter({ mesh: readStl(new Uint8Array(await file.arrayBuffer())), name: file.name });
  render();
}
const pickModel = h("button", { type: "button", id: "pick-model" }, "Choose an STL file…");
const modelName = h("p", { class: "help" });
pickModel.addEventListener("click", () => {
  act(async () => {
    const file = await openFile(".stl");
    if (file) await openModel(file);
  });
});
const pickPicture = h("button", { type: "button", id: "pick-picture" }, "From a picture…");
pickPicture.addEventListener("click", () => {
  act(() => controls.addPicture());
});
const pictureHelp = explained(
  "From a picture…",
  "Cuts a pocket in the shape of what is in an SVG drawing or a photo. A photo needs a plain, light ground and something of known length in it.",
  "pick-picture-help",
);
const modelRow = h(
  "div",
  { class: "row" },
  h("div", { class: "name" }, h("span", {}, "Pocket for a tool"), pictureHelp.button),
  pickPicture,
  pictureHelp.more,
  pickModel,
  modelName,
);

/** The list of printers, which sets the size of the print bed. */
function printerList(id: string, put: (bed: Pick<Design, "bedWidth" | "bedDepth">) => void) {
  const list = h(
    "select",
    { id },
    h("option", { value: "" }, "Not in the list"),
    ...Object.entries(PRINTERS).map(([maker, printers]) =>
      h(
        "optgroup",
        { label: maker },
        ...printers.map((p) => h("option", { value: `${maker} ${p.name}` }, p.name)),
      ),
    ),
  );
  list.addEventListener("change", () => {
    const bed = bedOf(list.value);
    state.prefer({ printer: list.value });
    if (bed) put(bed);
  });
  return {
    row: h("div", { class: "row" }, h("label", { for: id }, "Printer"), list),
    show: (bed: Pick<Design, "bedWidth" | "bedDepth">) => {
      list.value = state.printerFor(bed);
    },
  };
}
const printer = printerList("printer", set);

/** The row below a clearance: a small print that shows which value is the right one. */
function fitRow(key: FitKey): HTMLElement {
  const { button: help, more } = explained(
    "Fit test",
    "A small print with five values around this one, each written on its piece. Enter the one that fits best.",
    `fit-${key}-help`,
  );
  const button = h("button", { type: "button", id: `fit-${key}` }, "Save fit test");
  button.addEventListener("click", () => {
    act(async () => {
      const design = shown();
      if (!design) return;
      button.disabled = true;
      try {
        saveFile(await working(() => saveTest(design, key, format.value as Format)));
      } finally {
        button.disabled = false;
      }
    });
  });
  return h(
    "div",
    { class: "row" },
    h("div", { class: "name" }, h("span", {}, "Fit test"), help),
    button,
    more,
  );
}

const controls = new Controls(box("controls"), set, {
  "@items": itemRow,
  "@printer": printer.row,
  "@model": modelRow,
  ...(Object.fromEntries(FIT_KEYS.map((key) => [`@fit-${key}`, fitRow(key)])) as Record<
    `@fit-${FitKey}`,
    HTMLElement
  >),
});

// ---- The header ---------------------------------------------------------------

/** Opens a kind of part, or the plan; the plan's bin that was open stays as it is. */
const views: { value: Kind | "plan"; label: string }[] = [
  ...KINDS,
  { value: "plan", label: "Drawer plan" },
];
/** On a phone there is no room for all of these names. */
const SHORT: Partial<Record<Kind | "plan", string>> = {
  walls: "Walls",
  cabinet: "Cabinet",
  plan: "Plan",
};
const viewButtons = views.map(({ value, label }) => {
  const short = SHORT[value];
  const words =
    short === undefined
      ? [label]
      : [h("span", { class: "long" }, label), h("span", { class: "short" }, short)];
  const b = h("button", { type: "button", "aria-label": label }, ...words);
  b.addEventListener("click", () => {
    if (value === "plan") state.openPlan();
    else state.go(value);
  });
  return { value, b };
});
byId("kinds", HTMLElement).append(...viewButtons.map((v) => v.b));

for (const name of ["undo", "redo", "menu"] as const) button(name).append(icon(name));
button("undo").addEventListener("click", () => {
  state.undo();
});
button("redo").addEventListener("click", () => {
  state.redo();
});
const isTyping = typing();
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === "s" || key === "o") {
    // The browser would save or open a page.
    e.preventDefault();
    if (!about.open) button(key === "s" ? "store" : "open").click();
    return;
  }
  if (about.open) return;
  // A text box has its own undo while it is being typed in.
  if (isTyping(e.target)) return;
  if (key === "z" && !e.shiftKey) state.undo();
  else if (key === "y" || (key === "z" && e.shiftKey)) state.redo();
  else return;
  e.preventDefault();
});
const languages = select("language");
languages.append(
  ...LANGUAGES.map(([code, name]) => h("option", { value: code, lang: code }, name)),
);
languages.value = language;
languages.before(icon("language"));
languages.addEventListener("change", () => {
  changeLanguage(languages.value);
});
const units = [...box("unit").querySelectorAll("input")];
box("unit").addEventListener("change", () => {
  state.prefer({ unit: units.find((u) => u.checked)?.value === "in" ? "in" : "mm" });
});
const price = byId("price", HTMLInputElement);
price.addEventListener("change", () => {
  const n = Number(price.value.replace(",", "."));
  state.prefer({ price: Number.isFinite(n) && n > 0 && n < 1e6 ? n : 0 });
});
/** What one click after the other goes through. */
const THEMES = { auto: "like the system", light: "light", dark: "dark" } as const;
button("theme").addEventListener("click", () => {
  const next = { auto: "light", light: "dark", dark: "auto" } as const;
  state.prefer({ theme: next[state.preferences.theme] });
});
// The rarer buttons lie in a menu, on a phone the preferences too.
const phone = matchMedia("(max-width: 760px)");
const arrange = () => {
  if (phone.matches) box("prefs").prepend(box("unit"));
  else button("menu").before(box("unit"));
};
phone.addEventListener("change", arrange);
arrange();
const openMenu = (open: boolean) => {
  button("menu").setAttribute("aria-expanded", String(open));
  box("files").classList.toggle("open", open);
};
button("menu").addEventListener("click", () => {
  openMenu(!box("files").classList.contains("open"));
});
document.addEventListener("click", (e) => {
  // The way of the click, as it was: a button may have new contents by now.
  const way = e.composedPath();
  if (!way.includes(button("menu")) && !way.includes(box("prefs"))) openMenu(false);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !box("files").classList.contains("open")) return;
  openMenu(false);
  button("menu").focus();
});
const systemDark = matchMedia("(prefers-color-scheme: dark)");
systemDark.addEventListener("change", () => {
  render();
});

button("open").prepend(icon("open"));
button("store").prepend(icon("store"));
button("store").addEventListener("click", () => {
  const { work } = state;
  const bytes = new TextEncoder().encode(
    JSON.stringify(
      toFile(work.planning ? { plan: work.plan } : { design: work.design }, VERSION, state.name),
      null,
      2,
    ),
  );
  const name = fileName();
  saveFile({ name: `${name}.json`, bytes });
  if (cutsModel()) toast("The model that is cut out is not in the file. Keep its STL file, too.");
});
async function openDesign(file: File): Promise<void> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    raw = undefined;
  }
  const opened = fromFile(raw);
  if (!opened) throw new Error("This file holds no design of this program.");
  chosen = undefined;
  setCutter(undefined);
  if ("plan" in opened) state.openPlan(opened.plan, opened.name);
  else state.open(opened.design, opened.name);
  tellLost(opened.lost);
}
button("open").addEventListener("click", () => {
  act(async () => {
    const file = await openFile(".json");
    if (file) await openDesign(file);
  });
});

document.body.dataset.drop = t("Drop a design, an STL file or a picture");
/** A file that was dropped or pasted: a design, or something for the open part. */
async function take(file: File): Promise<void> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json")) return openDesign(file);
  const model = name.endsWith(".stl");
  if (!model && !file.type.startsWith("image/") && !name.endsWith(".svg"))
    throw new Error("Only designs, STL files and pictures can be opened here.");
  const design = shown();
  if (!design || !applies(model ? "interior" : "marks", design))
    throw new Error(`There is no place for ${file.name} here. Open a bin first.`);
  if (!model) return controls.addPicture(file);
  await openModel(file);
  // Only a solid block has something to cut it out of.
  if (!applies("cutterX", design)) set({ interior: "solid" });
}
/** Pictures of the page itself can be dragged, too; those are no files for it. */
let ownDrag = false;
const bringsFiles = (e: DragEvent) =>
  !ownDrag && !about.open && e.dataTransfer?.types.includes("Files") === true;
document.addEventListener("dragstart", () => (ownDrag = true));
document.addEventListener("dragend", () => (ownDrag = false));
document.addEventListener("dragover", (e) => {
  if (!bringsFiles(e)) return;
  e.preventDefault();
  document.body.classList.add("over");
});
document.addEventListener("dragleave", (e) => {
  if (!e.relatedTarget) document.body.classList.remove("over");
});
document.addEventListener("drop", (e) => {
  document.body.classList.remove("over");
  if (!bringsFiles(e)) return;
  e.preventDefault();
  const file = e.dataTransfer?.files[0];
  if (file) act(() => take(file));
});
document.addEventListener("paste", (e) => {
  const file = e.clipboardData?.files[0];
  if (!file || about.open) return;
  e.preventDefault();
  act(() => take(file));
});
// A page opened from disk has no address for others, only the folder it lies in.
button("share").hidden = !location.protocol.startsWith("http");
button("share").addEventListener("click", () => {
  act(async () => {
    const page = location.origin + location.pathname;
    try {
      await navigator.clipboard.writeText(`${page}#${toHash(state.work.design)}`);
      const pictures = state.work.design.marks.some((m) => m.kind === "picture");
      toast(
        cutsModel()
          ? "The link is copied. It does not hold the model that is cut out: send its STL file, too."
          : pictures
            ? "The link is copied. It holds everything but the pictures: use “Save” for those."
            : "The link is copied. It holds the whole design.",
      );
    } catch {
      history.replaceState(null, "", `#${toHash(state.work.design)}`);
      toast("The browser does not allow copying. The link is in the address bar.");
    }
  });
});
function takeHash(): void {
  const { hash } = location;
  if (hash === "") return;
  // Taken once; a later visit goes on with the work of this one.
  history.replaceState(null, "", location.pathname + location.search);
  try {
    const opened = openHash(hash);
    if (!opened) return;
    setCutter(undefined);
    state.open(opened.design);
    tellLost(opened.lost);
  } catch (e) {
    toast(messageOf(e));
  }
}
addEventListener("hashchange", takeHash);

const about = byId("about-box", HTMLDialogElement);
const picture = h("img", {
  src: aboutPicture,
  class: "about-picture",
  alt: "Colourful bins on a baseplate, made with this program",
});
const closeAbout = h("button", { type: "button", class: "main" }, "Close");
closeAbout.addEventListener("click", () => {
  about.close();
});
/** The guards let this spelling pass (kit/tools/lib/identity.mjs); a test compares the two. */
const CREATOR = "Nusi㊷";
const link = (href: string, text: string) =>
  h("a", { href, target: "_blank", rel: "noopener" }, text);
about.append(
  h("h2", { id: "about-title" }, "KrimsKramsBoxMaker"),
  picture,
  h("p", {}, `Version ${VERSION}`, h("br"), `Made by ${CREATOR}`),
  h(
    "p",
    {},
    "Designs Gridfinity bins, baseplates and drawer cabinets. Everything is computed on this device; nothing is sent anywhere.",
    " ",
    link(SOURCE, "Source code and help"),
    ".",
  ),
  h("p", {}, "Gridfinity was invented by Zack Freedman. This program is independent of him."),
  h("details", {}, h("summary", {}, "Licence (MIT)"), h("pre", {}, ownLicense)),
  h(
    "details",
    {},
    h("summary", {}, "Manifold, the geometry library (Apache 2.0)"),
    h("pre", {}, manifoldLicense),
  ),
  ...FONT_LICENSES.map(([name, text]) =>
    h("details", {}, h("summary", {}, `${name}, a font for labels`), h("pre", {}, text)),
  ),
  closeAbout,
);
button("about").addEventListener("click", () => {
  about.showModal();
});

// ---- The settings of a part -----------------------------------------------------

const starts = select("starts");
starts.append(
  h("option", { value: "" }, "Templates"),
  h("option", { value: "empty" }, "Reset to standard settings"),
  ...KINDS.map(({ value: kind, label }) =>
    h(
      "optgroup",
      { label: t(label), "data-kind": kind },
      ...STARTS.flatMap((s, i) =>
        (s.values.kind ?? "bin") === kind ? [h("option", { value: i }, s.label)] : [],
      ),
    ),
  ),
);
starts.addEventListener("change", () => {
  const now = shown();
  const start = starts.value === "empty" ? undefined : STARTS[Number(starts.value)];
  if (now && starts.value !== "") {
    // In the plan a bin keeps the place it takes.
    const { width, depth, customSize, outsideWidth, outsideDepth, alignment } = now;
    const place = { width, depth, customSize, outsideWidth, outsideDepth, alignment };
    set({
      ...state.fresh({ kind: start ? "bin" : now.kind, ...start?.values }),
      ...((state.work.planning || state.work.editing !== undefined) && place),
    });
    toast("Done. Undo brings your design back.");
  }
  starts.value = "";
});

// ---- The plan -------------------------------------------------------------------

const changePlan = (plan: Partial<Plan>, name = "") => {
  state.change({ plan: { ...state.work.plan, ...plan } }, name);
};
const shown = () => state.shown(chosen);
const openItem = (index: number) => {
  state.edit(index);
};
const removeItem = (index: number) => {
  chosen = undefined;
  changePlan({ items: state.work.plan.items.filter((_, i) => i !== index) });
};
const FULL = `A drawer holds at most ${MOST_ITEMS} bins.`;
/** Where a new bin goes: nothing to say on the drawer's floor. */
const onLayer = () => (layer > 0 ? { layer } : {});
/** A new bin of the plan: like the chosen one, or like the last. */
const newBin = (width: number, depth: number): Design => {
  const { items } = state.work.plan;
  const like = (chosen === undefined ? undefined : items[chosen]) ?? items.at(-1);
  return state.equipped(
    toDesign({ ...(like?.design ?? {}), kind: "bin", customSize: false, width, depth }),
  );
};
const planView = new PlanView(box("plan"), {
  room: (width, depth) => reachOf(newBin(width, depth)),
  refuse: () => {
    toast("There it would overlap another bin or stick out of the drawer.");
  },
  add: (x, y, width, depth) => {
    const { items: old } = state.work.plan;
    if (old.length >= MOST_ITEMS) {
      toast(FULL);
      return;
    }
    const design = newBin(width, depth);
    chosen = old.length;
    changePlan({ items: [...old, { x, y, design, ...onLayer() }] });
  },
  move: (index, x, y) => {
    chosen = index;
    changePlan({ items: state.work.plan.items.map((i, n) => (n === index ? { ...i, x, y } : i)) });
  },
  choose: (index) => {
    choose(index);
  },
  open: openItem,
  remove: removeItem,
});
button("back").addEventListener("click", () => {
  chosen = state.work.editing;
  state.openPlan();
});

const planLength = (id: string, text: string, key: "width" | "depth" | "cove" | "height") => {
  const input = h("input", { type: "text", id, inputmode: "decimal", autocomplete: "off" });
  const suffix = h("span", { class: "unit" });
  input.addEventListener("change", () => {
    const mm = parseLength(input.value, state.preferences.unit);
    if (mm === undefined) {
      input.setAttribute("aria-invalid", "true");
      return;
    }
    const { platePrinted, ...plan } = state.work.plan;
    changePlan(toPlan({ ...plan, platePrinted: platePrinted && key === "height", [key]: mm }));
  });
  return {
    row: h(
      "div",
      { class: "row" },
      h("label", { for: id }, text),
      h("span", { class: "number" }, input, suffix),
    ),
    fill: () => {
      input.removeAttribute("aria-invalid");
      input.value = formatLength(state.work.plan[key], state.preferences.unit);
      suffix.textContent = state.preferences.unit;
    },
  };
};
const planWidth = planLength("plan-width", "Drawer: inside width", "width");
const planDepth = planLength("plan-depth", "Drawer: inside depth", "depth");
const planHeight = planLength("plan-height", "Drawer: inside height", "height");
const planCove = planLength("plan-cove", "Drawer: radius of a rounded joint", "cove");
const planHalf = h("input", { type: "checkbox", id: "plan-half", role: "switch" });
planHalf.addEventListener("change", () => {
  changePlan({ half: planHalf.checked, platePrinted: false });
});
/** The settings of the drawer's baseplate, as a baseplate by itself has them. */
const plateInputs = new Inputs((key, value) => {
  const plan = toPlan({ ...state.work.plan, platePrinted: false, [key]: value });
  changePlan(plan, key);
  if (key === "bedWidth" || key === "bedDepth") state.rememberBed(plan);
});
const plateRows = rowsOf(PLATE_KEYS, fieldOf, "plan", (key, field, id) => {
  if (field.type !== "bool" && field.type !== "number" && field.type !== "choice")
    throw new Error(`${key} is no single control`);
  return plateInputs.make(key, field, id);
});
const PRINT_KEYS = new Set<string>([
  "bedWidth",
  "bedDepth",
  "joining",
  "stackPlates",
  "borderStrips",
]);
/** The rows about the drawer, and those about printing its plate. */
const drawerRows: HTMLElement[] = [];
const printRows: HTMLElement[] = [];
for (const { element } of plateRows)
  (PRINT_KEYS.has((element.dataset.key ?? "").replace("plan-", "")) ? printRows : drawerRows).push(
    element,
  );
const planPrinter = printerList("plan-printer", (bed) => {
  changePlan({ ...bed, platePrinted: false });
  state.rememberBed(bed);
});
const onChosen = (text: string, as: IconName, run: (index: number) => void) =>
  does(
    text,
    () => {
      if (chosen !== undefined) run(chosen);
    },
    as,
  );
const choose = (index: number | undefined) => {
  chosen = index;
  render();
};
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !state.work.planning || chosen === undefined) return;
  if (box("files").classList.contains("open") || about.open) return;
  choose(undefined);
});
const backToDrawer = h(
  "button",
  { type: "button", id: "to-drawer", "aria-label": "Back to the drawer" },
  icon("back"),
  "Drawer",
);
backToDrawer.addEventListener("click", () => {
  choose(undefined);
});
const binName = h("h2", {});
box("plan-bin").append(
  backToDrawer,
  binName,
  onChosen("Show the chosen bin in 3D", "cube", openItem),
  onChosen("Copy the chosen bin", "copy", (index) => {
    const { plan } = state.work;
    const item = plan.items[index];
    if (!item) return;
    const place = freePlace(plan, reachOf(item.design), layer);
    if (plan.items.length >= MOST_ITEMS) {
      toast(FULL);
      return;
    }
    if (!place) {
      toast("There is no free place of this size in the drawer.");
      return;
    }
    chosen = plan.items.length;
    changePlan({ items: [...plan.items, { ...place, design: item.design, ...onLayer() }] });
  }),
  onChosen("Remove the chosen bin", "remove", removeItem),
);
/** The layer that is drawn, with a step down and up. */
const layerName = h("output", { id: "layer" });
const toLayer = (to: number) => {
  layer = Math.min(MOST_LAYERS - 1, Math.max(0, to));
  choose(undefined);
};
const layerDown = h("button", { type: "button", "aria-label": "One layer down" }, "−");
const layerUp = h("button", { type: "button", "aria-label": "One layer up" }, "+");
layerDown.addEventListener("click", () => {
  toLayer(layer - 1);
});
layerUp.addEventListener("click", () => {
  toLayer(layer + 1);
});
const layerHelp = explained(
  "Layer",
  "Layer 1 stands on the baseplate, layer 2 on the bins of layer 1, and so on. A bin needs bins of one height with a stacking lip below all of it.",
  "layer-help",
);
const fill = does("Fill free cells with bins", () => {
  const { plan } = state.work;
  const like = plan.items.at(-1)?.design ?? newBin(1, 1);
  const size = like.customSize ? { width: 1, depth: 1 } : like;
  const added = fillings(plan, size, layer).map(({ x, y, width, depth }) => ({
    x,
    y,
    design: newBin(width, depth),
    ...onLayer(),
  }));
  if (added.length === 0) toast("No cell is free.");
  else changePlan({ items: [...plan.items, ...added] });
});
const grow = does("Extend edge bins to the drawer's sides", () => {
  const { plan } = state.work;
  let next = plan;
  plan.items.forEach((_, i) => {
    const larger = grown(next, i);
    if (larger) next = { ...next, items: next.items.with(i, larger) };
  });
  if (next === plan) toast("No bin at the edge has room to grow.");
  else changePlan({ items: next.items });
});
const planList = h("ul", { class: "list", id: "plan-list" });
const weighed = h("p", { class: "help", id: "weighed", role: "status" });
/** The list that was weighed: with another one the numbers are old. */
let weighedFor = "";
const jobsOf = (list: ReturnType<typeof printList>) =>
  list.map(({ design, name }) => ({ design, name, ...(cutter && { cutter: cutter.mesh }) }));
const weighing = does("Weight, time and cost", () => {
  act(async () => {
    const list = printList(state.work.plan);
    const asked = JSON.stringify(list.map((l) => [l.count, l.design]));
    weighing.disabled = true;
    try {
      const all = await working(() =>
        weigh(
          jobsOf(list),
          list.map((l) => l.count),
        ),
      );
      weighedFor = asked;
      weighed.textContent = taken(all);
      weighed.hidden = false;
    } finally {
      weighing.disabled = false;
    }
  });
});
box("plan-settings").append(
  h("h2", {}, "Drawer"),
  h(
    "div",
    { class: "rows" },
    planWidth.row,
    planDepth.row,
    planHeight.row,
    planCove.row,
    ...drawerRows,
    h("div", { class: "row" }, h("label", { for: "plan-half" }, "Half units"), planHalf),
    h(
      "p",
      { class: "help" },
      "Pull over free cells for a new bin. Click a bin for its settings, drag it to move it, press Delete to remove it.",
    ),
  ),
  h(
    "div",
    { class: "rows" },
    h(
      "div",
      { class: "row" },
      h("div", { class: "name" }, h("span", {}, "Layer"), layerHelp.button),
      h("span", { class: "number steps" }, layerDown, layerName, layerUp),
      layerHelp.more,
    ),
    h("div", { class: "mark-tools" }, fill, grow),
  ),
  h("h2", {}, "Parts to print"),
  h("div", { class: "rows" }, planPrinter.row, ...printRows),
  planList,
  h("p", { class: "help" }, "Tick what is printed. The export leaves it out."),
  weighing,
  weighed,
);

// ---- The preview ------------------------------------------------------------------

/** In the order of their keys, from 1 on. */
const looks: Record<keyof typeof DIRECTIONS, string> = {
  home: "Corner",
  front: "Front",
  top: "Top",
  below: "Below",
};
const lookNames = Object.keys(looks) as (keyof typeof DIRECTIONS)[];
lookNames.forEach((name, i) => {
  const b = h(
    "button",
    {
      type: "button",
      class: "square",
      "aria-label": looks[name],
      "aria-keyshortcuts": String(i + 1),
      title: `${t(`Look from: ${looks[name].toLowerCase()}`)} (${i + 1})`,
    },
    icon(name),
  );
  b.addEventListener("click", () => viewer?.look(name));
  box("looks").append(b);
});
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || box("model").hidden || about.open) return;
  if (e.target instanceof HTMLSelectElement) return;
  if (e.target instanceof HTMLInputElement && e.target.type === "text") return;
  const name = lookNames[Number(e.key) - 1];
  if (name) viewer?.look(name);
});

const together = [...box("together").querySelectorAll("input")];
box("together").addEventListener("change", () => {
  state.prefer({ assembled: together.some((i) => i.checked && i.value === "yes") });
});

/** The plan is shown in 3D, with everything in the drawer. */
let solid = false;
const solids = [...box("solid").querySelectorAll("input")];
box("solid").addEventListener("change", () => {
  solid = solids.some((i) => i.checked && i.value === "yes");
  render();
});
let drawer: Preview | undefined;
let drawerAsked = "";
let drawerMade = "";
let drawerBuilding = false;
async function refreshDrawer(): Promise<void> {
  drawerAsked = JSON.stringify([drawerParts(state.work.plan), models]);
  if (drawerBuilding) return;
  drawerBuilding = true;
  while (drawerMade !== drawerAsked) {
    const asked = drawerAsked;
    try {
      drawer = await working(() => showDrawer(drawerParts(state.work.plan), models, cutter?.mesh));
    } catch (e) {
      drawer = undefined;
      toast(messageOf(e));
    }
    drawerMade = asked;
  }
  drawerBuilding = false;
  facts();
}

/** What a bin of the plan is called: its size. */
const binTitle = (d: Design) => t(`Bin ${nameOf(d).replace(/^bin-/, "").replaceAll("x", "×")}`);

/** The parts of the view that belong to this bin of the plan. */
const partsOf = (bin: number) =>
  (drawer?.owners ?? []).flatMap((_, part) => (binAt({ part }) === bin ? [part] : []));
/** The bin of the plan that a place in the drawer belongs to; the plate comes before the bins. */
const binAt = ({ part }: Hit): number | undefined => {
  const owner = drawer?.owners?.[part] ?? 0;
  return owner > 0 ? owner - 1 : undefined;
};
/** The setting that a place on a single part leads to. */
const settingAt = ({ part, region }: Hit): Target | undefined => {
  const design = shown();
  const built = viewed?.parts[part];
  return design && built && targetOf(design.kind, built.name, region?.name);
};
if (viewer) {
  viewer.aimAt = (hit) => {
    const { part, region } = hit;
    if (state.work.planning) {
      const index = binAt(hit);
      const item = index === undefined ? undefined : state.work.plan.items[index];
      if (index === undefined || !item) return undefined;
      return { parts: partsOf(index), title: binTitle(item.design) };
    }
    const target = settingAt(hit);
    if (!target) return undefined;
    return { parts: [part], title: controls.nameOf(target), ...(region && { region }) };
  };
  viewer.choose = (hit, { touch }) => {
    if (state.work.planning) {
      choose(binAt(hit));
      return;
    }
    const target = settingAt(hit);
    if (target) controls.reveal(target, !touch);
  };
  viewer.measure = (mm) => roughly(mm);
}
/** A length to read beside a drawing. */
const roughly = (mm: number) => roughLength(mm, state.preferences.unit);

/** What the 3D view holds: one design, or the whole drawer. */
let viewed: Preview | undefined;
function view(): void {
  const { planning } = state.work;
  if (planning && !solid) return;
  const next = planning ? drawer : result && "parts" in result ? result : undefined;
  viewer?.mark(planning && chosen !== undefined ? partsOf(chosen) : []);
  if (!next || next === viewed) return;
  viewed = next;
  viewer?.show(next, planning ? PITCH : (shown()?.pitch ?? PITCH));
}

let refreshing = false;
/** What is shown or being built, to build only what changed. */
let wanted: { design: Design; assembled: boolean; cutter: Triangles | undefined } | undefined;
let stale = false;
let result: Preview | { failed: string } | undefined;

/** Builds the design; of the changes made meanwhile only the last one counts. */
async function refresh(design: Design): Promise<void> {
  const next = { design, assembled: state.preferences.assembled, cutter: cutter?.mesh };
  if (
    wanted &&
    wanted.cutter === next.cutter &&
    wanted.assembled === next.assembled &&
    JSON.stringify(wanted.design) === JSON.stringify(next.design)
  )
    return;
  wanted = next;
  stale = true;
  if (refreshing) return;
  refreshing = true;
  while (stale) {
    stale = false;
    const { design, assembled, cutter: mesh } = wanted;
    try {
      const shown = await working(() => show(design, assembled, mesh));
      result = shown;
      view();
      controls.placed(shown.marks);
    } catch (e) {
      result = { failed: messageOf(e) };
    }
  }
  refreshing = false;
  facts();
}

/** Filament, time and money, all of them roughly. */
function taken({ weight, time }: Estimate): string {
  const minutes = Math.max(5, Math.round(time / 5) * 5);
  const hours = Math.floor(minutes / 60);
  const grams = weight.toFixed(0);
  const cost = (weight / 1000) * state.preferences.price;
  return [
    hours > 0
      ? t(`About ${grams} g PLA, ${hours} h ${minutes % 60} min to print`)
      : t(`About ${grams} g PLA, ${minutes} min to print`),
    ...(cost > 0 ? [t(`filament for ${cost.toFixed(2)}`)] : []),
  ].join(", ");
}

function facts(): void {
  const { planning, plan } = state.work;
  const design = shown();
  const notes = box("notes");
  const line = box("facts");
  // Tests and screenshots wait for this.
  const whole = planning && solid;
  document.body.dataset.ready = String(
    !refreshing && (result !== undefined || !design) && !(whole && drawerMade !== drawerAsked),
  );
  view();
  const failed = result && "failed" in result && design ? result.failed : "";
  const made = result && "parts" in result && design ? result : undefined;
  const wrong = planning ? misplaced(plan).size : 0;
  const { loose, high } = planning ? standings(plan) : { loose: new Set<number>(), high: 0 };
  const said = [
    ...(loose.size > 0
      ? [
          loose.size === 1
            ? "1 bin does not stand firmly: below all of it there have to be bins of one height with a stacking lip."
            : `${loose.size} bins do not stand firmly: below all of each there have to be bins of one height with a stacking lip.`,
        ]
      : []),
    ...(planning && plan.height > 0 && high > plan.height
      ? [
          `Too high for the drawer: the bins reach up to ${formatLength(high, state.preferences.unit)} ${state.preferences.unit}.`,
        ]
      : []),
  ];
  notes.replaceChildren(
    ...[failed, planning && !solid ? "" : viewerProblem]
      .filter((s) => s !== "")
      .map((s) => h("li", { class: "failed" }, s)),
    ...(wrong > 0
      ? [
          h(
            "li",
            { class: "failed" },
            wrong === 1
              ? "1 bin sticks out of the drawer. Move it or make it smaller."
              : `${wrong} bins overlap or stick out. Move them or make them smaller.`,
          ),
        ]
      : []),
    ...said.map((s) => h("li", { class: "failed" }, s)),
    ...((whole ? drawer : made)?.notes ?? []).map((s) => h("li", {}, s)),
  );
  const { unit } = state.preferences;
  const size = design
    ? outsideSize(design)
        .filter((n) => n > 0)
        .map((n) => formatLength(n, unit))
        .join(" × ")
    : "";
  if (planning) {
    const n = plan.items.length;
    line.textContent = t(`${n} ${n === 1 ? "bin" : "bins"} and a baseplate for the drawer`);
    binName.title = design ? t(`Outside ${size} ${unit}`) : "";
    return;
  }
  const count = made ? `, ${t(`${made.count} ${made.count === 1 ? "part" : "parts"}`)}` : "";
  const weight = made ? taken(estimate(made.printed)) : "";
  line.replaceChildren(
    `${t(`Outside ${size} ${unit}`)}${count}`,
    h("span", { class: "weight" }, weight),
  );
}

// ---- Saving --------------------------------------------------------------------------

const ownTitle = document.title;
const workName = byId("name", HTMLInputElement);
workName.addEventListener("input", () => {
  state.rename(workName.value);
});
/** The name that is given when the user has none: it says the size. */
const ownName = () => (state.work.planning ? "drawer-plan" : nameOf(state.work.design));
const fileName = () => state.name.trim() || ownName();

const format = select("format");
format.append(...FORMATS.map((f) => h("option", { value: f.value, title: f.help }, f.label)));
const saveButton = button("save");
saveButton.addEventListener("click", () => {
  act(async () => {
    const { planning, plan, design } = state.work;
    const list = planning ? printList(plan) : [];
    // What is ticked off is not needed again, unless that is everything.
    const open = list.filter((p) => !p.printed);
    const wanted = planning ? (open.length > 0 ? open : list) : [{ design, name: fileName() }];
    // The model is cut out of the solid bins of a plan too, as their preview shows it.
    const jobs = wanted.map(({ design, name }) => ({
      design,
      name,
      ...(cutter && { cutter: cutter.mesh }),
    }));
    saveButton.disabled = true;
    try {
      const only = planning && jobs.length === 1 ? jobs[0]?.name : undefined;
      const file = await working(() => save(jobs, format.value as Format, only ?? fileName()));
      saveFile(file);
    } finally {
      saveButton.disabled = false;
    }
  });
});

/** Ticks off all bins of one design, or without one the baseplate. */
function tickOff(design: Design | undefined, printed: boolean): void {
  if (!design) {
    changePlan({ platePrinted: printed });
    return;
  }
  const same = JSON.stringify(design);
  changePlan({
    items: state.work.plan.items.map((item) => {
      if (JSON.stringify(item.design) !== same) return item;
      const { printed: _, ...rest } = item;
      return printed ? { ...rest, printed } : rest;
    }),
  });
}

// ---- Everything at once -------------------------------------------------------------

let toldUnstored = false;
function render(): void {
  const { work, preferences } = state;
  const dark = preferences.theme === "auto" ? systemDark.matches : preferences.theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const colours = t(`Colours: ${THEMES[preferences.theme]}`);
  button("theme").replaceChildren(icon(preferences.theme), colours);
  for (const u of units) u.checked = u.value === preferences.unit;
  price.value = preferences.price > 0 ? String(preferences.price) : "";
  if (workName.value !== state.name) workName.value = state.name;
  workName.placeholder = ownName();
  workName.hidden = work.editing !== undefined;
  document.title = state.name.trim() ? `${state.name.trim()} – ${PROGRAM}` : ownTitle;
  button("undo").disabled = !state.canUndo;
  button("redo").disabled = !state.canRedo;
  button("share").disabled = work.planning;
  const view = work.planning || work.editing !== undefined ? "plan" : work.design.kind;
  for (const { value, b } of viewButtons) b.setAttribute("aria-pressed", String(value === view));
  if (chosen !== undefined && chosen >= work.plan.items.length) chosen = undefined;
  // In 3D a bin of any layer can be chosen.
  const one = chosen === undefined ? undefined : work.plan.items[chosen];
  if (one) layer = layerOf(one);
  const design = shown();
  box("part-settings").hidden = !design;
  box("plan-settings").hidden = !work.planning || design !== undefined;
  box("plan-bin").hidden = !work.planning || design === undefined;
  box("solid").hidden = !work.planning;
  box("model").hidden = work.planning && !solid;
  box("plan").hidden = !work.planning || solid;
  box("together").hidden =
    work.planning || (design?.kind !== "walls" && design?.kind !== "cabinet");
  if (work.planning && solid) void refreshDrawer();
  box("editing").hidden = work.planning || work.editing === undefined;
  if (work.planning) {
    planWidth.fill();
    planDepth.fill();
    planHeight.fill();
    planCove.fill();
    layerName.textContent = String(layer + 1);
    layerDown.disabled = layer === 0;
    layerUp.disabled = layer === MOST_LAYERS - 1;
    planHalf.checked = work.plan.half;
    const plate = plateOf(work.plan);
    const values = { of: { ...plate }, unit: preferences.unit };
    plateInputs.shown = values;
    for (const row of plateRows) row.show(values, (key) => applies(key, plate));
    planPrinter.show(work.plan);
    const list = printList(work.plan);
    planList.replaceChildren(
      ...list.map((p, i) => {
        const tick = h("input", { type: "checkbox", id: `print-${i}` });
        tick.checked = p.printed;
        tick.addEventListener("change", () => {
          tickOff(i === 0 ? undefined : p.design, tick.checked);
        });
        return h("li", {}, h("label", {}, tick, ` ${p.count} × ${p.name.replace(/^\d+x-/, "")}`));
      }),
    );
    weighed.hidden = weighedFor !== JSON.stringify(list.map((l) => [l.count, l.design]));
    planView.show(work.plan, chosen, layer);
  }
  const bound = work.planning || work.editing !== undefined;
  starts.disabled = !design;
  starts.title = t(design ? "Start from a finished design" : "Choose a bin of the plan first");
  saveButton.textContent = t(work.planning ? "Export drawer" : "Export");
  for (const o of starts.querySelectorAll<HTMLElement>("optgroup"))
    o.hidden = bound && o.dataset.kind !== "bin";
  if (design) {
    controls.show({ design, unit: preferences.unit });
    printer.show(design);
    if (work.planning) binName.textContent = binTitle(design);
    for (const i of together) i.checked = (i.value === "yes") === preferences.assembled;
    modelName.textContent = cutter
      ? cutter.name
      : t("Its shape is cut out of the block. The file stays on this device.");
    void refresh(design);
  }
  box("scale").textContent = t(
    `1 square = ${roughly(work.planning ? PITCH : (design?.pitch ?? PITCH))}`,
  );
  viewer?.draw();
  facts();
  if (!state.stored && !toldUnstored) {
    toldUnstored = true;
    toast("The browser cannot keep your work for the next visit. Use “Save”.");
  }
}

takeHash();
render();

if (
  "serviceWorker" in navigator &&
  import.meta.env.PROD &&
  isSecureContext &&
  location.protocol.startsWith("http")
) {
  // Keeps the page for visits without a network; it works without it too.
  navigator.serviceWorker.register("./sw.js").catch(() => undefined);
}
