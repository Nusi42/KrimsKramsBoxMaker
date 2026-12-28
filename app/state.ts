// What the page works on, kept in the browser between visits, with undo.
import { changes, defaults, record, toDesign, type Design } from "../engine/design.ts";
import type { Kind } from "../engine/fields.ts";
import { movedWalls } from "../engine/walls.ts";
import { GAP } from "../engine/spec.ts";
import type { LengthUnit } from "../engine/units.ts";
import { emptyPlan, toPlan, type Plan } from "./plan-model.ts";

/** The size a design has, for the other way to give it: so nothing jumps when that changes. */
export function sameSize(d: Design, custom: boolean): Partial<Design> {
  const more = d.kind === "cabinet" ? 2 * d.drawerWall + GAP : -GAP;
  if (custom)
    return { outsideWidth: d.width * d.pitch + more, outsideDepth: d.depth * d.pitch + more };
  const units = (mm: number) => Math.round(((mm - more) / d.pitch) * 2) / 2;
  return { width: units(d.outsideWidth), depth: units(d.outsideDepth) };
}

export interface Work {
  design: Design;
  /** The designs of the other kinds, and the single bin while one of the plan is open. */
  others: Partial<Record<Kind, Design>>;
  plan: Plan;
  /** The bin of the plan whose settings are open. */
  editing: number | undefined;
  /** The drawer plan is open, not a single part. */
  planning: boolean;
}

export interface Preferences {
  unit: LengthUnit;
  theme: "auto" | "light" | "dark";
  /** Walls and cabinets are shown put together, not laid out for printing. */
  assembled: boolean;
  /** The filaments entered last: a new design starts with them. */
  filaments: readonly string[];
}

const WORK = "KrimsKramsBoxMaker.work";
const PREFERENCES = "KrimsKramsBoxMaker.preferences";
const MOST_STEPS = 200;

function read(key: string): Record<string, unknown> {
  try {
    return record(JSON.parse(localStorage.getItem(key) ?? "{}"));
  } catch {
    // Storage may be switched off or hold something else.
    return {};
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The page works without; only the next visit starts afresh.
  }
}

const planChanges = (p: Plan) => ({
  ...p,
  items: p.items.map((i) => ({ ...i, design: changes(i.design) })),
});

/** What is being worked on as a file: the plan with its bins, or the design. */
export const toFile = (w: Work) => ({
  format: 1,
  planning: w.planning,
  ...(w.planning ? { plan: planChanges(w.plan) } : { design: changes(w.design) }),
});

/** The plan or the design of a file, never both: opening one leaves the other alone. */
export function fromFile(raw: unknown): { plan: Plan } | { design: Design } | undefined {
  const from = record(raw);
  if (from.planning === true && "plan" in from) return { plan: toPlan(from.plan) };
  return "design" in from ? { design: toDesign(from.design) } : undefined;
}

/** Everything, for the next visit. */
const toStore = (w: Work) => ({
  // An open bin of the plan is kept in the plan; the next visit starts there.
  planning: w.planning || w.editing !== undefined,
  design: changes(w.editing === undefined ? w.design : (w.others.bin ?? defaults)),
  others: Object.values(w.others).map(changes),
  plan: planChanges(w.plan),
});
function fromStore(from: Record<string, unknown>): Work {
  const others = Array.isArray(from.others) ? from.others.map(toDesign) : [];
  return {
    design: "design" in from ? toDesign(from.design) : defaults,
    others: Object.fromEntries(others.map((d) => [d.kind, d])),
    plan: "plan" in from ? toPlan(from.plan) : emptyPlan,
    editing: undefined,
    planning: from.planning === true,
  };
}

export class State {
  work: Work;
  readonly preferences: Preferences;
  private readonly past: Work[] = [];
  private future: Work[] = [];
  /** What the last step changed, to join typing into one step. */
  private lastStep = "";
  private readonly changed: () => void;

  constructor(changed: () => void) {
    this.changed = changed;
    const work = fromStore(read(WORK));
    const p = read(PREFERENCES);
    this.preferences = {
      // Without a choice yet, the country's usual one.
      unit:
        p.unit === "in" || p.unit === "mm"
          ? p.unit
          : /^en-(US|LR)$/.test(navigator.language)
            ? "in"
            : "mm",
      assembled: p.assembled !== false,
      theme: p.theme === "light" || p.theme === "dark" ? p.theme : "auto",
      filaments: toDesign({ filaments: p.filaments }).filaments,
    };
    this.work = { ...work, design: this.equipped(work.design) };
  }

  /** The design with the user's filaments when it names none. */
  equipped(design: Design): Design {
    const { filaments } = this.preferences;
    return design.filaments.length > 0 ? design : { ...design, filaments };
  }

  /** One step that undo takes back; steps with the same `name` in a row are one. */
  change(next: Partial<Work>, name = ""): void {
    if (name === "" || name !== this.lastStep) {
      this.past.push(this.work);
      if (this.past.length > MOST_STEPS) this.past.shift();
    }
    this.lastStep = name;
    this.future = [];
    this.show({ ...this.work, ...next });
  }

  /** The design whose settings are shown: the chosen bin while planning, if there is one. */
  shown(chosen: number | undefined): Design | undefined {
    const { planning, plan, design } = this.work;
    if (!planning) return design;
    return chosen === undefined ? undefined : plan.items[chosen]?.design;
  }

  /** Changes settings of the design that is shown, in the plan too when it belongs there. */
  set(values: Partial<Design>, name = "", chosen?: number): void {
    const before = this.shown(chosen);
    if (!before) return;
    const custom = values.customSize;
    if (custom !== undefined && custom !== before.customSize)
      values = { ...sameSize(before, custom), ...values };
    const after = { ...before, ...values };
    const design = toDesign({
      ...before,
      // Other walls to start with: what was clicked before means something else then.
      ...("wallStart" in values && { wallsTurned: [] }),
      ...((values.wallsAt ?? values.wallStands) && { wallsTurned: movedWalls(before, after) }),
      ...values,
    });
    if (values.filaments) {
      this.preferences.filaments = design.filaments;
      write(PREFERENCES, this.preferences);
    }
    const { plan, planning } = this.work;
    const editing = planning ? chosen : this.work.editing;
    const items =
      editing === undefined
        ? plan.items
        : plan.items.map((i, n) => (n === editing ? { ...i, design } : i));
    const next = planning
      ? {}
      : { design, ...(design.kind !== before.kind && { others: this.kept() }) };
    this.change({ ...next, plan: { ...plan, items } }, name);
  }

  /** The other designs with the present one among them; a bin of the plan is kept there. */
  private kept(): Work["others"] {
    const { design, others, editing } = this.work;
    return editing === undefined ? { ...others, [design.kind]: design } : others;
  }

  /** Opens a kind of part as it was left. */
  go(kind: Kind): void {
    const others = this.kept();
    this.open(others[kind] ?? toDesign({ kind }));
  }

  open(design: Design): void {
    const others = this.kept();
    this.change({ design: this.equipped(design), others, planning: false, editing: undefined });
  }

  /** Opens the plan, or another one. */
  openPlan(plan = this.work.plan): void {
    const others = this.kept();
    const design = this.work.editing === undefined ? this.work.design : others.bin;
    this.change({
      design: design ?? this.equipped(defaults),
      others,
      plan,
      planning: true,
      editing: undefined,
    });
  }

  /** Opens a bin of the plan by itself. */
  edit(index: number): void {
    const item = this.work.plan.items[index];
    if (!item) return;
    this.change({ design: item.design, others: this.kept(), editing: index, planning: false });
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(): void {
    const before = this.past.pop();
    if (!before) return;
    this.future.push(this.work);
    this.lastStep = "";
    this.show(before);
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.work);
    this.lastStep = "";
    this.show(next);
  }

  prefer(p: Partial<Preferences>): void {
    Object.assign(this.preferences, p);
    write(PREFERENCES, this.preferences);
    this.changed();
  }

  private show(work: Work): void {
    this.work = work;
    write(WORK, toStore(work));
    this.changed();
  }
}
