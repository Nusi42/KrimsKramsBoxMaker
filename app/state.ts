// What the page works on, kept in the browser between visits, with undo.
import { changes, defaults, fromHash, toDesign, type Design } from "../engine/design.ts";
import type { LengthUnit } from "../engine/units.ts";
import { emptyPlan, toPlan, type Plan } from "./plan-model.ts";

export interface Work {
  design: Design;
  plan: Plan;
  /** The bin of the plan whose settings are open. */
  editing: number | undefined;
  /** The drawer plan is open, not a single part. */
  planning: boolean;
}

export interface Preferences {
  unit: LengthUnit;
  theme: "auto" | "light" | "dark";
  /** The filaments entered last: a new design starts with them. */
  filaments: readonly string[];
}

const WORK = "KrimsKramsBoxMaker.work";
const PREFERENCES = "KrimsKramsBoxMaker.preferences";
const MOST_STEPS = 200;

function read(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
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

/** The design as a file: what was chosen, and the plan. */
export const toFile = (w: Work) => ({
  format: 1,
  planning: w.planning,
  design: changes(w.design),
  plan: { ...w.plan, items: w.plan.items.map((i) => ({ ...i, design: changes(i.design) })) },
});

export function fromFile(raw: unknown): Work | undefined {
  if (typeof raw !== "object" || raw === null || !("design" in raw)) return undefined;
  return {
    design: toDesign(raw.design),
    plan: toPlan("plan" in raw ? raw.plan : undefined),
    editing: undefined,
    planning: "planning" in raw && raw.planning === true,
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
    const stored = fromFile(read(WORK)) ?? {
      design: defaults,
      plan: emptyPlan,
      editing: undefined,
      planning: false,
    };
    const linked = fromHash(location.hash);
    this.work = linked ? { ...stored, design: linked, planning: false } : stored;
    const p = read(PREFERENCES);
    this.preferences = {
      // Without a choice yet, the country's usual one.
      unit:
        p.unit === "in" || p.unit === "mm"
          ? p.unit
          : /^en-(US|LR)$/.test(navigator.language)
            ? "in"
            : "mm",
      theme: p.theme === "light" || p.theme === "dark" ? p.theme : "auto",
      filaments: toDesign({ filaments: p.filaments }).filaments,
    };
    this.work = { ...this.work, design: this.equipped(this.work.design) };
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

  /** Changes settings of the design, and of the plan's bin when one is open. */
  set(values: Partial<Design>, name = ""): void {
    const design = toDesign({ ...this.work.design, ...values });
    if (values.filaments) {
      this.preferences.filaments = design.filaments;
      write(PREFERENCES, this.preferences);
    }
    const { plan, editing } = this.work;
    const items =
      editing === undefined
        ? plan.items
        : plan.items.map((i, n) => (n === editing ? { ...i, design } : i));
    this.change({ design, plan: { ...plan, items } }, name);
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
    write(WORK, toFile(work));
    this.changed();
  }
}
