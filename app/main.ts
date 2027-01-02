// The page: ties the settings, the 3D view, the drawer plan and the files together.
import manifoldLicense from "../node_modules/manifold-3d/LICENSE?raw";
import ownLicense from "../LICENSE?raw";
import aboutPicture from "../docs/media/about.png?inline";
import { FLOW, outsideSize, TOO_LARGE } from "../engine/build.ts";
import { fitsBed } from "../kit/print/plates.ts";
import { defaults, openHash, toDesign, toHash, type Design } from "../engine/design.ts";
import { applies, fieldOf, KINDS, type FieldKey, type Kind, FIELDS } from "../engine/fields.ts";
import { FIT_KEYS, type FitKey } from "../engine/fittest.ts";
import type { MarkKey } from "../engine/marks.ts";
import { FORMATS, nameOf } from "../engine/files.ts";
import { estimate, materialOf } from "../kit/print/estimate.ts";
import { changesFact, sizeText, takenText } from "../kit/ui/filament.ts";
import { LAYER, PITCH } from "../engine/spec.ts";
import { readStl, type Triangles } from "../kit/print/stl.ts";
import { formatLength, parseLength, roughVolume } from "../kit/print/lengths.ts";
import { Controls } from "./controls.ts";
import * as page from "../kit/ui/page.ts";
import { byId, h } from "./dom.ts";
import { AUTOMATIC, Inputs } from "./inputs.ts";
import { does, icon, icons, type IconName } from "./icons.ts";
import { changeLanguage, language, t, translatePage } from "./lang.ts";
import { save, saveDrawerTest, saveTest, show, showDrawer, weigh } from "./maker.ts";
import { browserStore } from "../kit/work/database.ts";
import { messageOf } from "../kit/work/message.ts";
import { aboutBox, linkOut } from "../kit/ui/about.ts";
import { Rows } from "../kit/ui/rows.ts";
import { otherObject } from "../kit/ui/controls.ts";
import { printerRows } from "../kit/ui/printer.ts";
import { fitTestRow } from "../kit/ui/fittest.ts";
import { headTools, lookButtons } from "../kit/ui/tools.ts";
import { CREATOR } from "../kit/ui/creator.ts";
import {
  drawerParts,
  fillings,
  freePlace,
  hasFreeHalves,
  GRID_KEYS,
  halvedCells,
  grown,
  layerOf,
  misplaced,
  MOST_ITEMS,
  MOST_LAYERS,
  newWalls,
  PLATE_KEYS,
  plateOf,
  printList,
  settled,
  roomOf,
  standings,
  withinLimits,
  fileOf,
  MOST_HIGH,
  type Plan,
  type PlanItem,
  unfooted,
} from "./plan-model.ts";
import { FONT_LICENSES } from "../kit/print/font-licenses.ts";
import { brand } from "../kit/ui/brand.ts";
import { exportArea, tooLarge } from "../kit/ui/export.ts";
import { number } from "../kit/ui/controls.ts";
import { byTag } from "../kit/ui/dom.ts";
import type { OwnBed } from "../kit/work/bed.ts";
import { explained, rowsOf } from "./rows.ts";
import { PlanView } from "./plan.ts";
import {
  fileName as asFile,
  openFile,
  openJson,
  saveFile,
  saveJson,
  tellLost,
} from "../kit/ui/files.ts";
import { BELOW, foldable } from "../kit/ui/fold.ts";
import { isPicture } from "../kit/ui/pictures.ts";
import { ITEMS, STARTS } from "./presets.ts";
import { fromFile, PROGRAM, toFile } from "./design-file.ts";
import { inPart } from "./filaments.ts";
import { isOwn } from "./layout.ts";
import { figureOf } from "./figures.ts";
import { Inset } from "../kit/ui/inset.ts";
import { targetOf, type Target } from "./pick.ts";
import { State, THEME, NO_MODEL } from "./state.ts";
import { SolidsView, type Hit } from "../kit/view/solids.ts";
import { shownIn } from "./on-view.ts";
import appIcon from "./public/icon.svg?inline";
import type { Job, Preview } from "./worker.ts";

const SOURCE = "https://github.com/Nusi42/KrimsKramsBoxMaker";

const button = (id: string) => byId(id, HTMLButtonElement);
const select = (id: string) => byId(id, HTMLSelectElement);
const box = (id: string) => byId(id, HTMLElement);

translatePage();

const announce = page.announcer(box("toast"), 6000);
const toast = (text: string, lasting?: "lasting") => {
  announce(t(text), lasting);
};

const still = page.steady(box("settings"));
const store = browserStore(PROGRAM);
const lost = () => {
  toast("The browser cannot keep your work for the next visit. Use “Save”.", "lasting");
};
interface Cutter {
  mesh: Triangles;
  name: string;
}
const isCutter = (x: unknown): x is Cutter => {
  const { name, mesh } = (x ?? {}) as Partial<Cutter>;
  return (
    typeof name === "string" &&
    mesh?.positions instanceof Float32Array &&
    mesh.triangles instanceof Uint32Array
  );
};
/** The model to cut out of a solid bin. It is kept beside the work, being too large to go with every change. */
const keptCutter = await store.kept("model");
let cutter = isCutter(keptCutter) ? keptCutter : undefined;
/** The models of this visit; the number of its own stands in the work, so undo finds it again. */
const models = new Map<number | undefined, Cutter | undefined>([
  [undefined, cutter],
  [NO_MODEL, undefined],
]);
/** Goes up with every change of the model, so that nothing built with another one is kept. */
let modelsSoFar = 0;
let binsBefore = 0;
const state = await State.start({
  store,
  changed: (by) => {
    if (by !== "amend") announce.clear();
    if (by === "undo" || by === "redo") {
      // Another number of bins: which one was chosen cannot be told by its place.
      if (binsBefore !== state.work.plan.items.length) chosen = undefined;
    }
    const model = models.get(state.work.model);
    if (model !== cutter) {
      cutter = model;
      modelsSoFar++;
      store.keep("model", model).catch(lost);
    }
    binsBefore = state.work.plan.items.length;
    render();
  },
  lost,
});
binsBefore = state.work.plan.items.length;
/** The page is complete and can show what changes. */
let standing = false;
let viewer: SolidsView | undefined;
let viewerProblem = "";
try {
  viewer = new SolidsView(byId("view", HTMLCanvasElement));
} catch (e) {
  viewerProblem = messageOf(e);
}

/** Whether what is saved has a model cut out that no file or link holds. */
const cutsModel = () =>
  cutter !== undefined &&
  (state.work.planning ? state.work.plan.items.map((i) => i.design) : [state.work.design]).some(
    (d) => applies("cutterX", d),
  );

const busy = page.progress(box("working"));
/** Says that something is being built once that takes a moment. */
async function working<T>(work: () => Promise<T>): Promise<T> {
  const done = busy(t("Building the parts…"));
  try {
    return await work();
  } finally {
    done();
  }
}

/** Runs what a button asks for and says what went wrong. */
const act = page.runner(t, announce);

/** Says what a file or link had that is not in the design now. */
const sayLost = (names: readonly string[]) => {
  tellLost(
    names.map((name) => t(name)),
    t,
    announce,
  );
};

/** The chosen bin of the plan, and the layer that is drawn. */
let chosen: number | undefined;
let layer = 0;
/** Changes the settings of what is shown: the design, or the chosen bin of the plan. */
const set = (values: Partial<Design>, name = "", untouched?: true) => {
  const which = state.work.planning ? chosen : undefined;
  const by = name && `${name} ${which ?? ""}`;
  const key = GRID_KEYS.find((k) => k === name);
  const { plan, editing } = state.work;
  if (!key) state.set(values, by, which, undefined, untouched);
  // What follows from its place has no value of its own.
  else if ((values[key] as string | undefined) === AUTOMATIC.value)
    state.set({}, by, which, "automatic");
  else state.set(values, by, which, "by the user");
  // The changed one itself is another now, which goes without saying.
  tellUnticked(plan, state.work.plan, which ?? editing);
};
/** Says that something ticked off as printed is needed anew; true if there is such a thing. */
function tellUnticked(before: Plan, after: Plan, but?: number): boolean {
  const again =
    (before.platePrinted && !after.platePrinted) ||
    before.items.some((item, i) => i !== but && item.printed && !after.items[i]?.printed);
  if (again) toast("Some printed parts need another grid now. Print them again.");
  return again;
}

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
  const mesh = readStl(new Uint8Array(await file.arrayBuffer()));
  models.set(models.size, { mesh, name: file.name });
  state.cutOut(models.size - 1);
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

// The printer and its bed belong to the user like the unit does, so they lie in the menu.
const owned = printerRows({
  ...{ t, unit: state.unit, bed: state.own, ofDesign: () => state.bed },
  price: state.price,
});

/** Rows that say which printer something is split for, and lead to it in the menu. */
const toPrinter = (id: string) =>
  h("div", { class: "row" }, h("label", { for: id }, "Printer"), h("button", { id }));
const printer = toPrinter("field-printer");
const planPrinter = toPrinter("plan-printer");

/** The row below a clearance: a small print that shows which value is the right one. */
const fitRow = (key: FitKey): HTMLElement =>
  fitTestRow({
    t,
    id: `fit-${key}`,
    act,
    save: async () => {
      const design = shown();
      if (design) saveFile(await working(() => saveTest(design, key, area.format())));
    },
  });

const controls = new Controls(
  box("controls"),
  set,
  {
    "@items": itemRow,
    "@printer": printer,
    "@model": modelRow,
    ...(Object.fromEntries(FIT_KEYS.map((key) => [`@fit-${key}`, fitRow(key)])) as Record<
      `@fit-${FitKey}`,
      HTMLElement
    >),
  },
  {
    several: () => state.own.several,
    // Else the front wall would hide it.
    added: (on) => viewer?.look(on),
    say: announce,
    failed: toast,
  },
);
/** What the setting in use measures, over the view. */
const inset = new Inset({
  panel: box("controls"),
  view: box("stage"),
  content: (row, first) => {
    const design = shown();
    const key = row.dataset.key ?? "";
    if (!design) return undefined;
    return key.startsWith("mark-")
      ? controls.compared(key.slice(5) as MarkKey, first)
      : figureOf(key as FieldKey, design, state.unit.get());
  },
});
box("stage").append(inset.element);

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

const saveDesign = () => {
  const { work } = state;
  saveJson(
    `${fileName()}.json`,
    toFile(work.planning ? { plan: work.plan } : { design: work.design }, VERSION, state.name),
  );
  if (cutsModel()) toast("The model that is cut out is not in the file. Keep its STL file, too.");
};
/** What a file or a link brings stays as it is there. */
const ELSEWHERE = { untouched: false, opened: true, model: NO_MODEL } as const;
async function openDesign(file: File): Promise<void> {
  const opened = fromFile(await openJson(file));
  chosen = undefined;
  if ("plan" in opened) state.openPlan(opened.plan, opened.name, NO_MODEL);
  else state.open(opened.design, { ...ELSEWHERE, name: opened.name });
  sayLost(opened.lost);
}
const pickDesign = () => {
  act(async () => {
    const file = await openFile(".json");
    if (file) await openDesign(file);
  });
};

document.body.dataset.drop = t("Drop a design, an STL file or a picture");
/** A file that was dropped or pasted: a design, or something for the open part. */
async function take(file: File): Promise<void> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".json")) return openDesign(file);
  const model = name.endsWith(".stl");
  if (!model && !isPicture(file))
    throw new Error("Only designs, STL files and pictures can be opened here.");
  const design = shown();
  if (!design || !applies(model ? "interior" : "marks", design))
    throw new Error(`There is no place for ${file.name} here. Open a bin first.`);
  if (!model) {
    await controls.addPicture(file);
    folding.open();
    return;
  }
  await openModel(file);
  // Only a solid block has something to cut it out of.
  if (!applies("cutterX", design)) set({ interior: "solid" });
}
page.acceptFiles((file) => {
  act(() => take(file));
});
// A page opened from disk has no address for others, only the folder it lies in.
button("share").hidden = !location.protocol.startsWith("http");
button("share").addEventListener("click", () => {
  act(async () => {
    const address = location.origin + location.pathname;
    try {
      await navigator.clipboard.writeText(`${address}#${toHash(state.work.design)}`);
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
    state.open(opened.design, { ...ELSEWHERE, name: "" });
    sayLost(opened.lost);
  } catch (e) {
    toast(messageOf(e));
  }
}
addEventListener("hashchange", takeHash);

const about = byId("about", HTMLDialogElement);
aboutBox(about, {
  name: PROGRAM,
  picture: {
    src: aboutPicture,
    alt: t("Colourful bins on a baseplate, made with this program"),
  },
  lines: [t(`Version ${VERSION}`), t(`Made by ${CREATOR}`)],
  text: [
    [
      t(
        "Designs Gridfinity bins, baseplates and drawer cabinets. Everything is computed on this device; nothing is sent anywhere.",
      ),
      " ",
      linkOut(SOURCE, t("Source code and help")),
      ".",
    ],
    [t("Gridfinity was invented by Zack Freedman. This program is independent of him.")],
  ],
  licences: [
    { name: t("Licence (MIT)"), text: ownLicense },
    { name: t("Manifold, the geometry library (Apache 2.0)"), text: manifoldLicense },
    ...FONT_LICENSES.map(({ name, text }) => ({ name: t(`${name}, a font for labels`), text })),
  ],
  close: t("Close"),
});
const tools = headTools(
  box("tools"),
  { icons, t },
  {
    work: state,
    reset: {
      run: () => {
        chosen = undefined;
        layer = 0;
        return state.reset();
      },
    },
    open: { tip: t("Open design file…"), run: pickDesign },
    save: { tip: t("Keep the design as a file to open again"), run: saveDesign },
    language: { now: language, change: changeLanguage },
    theme: {
      storedAs: THEME,
      shown: () => {
        // It runs at once, too, when most of the page is not made yet.
        if (standing) state.followTheme();
        viewer?.draw();
      },
    },
    welcome: {
      storedAs: "KrimsKramsBoxMaker.welcome",
      needed: !state.own.answered,
    },
    settings: [owned.element],
    more: [button("share")],
    about,
    keys: [
      [
        ["Enter", t("Open the chosen bin of the plan")],
        ["Del", t("Remove the chosen bin of the plan")],
        ["←", t("Move the chosen bin by a cell")],
        ["Shift+←", t("Move the chosen bin by half a cell")],
      ],
    ],
    say: announce,
  },
);
const printerButtons = [printer, planPrinter].map((row) => {
  const b = tools.printerButton(() => {
    const { bedWidth, bedDepth, printer: name } = state.bed;
    return name || state.lengths.sizes([bedWidth, bedDepth]);
  });
  const place = row.querySelector("button");
  b.element.id = place?.id ?? "";
  place?.replaceWith(b.element);
  return b;
});
const named = brand(byTag("h1"), appIcon);

// ---- The settings of a part -----------------------------------------------------

const starts = select("starts");
starts.append(
  h("option", { value: "" }, "Templates"),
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
  const start = STARTS[Number(starts.value)];
  if (starts.value !== "" && start) {
    const own = !state.isUntouched(chosen);
    state.replace({ kind: "bin", ...start.values }, state.work.planning ? chosen : undefined);
    if (own) toast("Done. Undo brings your design back.");
  }
  starts.value = "";
});
// ---- The plan -------------------------------------------------------------------

/** Changes the plan; true if that took a tick from what is printed, which it then says. */
const changePlan = (plan: Partial<Plan>, name = ""): boolean => {
  const before = state.work.plan;
  const wanted = { ...before, ...plan };
  const after = settled(before, wanted);
  state.change({ plan: after }, name);
  return tellUnticked(wanted, after);
};
const shown = () => state.shown(chosen);
const openItem = (index: number) => {
  state.edit(index);
};
const removeItem = (index: number) => {
  const { activeElement } = document;
  if (bar.contains(activeElement) || box("plan").contains(activeElement)) {
    if (solid) box("view").focus();
    else planView.goOnFrom(index);
  }
  chosen = undefined;
  if (!changePlan({ items: state.work.plan.items.filter((_, i) => i !== index) }))
    toast("Undo brings it back.");
};
const FULL = `A drawer holds at most ${MOST_ITEMS} bins.`;
/** Where a new bin goes: nothing to say on the drawer's floor. */
const onLayer = () => (layer > 0 ? { layer } : {});
/** Puts more into the drawn layer, unless the drawer has as many as it can. */
const addItems = (more: readonly Omit<PlanItem, "layer">[]): boolean => {
  const { items } = state.work.plan;
  if (items.length + more.length > MOST_ITEMS) {
    toast(FULL);
    return false;
  }
  changePlan({ items: [...items, ...more.map((i) => ({ ...i, ...onLayer() }))] });
  return true;
};
/** Why nothing more goes in. */
const noRoom = () => {
  const { plan } = state.work;
  if (plan.items.length >= MOST_ITEMS) toast(FULL);
  else toast(hasFreeHalves(plan, layer) ? "Only half cells are free." : "No cell is free.");
};
/** What pulling over free cells makes. */
let making: "bin" | "walls" = "bin";
/** The chosen one if it is of this kind, or the last one. */
const alike = (kind: Kind) => {
  const { items } = state.work.plan;
  const one = chosen === undefined ? undefined : items[chosen];
  return one?.design.kind === kind ? one : items.findLast((i) => i.design.kind === kind);
};
/** What is new in the plan, without its place. */
type New = Pick<PlanItem, "design" | "untouched">;
const asIn = (like: PlanItem, design: Design): New => ({
  design,
  ...(like.untouched && { untouched: true as const }),
});
/** A new bin of the plan: like the chosen one, or like the last. */
const newBin = (width: number, depth: number): New => {
  const like = alike("bin");
  const design = toDesign({
    ...(like?.design ?? {}),
    kind: "bin",
    customSize: false,
    width,
    depth,
  });
  const made = { ...design, feet: "1" as const };
  return like ? asIn(like, made) : state.likeOthers(made);
};
/** Walls need the plate below them. */
const newItem = (width: number, depth: number, x: number, y: number): New => {
  if (making !== "walls" || layer > 0) return newBin(width, depth);
  const like = alike("walls");
  const made = newWalls(like?.design, width, depth, x, y);
  return like ? asIn(like, made) : state.likeOthers(made);
};
const copyItem = (index: number) => {
  const { plan } = state.work;
  const item = plan.items[index];
  if (!item) return;
  if (plan.items.length >= MOST_ITEMS) {
    toast(FULL);
    return;
  }
  const place = freePlace(plan, item, layer);
  if (!place) {
    toast("There is no free place of this size in the drawer.");
    return;
  }
  const { design, fixed } = item;
  chosen = plan.items.length;
  addItems([{ ...place, ...asIn(item, design), ...(fixed && { fixed }) }]);
};
const planView = new PlanView(box("plan"), {
  room: (width, depth, x, y) => roomOf(newItem(width, depth, x, y).design),
  refuse: () => {
    toast("There it would overlap another bin or stick out of the drawer.");
  },
  add: (x, y, width, depth) => {
    const made = newItem(width, depth, x, y);
    const before = chosen;
    chosen = state.work.plan.items.length;
    const added = addItems([{ x, y, ...made }]);
    if (!added) chosen = before;
    return added;
  },
  move: (index, x, y) => {
    chosen = index;
    changePlan({ items: state.work.plan.items.map((i, n) => (n === index ? { ...i, x, y } : i)) });
  },
  resize: (index, item) => {
    changePlan({ items: state.work.plan.items.with(index, item) });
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

const planLength = (
  id: string,
  text: string,
  key: "width" | "depth" | "cove" | "height",
  far: number,
  { min, max }: { min: number; max: number },
  /** It may be left empty, which is 0: this says what it is for. */
  help?: string,
) => {
  const { element, input, show } = number({
    t,
    id,
    label: t(text),
    min,
    max,
    far,
    step: 1,
    unit: () => state.unit.get(),
    get: () => state.work.plan[key],
    put: (mm) => {
      const { platePrinted, ...plan } = state.work.plan;
      const kept = platePrinted && key === "height";
      changePlan(withinLimits({ ...plan, platePrinted: kept, [key]: mm }), key);
    },
    text: (mm) => (mm === 0 && help !== undefined ? "" : formatLength(mm, state.unit.get())),
    read: (given) =>
      given.trim() === "" && help !== undefined ? 0 : parseLength(given, state.unit.get()),
  });
  if (help !== undefined) input.placeholder = "–";
  const more = help === undefined ? undefined : explained(text, help, `${id}-help`);
  const row = h(
    "div",
    { class: "row" },
    h("div", { class: "name" }, h("label", { for: id }, text), ...(more ? [more.button] : [])),
    element,
    ...(more ? [more.more] : []),
  );
  return { row, fill: show };
};
const planWidth = planLength(
  "plan-width",
  "Drawer: inside width",
  "width",
  800,
  FIELDS.drawerWidth,
);
const planDepth = planLength(
  "plan-depth",
  "Drawer: inside depth",
  "depth",
  800,
  FIELDS.drawerDepth,
);
const planHeight = planLength(
  "plan-height",
  "Drawer: inside height",
  "height",
  200,
  { min: 0, max: MOST_HIGH },
  "Warns when the bins reach higher. Without a number nothing is checked.",
);
const planCove = planLength(
  "plan-cove",
  "Drawer: radius of a rounded joint",
  "cove",
  30,
  FIELDS.coveRadius,
);
/** The settings of the drawer's baseplate, as a baseplate by itself has them. */
const plateInputs = new Inputs((key, value) => {
  const plan = withinLimits({ ...state.work.plan, platePrinted: false, [key]: value });
  changePlan(plan, key);
});
const plateRows = rowsOf(
  PLATE_KEYS.filter((k) => !isOwn(k)),
  fieldOf,
  "plan",
  (key, field, id) => {
    if (field.type !== "bool" && field.type !== "number" && field.type !== "choice")
      throw new Error(`${key} is no single control`);
    return plateInputs.make(key, field, id);
  },
);
/** Only plans of version 1.3 and older have it on; now the plate gets half cells by itself. */
const halfRows = new Rows({ t });
const halfRow = halfRows.onOff(
  t("Use half units to fill up"),
  () => state.work.plan.half,
  (half) => {
    changePlan({ half });
  },
);
const PRINT_KEYS = new Set<string>(["joining", "stackPlates", "borderStrips"]);
/** The rows about the drawer, and those about printing its plate. */
const drawerRows: HTMLElement[] = [];
const printRows: HTMLElement[] = [];
for (const { element } of plateRows)
  (PRINT_KEYS.has((element.dataset.key ?? "").replace("plan-", "")) ? printRows : drawerRows).push(
    element,
  );
const onChosen = (text: string, as: IconName, run: (index: number) => void) =>
  does(
    text,
    () => {
      if (chosen !== undefined) run(chosen);
    },
    as,
  );
// For the drawing and for 3D.
const bar = box("chosen");
bar.append(
  onChosen("Copy the chosen bin", "copy", copyItem),
  onChosen("Remove the chosen bin", "remove", removeItem),
);
const choose = (index: number | undefined) => {
  chosen = index;
  const kind = index === undefined ? undefined : state.work.plan.items[index]?.design.kind;
  if (kind === "bin" || kind === "walls") making = kind;
  render();
};
// Wherever the focus is, but for what is written into.
const written = (e: EventTarget | null) =>
  e instanceof HTMLTextAreaElement ||
  e instanceof HTMLSelectElement ||
  (e instanceof HTMLInputElement && !["radio", "checkbox"].includes(e.type));
document.addEventListener("keydown", (e) => {
  if ((e.key !== "Delete" && e.key !== "Backspace") || e.defaultPrevented) return;
  if (!state.work.planning || chosen === undefined || page.covered()) return;
  if (written(e.target) || e.ctrlKey || e.metaKey || e.altKey || tools.isMenuOpen()) return;
  // There it means a piece of the bin.
  if (e.target instanceof SVGElement && box("settings").contains(e.target)) return;
  e.preventDefault();
  removeItem(chosen);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !state.work.planning || chosen === undefined) return;
  // It closed something else.
  if (e.defaultPrevented || page.covered()) return;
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
  const like = alike("bin")?.design ?? newBin(1, 1).design;
  const size = like.customSize ? { width: 1, depth: 1 } : like;
  const added = fillings(plan, size, layer).map(({ x, y, width, depth }) => ({
    x,
    y,
    ...newBin(width, depth),
  }));
  if (added.length === 0) noRoom();
  else addItems(added);
});
const addOne = does("Add a bin", () => {
  const made = newBin(1, 1);
  const place = freePlace(state.work.plan, { x: 0, y: 0, ...made }, layer);
  if (place) addItems([{ ...place, ...made }]);
  else noRoom();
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
const makes = (["bin", "walls"] as const).map((value) =>
  h("input", { type: "radio", name: "making", value }),
);
const makesHelp = explained(
  "Pull open",
  "Bins, or an area of single walls on the baseplate. In its settings you click each wall in or out, so its compartments can have any shape. Walls need the baseplate below them, so they are for layer 1 only.",
  "making-help",
);
const makesRow = h(
  "div",
  { class: "row" },
  h("div", { class: "name" }, h("span", {}, "Pull open"), makesHelp.button),
  h(
    "div",
    { id: "making", class: "segments words", role: "radiogroup", "aria-label": "Pull open" },
    ...makes.map((input, i) => h("label", {}, input, i === 0 ? "Bin" : "Bin walls")),
  ),
  makesHelp.more,
);
makesRow.addEventListener("change", () => {
  making = makes[1]?.checked ? "walls" : "bin";
});
const planList = h("ul", { class: "list", id: "plan-list" });
const weighed = h("p", { class: "help", id: "weighed", role: "status" });
/** What was weighed, and all it depends on: with anything else the numbers are old. */
let weighedAll: { of: string; all: Awaited<ReturnType<typeof weigh>> } | undefined;
const weighedOf = (list: ReturnType<typeof printList>) =>
  JSON.stringify([list.map((l) => [l.count, l.design, l.halved]), state.bed, modelsSoFar]);
function showWeighed(list: ReturnType<typeof printList>): void {
  const known = weighedAll?.of === weighedOf(list) ? weighedAll.all : undefined;
  weighed.hidden = !known;
  if (!known) return;
  const { several } = state.own;
  const changes = changesFact(known.changes, { several, t, toOne });
  const taken = known.takes.map((one) => takenText(one, state.price.get(), t)).join("; ");
  weighed.replaceChildren(
    ...(typeof changes === "string"
      ? [[taken, changes].filter(Boolean).join(". ")]
      : [`${taken}. ${changes.text} `, changes.lead]),
  );
}
/** What is built for it; the model is cut out of the solid bins of a plan, too. */
const FIRST: Readonly<Record<string, string>> = {
  bin: "Bin",
  walls: "Walls",
  baseplate: "Baseplate",
  cabinet: "Cabinet",
  "drawer-plan": "Drawer plan",
};
/** A file's name in the page's language: "Box-2x3x6" for "bin-2x3x6". */
const called = (name: string): string => {
  const [, first = "", size = ""] = /^([a-z]+(?:-[a-z]+)*)(.*)$/.exec(name) ?? [];
  const word = FIRST[first];
  if (language === "en" || word === undefined) return name;
  return (t(word) + size.replace("-drawers", "")).replaceAll(" ", "-");
};
const jobsOf = (list: ReturnType<typeof printList>): Job[] =>
  list.map(({ design, halved, ...one }) => ({
    design,
    name: fileOf(one),
    halved,
    cutter: cutter?.mesh,
  }));
const weighing = does("Weight, time and cost", () => {
  act(async () => {
    const list = printList(state.work.plan, called);
    const of = weighedOf(list);
    weighing.disabled = true;
    try {
      const all = await working(() =>
        weigh(
          jobsOf(list),
          list.map((l) => l.count),
          state.bed,
        ),
      );
      weighedAll = { of, all };
      showWeighed(printList(state.work.plan, called));
    } finally {
      weighing.disabled = false;
    }
  });
});
const testHelp = explained(
  "Drawer test",
  "A quick print of a few layers, to see whether everything fits before you print it: the edge of the baseplate in strips, the outline of every bin with its dividers or holes, and a strip as long as the bins are high. Lay them into the drawer and put your things on them.",
  "drawer-test-help",
);
const drawerTest = h("button", { type: "button", id: "drawer-test" }, "Save drawer test");
drawerTest.addEventListener("click", () => {
  act(async () => {
    const { plan } = state.work;
    const [, ...bins] = printList(plan, called);
    drawerTest.disabled = true;
    try {
      const file = await working(() =>
        saveDrawerTest(
          {
            plate: plateOf(plan),
            bins: bins.map(({ design, name, count }) => ({
              ...{ design, count, name },
            })),
            high: standings(plan).high,
            ...(cutter && { cutter: cutter.mesh }),
            ...(state.bed && { bed: state.bed }),
          },
          area.format(),
          "drawer-test",
        ),
      );
      saveFile(file);
    } finally {
      drawerTest.disabled = false;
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
    halfRow,
    h(
      "p",
      { class: "help" },
      "Pull over free cells for a new bin. Click a bin for its settings and its handles, drag it to move it. Edges snap to whole cells, and to half a cell near its middle.",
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
    makesRow,
    h("div", { class: "mark-tools" }, addOne, fill, grow),
  ),
  h("h2", {}, "Parts to print"),
  h(
    "div",
    { class: "rows" },
    planPrinter,
    ...printRows,
    h(
      "div",
      { class: "row" },
      h("div", { class: "name" }, h("span", {}, "Drawer test"), testHelp.button),
      drawerTest,
      testHelp.more,
    ),
  ),
  planList,
  h("p", { class: "help" }, "Tick what is printed. The export leaves it out."),
  weighing,
  weighed,
);

/** On a phone the header has no room for the templates: they lie above the settings there. */
const phone = matchMedia(BELOW);
const startsHome = starts.nextElementSibling;
const placeStarts = () => {
  if (phone.matches) box("settings").prepend(starts);
  else startsHome?.before(starts);
};
phone.addEventListener("change", placeStarts);
placeStarts();

// ---- The preview ------------------------------------------------------------------

/** What the 3D view holds: one design, or the whole drawer. */
let viewed: Preview | undefined;
/** Whether the front half is taken away, to look inside. */
let cutOpen = false;
/** Cuts what is shown through its middle. */
function placeCut(): void {
  if (!viewer) return;
  let [front, back] = [Infinity, -Infinity];
  if (cutOpen)
    for (const { positions } of viewed?.seen ?? [])
      for (let i = 1; i < positions.length; i += 3) {
        const y = positions[i] ?? 0;
        front = Math.min(front, y);
        back = Math.max(back, y);
      }
  viewer.cut = front < back ? [0, -1, 0, -(front + back) / 2] : undefined;
}
const looks = lookButtons(
  { icons, t },
  {
    canvas: box("view"),
    keys: "digits",
    look: (from) => viewer?.look(from),
    plain: {
      storedAs: "KrimsKramsBoxMaker.plain",
      show: (plain) => {
        if (viewer) viewer.plain = plain;
      },
    },
    cut: {
      open: (open) => {
        cutOpen = open;
        placeCut();
      },
      why: () =>
        !state.work.planning && !box("together").hidden && !state.preferences.assembled
          ? t("On the print bed nothing is cut open.")
          : undefined,
    },
  },
);
box("model").append(looks.element);

const togetherName = box("together-name");
const shut = box("together-closed");
/** Whether it can be shown shut. */
const hasLid = (d: Design) => d.kind === "bin" && d.lid !== "none";
const together = [...box("together").querySelectorAll("input")];
box("together").addEventListener("change", () => {
  const to = together.find((i) => i.checked)?.value;
  state.prefer({ assembled: to !== "no", closed: to === "closed" });
});

/** The plan is shown in 3D, with everything in the drawer. */
let solid = false;
const solids = [...box("solid").querySelectorAll("input")];
box("solid").addEventListener("change", () => {
  solid = solids.some((i) => i.checked && i.value === "yes");
  render();
});
let drawer: Preview | undefined;
/** What stood in it when it was built: by now the plan may be another. */
let drawerItems: readonly PlanItem[] = [];
let drawerAsked = "";
let drawerMade = "";
let drawerBuilding = false;
async function refreshDrawer(): Promise<void> {
  drawerAsked = JSON.stringify([drawerParts(state.work.plan), modelsSoFar]);
  if (drawerBuilding) return;
  drawerBuilding = true;
  while (drawerMade !== drawerAsked) {
    const asked = drawerAsked;
    const { items } = state.work.plan;
    try {
      drawer = await working(() =>
        showDrawer(drawerParts(state.work.plan), modelsSoFar, cutter?.mesh),
      );
    } catch (e) {
      drawer = undefined;
      toast(messageOf(e));
    }
    drawerItems = items;
    drawerMade = asked;
  }
  drawerBuilding = false;
  facts();
}

/** What a bin of the plan is called: its size. */
const binTitle = (d: Design) =>
  t(
    `${d.kind === "walls" ? "Walls" : "Bin"} ${nameOf(d)
      .replace(/^(bin|walls)-/, "")
      .replaceAll("x", "×")}`,
  );

/** The parts of the view that belong to this bin of the plan. */
const partsOf = (bin: number) =>
  (drawer?.owners ?? []).flatMap((_, part) => (binAt({ part }) === bin ? [part] : []));
/** The bin of the plan that a place in the drawer belongs to; the plate comes before the bins. */
const binAt = ({ part }: Hit): number | undefined => {
  const owner = drawer?.owners?.[part] ?? 0;
  const built = drawerItems[owner - 1];
  if (!built) return undefined;
  const { items } = state.work.plan;
  const index = items.indexOf(built);
  if (index >= 0) return index;
  // It was changed since, unless some are gone.
  return items.length === drawerItems.length ? owner - 1 : undefined;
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
    if (!target) return;
    // On a phone they may be folded away.
    folding.open();
    controls.reveal(target, !touch);
  };
  viewer.measure = state.lengths.rough;
}

let result: Preview | { failed: string } | undefined;
/** The kind of design that `result` is of. */
let resultOf: Design["kind"] | undefined;

/** How wide the squares below the parts are, in mm: those of a print bed, or of the grid. */
const squares = (): number => {
  if (state.work.planning) return PITCH;
  if (result && "parts" in result && result.beds.length > 0) return 10;
  return shown()?.pitch ?? PITCH;
};
const scale = page.scaleLine(t, squares, state.lengths.rough);
box("together").after(scale.element);

function view(): void {
  scale.sync();
  const { planning } = state.work;
  if (planning && !solid) return;
  const next = planning ? drawer : result && "parts" in result ? result : undefined;
  viewer?.mark(planning && chosen !== undefined ? partsOf(chosen) : []);
  if (!next || next === viewed) return;
  viewed = next;
  // Its open drawers are not how much room it takes.
  const opened = !planning && resultOf === "cabinet" && next.beds.length === 0;
  viewer?.show(
    shownIn(next),
    {
      square: squares(),
      layer: LAYER,
      beds: next.beds,
      // Of parts beside each other, the first one is measured.
      measured: next.loose || opened ? "first" : "all",
    },
    planning ? "plan" : `${resultOf ?? ""}${next.beds.length > 0 ? " on the bed" : ""}`,
  );
  looks.sync();
  placeCut();
}

let refreshing = false;
/** What is shown or being built, to build only what changed. */
let wanted:
  | {
      design: Design;
      assembled: boolean;
      closed: boolean;
      cutter: Triangles | undefined;
      bed: OwnBed;
    }
  | undefined;
let stale = false;

/** Builds the design; of the changes made meanwhile only the last one counts. */
async function refresh(design: Design): Promise<void> {
  const { assembled } = state.preferences;
  const closed = assembled && state.preferences.closed && hasLid(design);
  const { bed } = state;
  const next = { design, assembled, closed, cutter: cutter?.mesh, bed };
  if (
    wanted &&
    wanted.cutter === next.cutter &&
    wanted.assembled === next.assembled &&
    wanted.closed === next.closed &&
    JSON.stringify([wanted.bed, wanted.design]) === JSON.stringify([bed, design])
  )
    return;
  wanted = next;
  stale = true;
  if (refreshing) return;
  refreshing = true;
  while (stale) {
    stale = false;
    const { design, assembled, closed, cutter: mesh, bed } = wanted;
    try {
      const shown = await working(() => show(design, { assembled, closed }, mesh, bed));
      result = shown;
      resultOf = design.kind;
      view();
      controls.placed(shown.marks);
      inset.show();
    } catch (e) {
      result = { failed: messageOf(e) };
    }
  }
  refreshing = false;
  facts();
}

/** The way out where the changes of filament take long. */
const toOne = () => {
  state.inOneFilament();
  toast("Done. Undo brings your design back.");
};

function facts(): void {
  const { planning, plan } = state.work;
  const design = shown();
  // Tests and screenshots wait for this.
  const whole = planning && solid;
  document.body.dataset.ready = String(
    !refreshing && (result !== undefined || !design) && !(whole && drawerMade !== drawerAsked),
  );
  view();
  const failed = result && "failed" in result && design ? result.failed : "";
  const made = result && "parts" in result && design ? result : undefined;
  const wrong = planning ? misplaced(plan).size : 0;
  const between = planning ? unfooted(plan).size : 0;
  const halved = planning && halvedCells(plan).length > 0;
  const { loose, high } = planning ? standings(plan) : { loose: new Set<number>(), high: 0 };
  const { bed } = state;
  const large =
    planning &&
    plan.items.some((i) => {
      // Walls are printed in pieces.
      if (i.design.kind === "walls") return false;
      const [wide, deep] = outsideSize(i.design);
      return !fitsBed(wide, deep, bed);
    });
  const said = [
    ...(loose.size > 0
      ? [
          loose.size === 1
            ? "1 bin does not stand firmly: below all of it there have to be bins of one height with a stacking lip."
            : `${loose.size} bins do not stand firmly: below all of each there have to be bins of one height with a stacking lip.`,
        ]
      : []),
    ...(planning && plan.height > 0 && high > plan.height
      ? [`Too high for the drawer: the bins reach up to ${state.lengths.exact(high)}.`]
      : []),
  ];
  const hints = (whole ? drawer : made)?.notes ?? [];
  const wrongs = [
    failed,
    planning && !solid ? "" : viewerProblem,
    wrong === 0
      ? ""
      : wrong === 1
        ? "1 bin sticks out of the drawer. Move it or make it smaller."
        : `${wrong} bins overlap or stick out. Move them or make them smaller.`,
    between === 0
      ? ""
      : between === 1
        ? "1 part of the plan stands between two cells or on half cells. Choose “Automatic” for it, or move it."
        : `${between} parts of the plan stand between two cells or on half cells. Choose “Automatic” for them, or move them.`,
    ...said,
  ];
  area.notes([
    ...wrongs.filter((s) => s !== "").map((s) => ({ text: t(s), wrong: true })),
    ...(large || hints.includes(TOO_LARGE) ? [tooLarge(t, tools.toPrinter)] : []),
    ...hints.filter((s) => s !== TOO_LARGE).map((s) => ({ text: t(s), wrong: false })),
    ...(halved
      ? [
          {
            text: t(
              "Below walls on the half grid the baseplate has half cells. When you move these walls, print it again there.",
            ),
            wrong: false,
          },
        ]
      : []),
  ]);
  /** Sizes that belong together stay in one line. */
  const sizes = (all: readonly number[]) =>
    state.lengths.sizes(all).replaceAll(" × ", "\u00a0×\u00a0");
  // Shut, it is as high as it is measured beside it.
  const closed = made && design?.kind === "bin" && !made.loose && made.beds.length === 0;
  const [wide, deep, upTo = 0] = design ? outsideSize(design) : [0, 0];
  const top = closed ? Math.max(...made.parts.map((p) => p.max[2])) : upTo;
  const size = design ? sizes([wide, deep, top].filter((n) => n > 0)) : "";
  if (planning) {
    const areas = plan.items.filter((i) => i.design.kind === "walls").length;
    const n = plan.items.length - areas;
    area.facts([
      t(`${n} ${n === 1 ? "bin" : "bins"} and a baseplate for the drawer`),
      areas === 0 ? "" : t(areas === 1 ? "1 area of bin walls" : `${areas} areas of bin walls`),
    ]);
    binName.title = design ? t(`Outside ${size}`) : "";
    return;
  }
  const weight = made
    ? takenText(
        estimate(made.printed, made.prints, FLOW, materialOf((design ?? defaults).material)),
        state.price.get(),
        t,
      )
    : "";
  const inside = made?.inside;
  const holds = inside && roughVolume(inside.volume, state.unit.get()).replaceAll(" ", "\u00a0");
  const room = !inside
    ? ""
    : inside.compartments > 1
      ? t(`Compartments: ${inside.compartments}, together ${holds}`)
      : t(`Inside ${sizes(inside.size)}, holds ${holds}`);
  area.facts([
    // In one line: a third one would take room from the view.
    [sizeText([size], made?.count ?? 1, made?.prints ?? 1, t), room]
      .filter((text) => text !== "")
      .join(" · "),
    weight,
    changesFact(made?.changes ?? 0, { several: state.own.several, t, toOne }),
  ]);
}

// ---- Saving --------------------------------------------------------------------------

/** The name that is given when the user has none: it says the size. */
const ownName = () =>
  state.work.planning ? called("drawer-plan") : called(nameOf(state.work.design));
const fileName = () => asFile(state.name, ownName());
const folding = foldable(byTag("main"), {
  t,
  part: "part",
  // The drawing is what one works on there.
  share: (part) => (part === "plan" ? 0.42 : 0.48),
});

const area = exportArea(byTag("footer"), {
  t,
  formats: FORMATS.map((f) => ({
    value: f.value,
    label: f.label,
    ...("help" in f && { tip: t(f.help) }),
  })),
  storedAs: "KrimsKramsBoxMaker.format",
  name: {
    get: () => state.name,
    put: (name) => {
      state.rename(name);
    },
    usual: ownName,
  },
  act,
  run: async (format) => {
    const { planning, plan, design } = state.work;
    const list = planning ? printList(plan, called) : [];
    // What is ticked off is not needed again, unless that is everything.
    const open = list.filter((p) => !p.printed);
    const jobs = planning
      ? jobsOf(open.length > 0 ? open : list)
      : [{ design, name: fileName(), cutter: cutter?.mesh }];
    const only = planning && jobs.length === 1 ? jobs[0]?.name : undefined;
    const file = await working(() => save(jobs, format, only ?? fileName(), state.bed));
    saveFile(file);
    return file;
  },
  say: announce,
  first: folding.button,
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

/** What is open: the view and the settings are where they were in it the last time. */
const openNow = () =>
  !state.work.planning
    ? state.work.design.kind
    : state.work.plan.items[chosen ?? -1]
      ? "bin of the plan"
      : "plan";
function render(): void {
  folding.at(openNow() === "plan" ? "plan" : "part");
  still(renderAll, openNow());
}
/** Whose settings were shown last. */
let shownLast: number | undefined;
function renderAll(): void {
  if (shownLast !== chosen) otherObject();
  shownLast = chosen;
  const { work, preferences } = state;
  owned.sync();
  area.field.hidden = work.editing !== undefined;
  named(state.name);
  tools.sync();
  for (const b of printerButtons) b.sync();
  area.sync();
  button("share").disabled = work.planning;
  const view = work.planning || work.editing !== undefined ? "plan" : work.design.kind;
  for (const { value, b } of viewButtons) b.setAttribute("aria-pressed", String(value === view));
  if (chosen !== undefined && chosen >= work.plan.items.length) chosen = undefined;
  // In 3D a bin of any layer can be chosen.
  const one = chosen === undefined ? undefined : work.plan.items[chosen];
  if (one) layer = layerOf(one);
  const design = shown();
  document.body.setAttribute("style", inPart(design ?? work.plan.items[0]?.design) ?? "");
  box("part-settings").hidden = !design;
  box("plan-settings").hidden = !work.planning || design !== undefined;
  box("plan-bin").hidden = !work.planning || design === undefined;
  box("solid").hidden = !work.planning;
  bar.hidden = !work.planning || design === undefined;
  box("model").hidden = work.planning && !solid;
  box("plan").hidden = !work.planning || solid;
  box("together").hidden = work.planning || !design;
  togetherName.textContent = t(
    design?.kind === "walls" || design?.kind === "cabinet" ? "Assembled" : "On the grid",
  );
  if (work.planning && solid) void refreshDrawer();
  box("editing").hidden = work.planning || work.editing === undefined;
  if (work.planning) {
    planWidth.fill();
    planDepth.fill();
    planHeight.fill();
    planCove.fill();
    halfRow.hidden = !work.plan.half;
    halfRows.sync(halfRow);
    layerName.textContent = String(layer + 1);
    layerDown.disabled = layer === 0;
    layerUp.disabled = layer === MOST_LAYERS - 1;
    for (const m of makes) {
      m.checked = m.value === (layer === 0 ? making : "bin");
      m.disabled = layer > 0 && m.value === "walls";
    }
    const plate = plateOf(work.plan);
    const values = { of: { ...plate }, unit: state.unit.get() };
    plateInputs.shown = values;
    for (const row of plateRows) row.show(values, (key) => applies(key, plate));
    const list = printList(work.plan, called);
    planList.replaceChildren(
      ...list.map((p, i) => {
        const tick = h("input", { type: "checkbox", id: `print-${i}` });
        tick.checked = p.printed;
        tick.addEventListener("change", () => {
          tickOff(i === 0 ? undefined : p.design, tick.checked);
        });
        return h("li", {}, h("label", {}, tick, ` ${p.count} × ${p.name}`));
      }),
    );
    showWeighed(list);
    planView.show(work.plan, chosen, layer);
  }
  const bound = work.planning || work.editing !== undefined;
  starts.disabled = !design;
  starts.title = t(design ? "Start from a finished design" : "Choose a bin of the plan first");
  area.button.textContent = t(work.planning ? "Export drawer" : "Export");
  for (const o of starts.querySelectorAll<HTMLElement>("optgroup"))
    o.hidden = bound && o.dataset.kind !== (design?.kind ?? "bin");
  if (design) {
    controls.show({
      design,
      unit: state.unit.get(),
      inPlan: bound,
      automatic: state.isAutomatic(chosen),
    });
    inset.show();
    if (work.planning) binName.textContent = binTitle(design);
    // What a bin can have stays in its place; the other kinds never have a lid.
    const open = hasLid(design) ? undefined : t("This bin has no lid.");
    shut.hidden = design.kind !== "bin";
    shut.title = open === undefined ? "" : `${t("Closed")}: ${open}`;
    for (const i of together)
      if (i.value === "closed") {
        i.disabled = open !== undefined;
        i.ariaDescription = open ?? null;
      }
    const how = !preferences.assembled
      ? "no"
      : preferences.closed && hasLid(design)
        ? "closed"
        : "yes";
    for (const i of together) i.checked = i.value === how;
    modelName.textContent = cutter
      ? cutter.name
      : t("Its shape is cut out of the block. The file stays on this device.");
    void refresh(design);
  }
  viewer?.draw();
  facts();
}

takeHash();
render();
standing = true;
state.followTheme();

if (import.meta.env.PROD) page.keepOffline();
