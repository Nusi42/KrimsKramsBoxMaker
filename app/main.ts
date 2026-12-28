// The page: ties the settings, the 3D view, the drawer plan and the files together.
import manifoldLicense from "../node_modules/manifold-3d/LICENSE?raw";
import caveat from "../node_modules/@fontsource/caveat/LICENSE?raw";
import inter from "../node_modules/@fontsource/inter/LICENSE?raw";
import nunito from "../node_modules/@fontsource/nunito/LICENSE?raw";
import oswald from "../node_modules/@fontsource/oswald/LICENSE?raw";
import robotoSlab from "../node_modules/@fontsource/roboto-slab/LICENSE?raw";
import saira from "../node_modules/@fontsource/saira-stencil-one/LICENSE?raw";
import ownLicense from "../LICENSE?raw";
import { outsideSize } from "../engine/build.ts";
import { fromHash, toDesign, toHash, type Design } from "../engine/design.ts";
import { reachOf } from "../engine/base.ts";
import { KINDS, type Kind } from "../engine/fields.ts";
import { FORMATS, nameOf, type Format } from "../engine/files.ts";
import { PLA_DENSITY } from "../engine/spec.ts";
import { readStl, type Triangles } from "../engine/stl.ts";
import { formatLength, parseLength } from "../engine/units.ts";
import { Controls } from "./controls.ts";
import { byId, h } from "./dom.ts";
import { icon } from "./icons.ts";
import { changeLanguage, language, LANGUAGES, t, translatePage } from "./lang.ts";
import { save, show } from "./maker.ts";
import { messageOf } from "./message.ts";
import { freePlace, printList, toPlan, type Plan } from "./plan-model.ts";
import { PlanView } from "./plan.ts";
import { openFile, saveFile } from "./platform.ts";
import { ITEMS, STARTS } from "./presets.ts";
import { fromFile, State, toFile } from "./state.ts";
import type { DIRECTIONS } from "./viewer.ts";
import { Viewer } from "./viewer.ts";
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

/** Runs what a button asks for and says what went wrong. */
function act(work: () => Promise<void>): void {
  work().catch((e: unknown) => {
    toast(messageOf(e));
  });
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
  if (items.value !== "" && item) state.set(item.values);
  items.value = "";
});
const itemRow = h("div", { class: "row" }, h("label", { for: "items" }, "Holes to fit"), items);

const pickModel = h("button", { type: "button", id: "pick-model" }, "Choose an STL file…");
const modelName = h("p", { class: "help" });
pickModel.addEventListener("click", () => {
  act(async () => {
    const file = await openFile(".stl");
    if (!file) return;
    cutter = { mesh: readStl(new Uint8Array(await file.arrayBuffer())), name: file.name };
    render();
  });
});
const modelRow = h("div", { class: "row" }, pickModel, modelName);

const controls = new Controls(
  box("controls"),
  (values, name) => {
    state.set(values, name);
  },
  { Inside: itemRow, "Cutout from a model": modelRow },
);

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
    if (value === "plan") state.change({ planning: true, editing: undefined });
    else {
      const design: Design = { ...state.work.design, kind: value };
      state.change({ planning: false, editing: undefined, design });
    }
  });
  return { value, b };
});
byId("kinds", HTMLElement).append(...viewButtons.map((v) => v.b));

for (const name of ["undo", "redo", "menu", "about"] as const) button(name).append(icon(name));
button("undo").addEventListener("click", () => {
  state.undo();
});
button("redo").addEventListener("click", () => {
  state.redo();
});
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  // A text box has its own undo while it is being typed in.
  if (e.target instanceof HTMLInputElement && e.target.type === "text") return;
  const key = e.key.toLowerCase();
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
/** What one click after the other goes through. */
const THEMES = { auto: "like the system", light: "light", dark: "dark" } as const;
button("theme").addEventListener("click", () => {
  const next = { auto: "light", light: "dark", dark: "auto" } as const;
  state.prefer({ theme: next[state.preferences.theme] });
});
// On a phone the rarer buttons lie in a menu.
const openMenu = (open: boolean) => {
  button("menu").setAttribute("aria-expanded", String(open));
  box("files").classList.toggle("open", open);
};
button("menu").addEventListener("click", () => {
  openMenu(!box("files").classList.contains("open"));
});
document.addEventListener("click", (e) => {
  if (e.target instanceof Node && !button("menu").contains(e.target)) openMenu(false);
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

button("store").addEventListener("click", () => {
  const bytes = new TextEncoder().encode(JSON.stringify(toFile(state.work), null, 2));
  const name = state.work.planning ? "drawer-plan" : nameOf(state.work.design);
  saveFile({ name: `${name}.json`, bytes });
});
button("open").addEventListener("click", () => {
  act(async () => {
    const file = await openFile(".json");
    if (!file) return;
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      raw = undefined;
    }
    const work = fromFile(raw);
    if (!work) throw new Error("This file holds no design of this program.");
    state.change(work);
  });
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
        pictures
          ? "The link is copied. It holds everything but the pictures: use “Save design…” for those."
          : "The link is copied. It holds the whole design.",
      );
    } catch {
      history.replaceState(null, "", `#${toHash(state.work.design)}`);
      toast("The browser does not allow copying. The link is in the address bar.");
    }
  });
});
function takeHash(): void {
  const design = fromHash(location.hash);
  if (location.hash === "") return;
  // Taken once; a later visit goes on with the work of this one.
  history.replaceState(null, "", location.pathname + location.search);
  if (design) state.change({ design: state.equipped(design), planning: false, editing: undefined });
}
addEventListener("hashchange", takeHash);

const about = byId("about-box", HTMLDialogElement);
const closeAbout = h("button", { type: "button", class: "main" }, "Close");
closeAbout.addEventListener("click", () => {
  about.close();
});
const link = (href: string, text: string) =>
  h("a", { href, target: "_blank", rel: "noopener" }, text);
about.append(
  h("h2", { id: "about-title" }, "KrimsKramsBoxMaker"),
  h("p", {}, `Version ${VERSION}`),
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
  h("option", { value: "" }, "Choose…"),
  h("option", { value: "empty" }, "The standard settings"),
  ...STARTS.map((s, i) => h("option", { value: i }, s.label)),
);
const fresh = (values: Partial<Design>) => state.equipped(toDesign(values));
starts.addEventListener("change", () => {
  const { kind } = state.work.design;
  const start = STARTS[Number(starts.value)];
  if (starts.value === "empty") state.set(fresh({ kind }));
  else if (starts.value !== "" && start) state.set(fresh({ kind: "bin", ...start.values }));
  starts.value = "";
});

// ---- The plan -------------------------------------------------------------------

let chosen: number | undefined;
const changePlan = (plan: Partial<Plan>, name = "") => {
  state.change({ plan: { ...state.work.plan, ...plan } }, name);
};
const openItem = (index: number) => {
  const item = state.work.plan.items[index];
  if (item) state.change({ design: item.design, editing: index, planning: false });
};
const removeItem = (index: number) => {
  chosen = undefined;
  changePlan({ items: state.work.plan.items.filter((_, i) => i !== index) });
};
const planView = new PlanView(box("plan"), {
  add: (x, y, width, depth) => {
    const { items: old } = state.work.plan;
    // The new bin is like the chosen one, or like the last.
    const like = (chosen === undefined ? undefined : old[chosen]) ?? old.at(-1);
    const design = state.equipped(
      toDesign({ ...(like?.design ?? {}), kind: "bin", customSize: false, width, depth }),
    );
    chosen = old.length;
    changePlan({ items: [...old, { x, y, design }] });
  },
  move: (index, x, y) => {
    chosen = index;
    changePlan({ items: state.work.plan.items.map((i, n) => (n === index ? { ...i, x, y } : i)) });
  },
  choose: (index) => {
    chosen = index;
    render();
  },
  open: openItem,
  remove: removeItem,
});
button("back").addEventListener("click", () => {
  chosen = state.work.editing;
  state.change({ planning: true, editing: undefined });
});

const planLength = (id: string, text: string, key: "width" | "depth" | "cove") => {
  const input = h("input", { type: "text", id, inputmode: "decimal", autocomplete: "off" });
  const suffix = h("span", { class: "unit" });
  input.addEventListener("change", () => {
    const mm = parseLength(input.value, state.preferences.unit);
    if (mm === undefined) {
      input.setAttribute("aria-invalid", "true");
      return;
    }
    changePlan(toPlan({ ...state.work.plan, [key]: mm }));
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
const planCove = planLength("plan-cove", "Drawer: radius of a rounded joint", "cove");
const planHalf = h("input", { type: "checkbox", id: "plan-half", role: "switch" });
planHalf.addEventListener("change", () => {
  changePlan({ half: planHalf.checked });
});
const onChosen = (id: string, word: string, text: string, does: (index: number) => void) => {
  const b = h("button", { type: "button", id, "aria-label": text, title: text }, word);
  b.addEventListener("click", () => {
    if (chosen !== undefined) does(chosen);
  });
  return b;
};
const planButtons = [
  onChosen("plan-edit", "Settings", "Settings of the chosen bin", openItem),
  onChosen("plan-copy", "Copy", "Copy the chosen bin", (index) => {
    const { plan } = state.work;
    const item = plan.items[index];
    if (!item) return;
    const place = freePlace(plan, reachOf(item.design));
    if (!place) {
      toast("There is no free place of this size in the drawer.");
      return;
    }
    chosen = plan.items.length;
    changePlan({ items: [...plan.items, { ...place, design: item.design }] });
  }),
  onChosen("plan-remove", "Remove", "Remove the chosen bin", removeItem),
];
const planList = h("ul", { class: "list", id: "plan-list" });
box("plan-settings").append(
  h(
    "div",
    { class: "rows" },
    planWidth.row,
    planDepth.row,
    planCove.row,
    h("div", { class: "row" }, h("label", { for: "plan-half" }, "Half units"), planHalf),
    h(
      "p",
      { class: "help" },
      "Pull over free cells for a new bin. Drag a bin to move it, double-click it for its settings, press Delete to remove it.",
    ),
    h("div", { class: "mark-tools" }, ...planButtons),
  ),
  h("h2", {}, "To print"),
  planList,
);

// ---- The preview ------------------------------------------------------------------

const looks: Record<keyof typeof DIRECTIONS, string> = {
  home: "Corner",
  front: "Front",
  top: "Top",
  below: "Below",
};
for (const [name, text] of Object.entries(looks) as [keyof typeof DIRECTIONS, string][]) {
  const title = `Look from: ${text.toLowerCase()}`;
  const b = h("button", { type: "button", class: "square", "aria-label": text, title }, icon(name));
  b.addEventListener("click", () => viewer?.look(name));
  box("looks").append(b);
}

let building = false;
/** What is shown or being built, to build only what changed. */
let wanted: { design: Design; cutter: Triangles | undefined } | undefined;
let stale = false;
let result: Preview | { failed: string } | undefined;

/** Builds the design; of the changes made meanwhile only the last one counts. */
async function refresh(): Promise<void> {
  const next = { design: state.work.design, cutter: cutter?.mesh };
  if (
    wanted &&
    wanted.cutter === next.cutter &&
    JSON.stringify(wanted.design) === JSON.stringify(next.design)
  )
    return;
  wanted = next;
  stale = true;
  if (building) return;
  building = true;
  while (stale) {
    stale = false;
    const { design, cutter: mesh } = wanted;
    try {
      const shown = await show(design, mesh);
      result = shown;
      viewer?.show(shown, design.pitch);
      controls.placed(shown.marks);
    } catch (e) {
      result = { failed: messageOf(e) };
    }
  }
  building = false;
  facts();
}

function facts(): void {
  const { planning, design, plan } = state.work;
  const notes = box("notes");
  const line = box("facts");
  // Tests and screenshots wait for this.
  document.body.dataset.ready = String(!building && result !== undefined);
  if (planning) {
    notes.replaceChildren();
    const n = plan.items.length;
    line.textContent = t(`${n} ${n === 1 ? "bin" : "bins"} and a baseplate for the drawer`);
    return;
  }
  const { unit } = state.preferences;
  const size = outsideSize(design)
    .filter((n) => n > 0)
    .map((n) => formatLength(n, unit))
    .join(" × ");
  const shown = result && "parts" in result ? result : undefined;
  const volume = (shown?.parts ?? []).reduce((sum, p) => sum + p.volume, 0) / 1000;
  const count = shown
    ? `, ${t(`${shown.parts.length} ${shown.parts.length === 1 ? "part" : "parts"}`)}`
    : "";
  const weight = shown
    ? t(`At most ${(volume * PLA_DENSITY).toFixed(0)} g PLA, ${volume.toFixed(1)} cm³ if solid`)
    : "";
  line.replaceChildren(`${t(`Outside ${size} ${unit}`)}${count}`, h("br"), weight);
  const failed = result && "failed" in result ? result.failed : "";
  notes.replaceChildren(
    ...[failed, viewerProblem].filter((t) => t !== "").map((t) => h("li", { class: "failed" }, t)),
    ...(shown?.notes ?? []).map((t) => h("li", {}, t)),
  );
}

// ---- Saving --------------------------------------------------------------------------

const format = select("format");
format.append(...FORMATS.map((f) => h("option", { value: f.value, title: f.help }, f.label)));
const saveButton = button("save");
saveButton.addEventListener("click", () => {
  act(async () => {
    const { planning, plan, design } = state.work;
    const wanted = planning ? printList(plan) : [{ design, name: nameOf(design) }];
    // The model is cut out of the solid bins of a plan too, as their preview shows it.
    const jobs = wanted.map((job) => ({ ...job, ...(cutter && { cutter: cutter.mesh }) }));
    saveButton.disabled = true;
    try {
      const file = await save(
        jobs,
        format.value as Format,
        planning ? "drawer-plan" : nameOf(design),
      );
      saveFile(file);
    } finally {
      saveButton.disabled = false;
    }
  });
});

// ---- Everything at once -------------------------------------------------------------

function render(): void {
  const { work, preferences } = state;
  const dark = preferences.theme === "auto" ? systemDark.matches : preferences.theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const colours = t(`Colours: ${THEMES[preferences.theme]}`);
  button("theme").title = colours;
  button("theme").setAttribute("aria-label", colours);
  button("theme").replaceChildren(icon(preferences.theme));
  for (const u of units) u.checked = u.value === preferences.unit;
  button("undo").disabled = !state.canUndo;
  button("redo").disabled = !state.canRedo;
  button("share").disabled = work.planning;
  const view = work.planning || work.editing !== undefined ? "plan" : work.design.kind;
  for (const { value, b } of viewButtons) b.setAttribute("aria-pressed", String(value === view));
  box("part-settings").hidden = work.planning;
  box("plan-settings").hidden = !work.planning;
  box("model").hidden = work.planning;
  box("plan").hidden = !work.planning;
  box("editing").hidden = work.planning || work.editing === undefined;
  if (work.planning) {
    if (chosen !== undefined && chosen >= work.plan.items.length) chosen = undefined;
    planWidth.fill();
    planDepth.fill();
    planCove.fill();
    planHalf.checked = work.plan.half;
    for (const b of planButtons) b.disabled = chosen === undefined;
    planList.replaceChildren(
      ...printList(work.plan).map((p) =>
        h("li", {}, `${p.count} × ${p.name.replace(/^\d+x-/, "")}`),
      ),
    );
    planView.show(work.plan, chosen);
  } else {
    controls.show({ design: work.design, unit: preferences.unit });
    itemRow.hidden = work.design.interior !== "holes";
    modelName.textContent = cutter
      ? cutter.name
      : t("Its shape is cut out of the block. The file stays on this device.");
    void refresh();
    viewer?.draw();
  }
  facts();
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
