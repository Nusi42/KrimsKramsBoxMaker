// What the page works on, kept in the browser between visits, with undo.
import type { Store } from "../kit/work/database.ts";
import { OpenWork, type Way } from "../kit/work/open.ts";
import { keep, kept, keptJson } from "../kit/work/store.ts";
import { changes, defaults, record, toDesign, type Design } from "../engine/design.ts";
import { beyondUnits } from "../engine/base.ts";
import { binSize } from "../engine/bin.ts";
import { fieldOf, type Kind } from "../engine/fields.ts";
import { movedLayout } from "../engine/walls.ts";
import type { LengthUnit } from "../kit/print/lengths.ts";
import { UserBed, type OwnBed } from "../kit/work/bed.ts";
import { priceOf } from "../kit/ui/filament.ts";
import { envelope, toName } from "./design-file.ts";
import {
  emptyPlan,
  forPlan,
  freed,
  planChanges,
  settled,
  toPlan,
  type Plan,
  widened,
} from "./plan-model.ts";

/** The size a design has, for the other way to give it: so nothing jumps when that changes. */
export function sameSize(d: Design, custom: boolean): Partial<Design> {
  const more = beyondUnits(d);
  if (custom)
    return { outsideWidth: d.width * d.pitch + more, outsideDepth: d.depth * d.pitch + more };
  const units = (mm: number) => Math.round(((mm - more) / d.pitch) * 2) / 2;
  return { width: units(d.outsideWidth), depth: units(d.outsideDepth) };
}

/** The height a bin has, for another way to give it. */
export function sameHeight(d: Design, heightMode: Design["heightMode"]): Partial<Design> {
  const { floor, body, top } = binSize(d);
  if (heightMode === "units") return { heightUnits: Math.max(1, Math.round(body / d.unitHeight)) };
  const height = { body, total: top, inside: body - floor }[heightMode];
  return { height: Number(height.toFixed(2)) };
}

/** The four widths start with the common one, unless they were set before. */
export const sameEdge = (d: Design): Partial<Design> =>
  [d.edgeFront, d.edgeBack, d.edgeLeft, d.edgeRight].some((width) => width > 0)
    ? {}
    : { edgeFront: d.edge, edgeBack: d.edge, edgeLeft: d.edge, edgeRight: d.edge };

/** What parts have to have in common to fit together. */
type Units = Pick<Design, "pitch" | "unitHeight">;
const UNITS = ["pitch", "unitHeight"] as const;
const unitsOf = ({ pitch, unitHeight }: Units): Units => ({ pitch, unitHeight });
/** Those of some settings that a kind of part has. */
const unitsFor = (kind: Kind, from: Partial<Units>): Partial<Units> =>
  Object.fromEntries(
    UNITS.filter((k) => from[k] !== undefined && fieldOf(k).kinds.includes(kind)).map((k) => [
      k,
      from[k],
    ]),
  );

/** A design with other settings, and with what follows from them. */
export function edited(before: Design, values: Partial<Design>): Design {
  const { customSize, heightMode } = values;
  if (customSize !== undefined && customSize !== before.customSize)
    values = { ...sameSize(before, customSize), ...values };
  if (heightMode !== undefined && heightMode !== before.heightMode)
    values = { ...sameHeight(before, heightMode), ...values };
  if (values.edgeEach && !before.edgeEach) values = { ...sameEdge(before), ...values };
  const after = { ...before, ...values };
  return toDesign({
    ...before,
    // Other walls to start with: what was clicked before means something else then.
    ...("wallStart" in values && { wallsTurned: [] }),
    ...((values.wallsAt ?? values.wallStands ?? values.wallFeet) && movedLayout(before, after)),
    ...values,
  });
}

type Bed = Pick<Design, "bedWidth" | "bedDepth">;
const sameBed = (a: Bed, b: Bed) => a.bedWidth === b.bedWidth && a.bedDepth === b.bedDepth;

const FILAMENTS = ["filaments", "filamentNames", "filamentFinishes", "filamentSpools"] as const;
/** The filaments entered last: a new design starts with them. */
type Filaments = Pick<Design, (typeof FILAMENTS)[number]>;
const filamentsIn = ({
  filaments,
  filamentNames,
  filamentFinishes,
  filamentSpools,
}: Filaments): Filaments => ({ filaments, filamentNames, filamentFinishes, filamentSpools });

/** What has a name of its own: the work on each kind of part, and the plan. */
type Named = Kind | "plan";

export interface Work {
  design: Design;
  /** The designs of the other kinds, and the single bin while one of the plan is open. */
  others: Partial<Record<Kind, Design>>;
  plan: Plan;
  /** The bin of the plan whose settings are open. */
  editing: number | undefined;
  /** The drawer plan is open, not a single part. */
  planning: boolean;
  /** The units entered last: a new part starts with them, so that it fits the others. */
  units: Units;
  /** What the user calls them; the files get these names. */
  names: Partial<Record<Named, string>>;
  /**
   * The number of the model to cut out, which lies beside the work; undefined for the one of the
   * last visit.
   */
  model?: number;
}
/** The number for work without a model. */
export const NO_MODEL = 0;

export interface Preferences extends Filaments {
  unit: LengthUnit;
  /** Parts are shown put together or on the grid, not laid out for printing. */
  assembled: boolean;
  /** What 1 kg of filament costs, in whatever money; 0 when nobody said. */
  price: number;
}

/**
 * The work of format 1. A later format gets a key of its own and reads this one
 * when it has none yet: so an older page never writes over newer work.
 */
const WORK = "work-1";
/** Where version 1.1 and older kept it. */
const EARLIER = "KrimsKramsBoxMaker.work";
const PREFERENCES = "KrimsKramsBoxMaker.preferences";
/** Where the choice of colours is kept. */
export const THEME = "KrimsKramsBoxMaker.theme";

const read = (key: string): Record<string, unknown> => record(keptJson(key));
const write = (key: string, value: unknown): boolean => keep(key, JSON.stringify(value));

const bedOnly = ({ bedWidth, bedDepth }: Bed): Bed => ({ bedWidth, bedDepth });

/** Everything, for the next visit. */
const toStore = (w: Work) => ({
  ...envelope(VERSION),
  // An open bin of the plan is kept in the plan; the next visit starts there.
  planning: w.planning || w.editing !== undefined,
  design: changes(w.editing === undefined ? w.design : (w.others.bin ?? defaults)),
  others: Object.values(w.others).map(changes),
  plan: planChanges(w.plan),
  units: w.units,
  names: w.names,
});
function fromStore(from: Record<string, unknown>): Work {
  const others = Array.isArray(from.others) ? from.others.map(toDesign) : [];
  return {
    design: "design" in from ? toDesign(from.design) : defaults,
    others: Object.fromEntries(others.map((d) => [d.kind, d])),
    plan: "plan" in from ? toPlan(from.plan) : emptyPlan,
    editing: undefined,
    planning: from.planning === true,
    units: unitsOf(toDesign(record(from.units))),
    names: Object.fromEntries(
      Object.entries(record(from.names)).flatMap(([what, name]) =>
        toName(name) === "" ? [] : [[what, toName(name)]],
      ),
    ),
  };
}

function storedPreferences(): Preferences {
  const p = read(PREFERENCES);
  // Up to version 1.1 the colours were among the preferences.
  if (typeof p.theme === "string" && kept(THEME) === null) keep(THEME, p.theme);
  const preferences: Preferences = {
    // Without a choice yet, the country's usual one.
    unit:
      p.unit === "in" || p.unit === "mm"
        ? p.unit
        : /^en-(US|LR)$/.test(navigator.language)
          ? "in"
          : "mm",
    assembled: p.assembled !== false,
    ...filamentsIn(toDesign(Object.fromEntries(FILAMENTS.map((k) => [k, p[k]])))),
    price: priceOf(p.price),
  };
  return preferences;
}

/** The bed as version 1.1 kept it, among the preferences. */
function earlierBed(): unknown {
  const p = read(PREFERENCES);
  const bed = bedOnly(toDesign(record(p.bed)));
  // The standard size without a printer is what it kept when nobody chose.
  return p.printer || !sameBed(bed, defaults) ? { ...bed, printer: p.printer } : undefined;
}

/** The design with the user's filaments when it names none. */
const withFilaments = (design: Design, p: Preferences): Design =>
  design.filaments.length > 0 ? design : { ...design, ...filamentsIn(p) };

/** The work with every plate split for the user's print bed. */
function onBed(work: Work, chosen: Bed | undefined): Work {
  if (!chosen) return work;
  const bed = bedOnly(chosen);
  const plate = (d: Design) => (d.kind === "baseplate" && !sameBed(d, bed) ? { ...d, ...bed } : d);
  const { others, plan } = work;
  return {
    ...work,
    design: plate(work.design),
    others: { ...others, ...(others.baseplate && { baseplate: plate(others.baseplate) }) },
    // In other pieces, the plate has to be printed again.
    plan: sameBed(plan, bed) ? plan : { ...plan, ...bed, platePrinted: false },
  };
}

/** Runs after every change of the work, with what made it, or of the preferences. */
type Changed = (by?: Way) => void;

export class State {
  readonly preferences: Preferences;
  private readonly current: OpenWork<Work>;
  private readonly changed: Changed;

  /** The user's print bed; whatever is opened is split for it once it was chosen. */
  readonly own: UserBed;

  private constructor(
    open: OpenWork<Work>,
    own: UserBed,
    preferences: Preferences,
    changed: Changed,
  ) {
    this.current = open;
    this.own = own;
    this.preferences = preferences;
    this.changed = changed;
  }

  /** Goes on with the last visit. `lost` runs once, when the browser does not keep the work. */
  static async start(o: { store: Store; changed: Changed; lost: () => void }): Promise<State> {
    const preferences = storedPreferences();
    const own = new UserBed({
      storedAs: "KrimsKramsBoxMaker.bed",
      earlier: earlierBed(),
      // For everything there is.
      changed: () => {
        open.amend({});
      },
    });
    const begin = (raw: unknown): Work => {
      const work = fromStore(record(raw));
      return { ...work, design: withFilaments(work.design, preferences) };
    };
    const open: OpenWork<Work> = await OpenWork.start<Work>({
      ...o,
      changed: (_, by) => {
        o.changed(by);
      },
      key: WORK,
      earlier: EARLIER,
      first: () => begin({}),
      pack: toStore,
      unpack: begin,
      fit: (work) => onBed(work, own.chosen),
      steps: 200,
      quiet: 0,
    });
    return new State(open, own, preferences, o.changed);
  }

  get work(): Work {
    return this.current.now;
  }

  equipped(design: Design): Design {
    return withFilaments(design, this.preferences);
  }

  /** A design to start from, for this user. */
  private fresh(values: Partial<Design> & { kind: Kind }): Design {
    return this.equipped(toDesign({ ...unitsFor(values.kind, this.work.units), ...values }));
  }

  /** Whether nobody has set anything about it but what it began with. */
  private untouched(d: Design): boolean {
    const { kind, bedWidth, bedDepth } = d;
    const begun = toDesign({ ...{ kind, bedWidth, bedDepth }, ...filamentsIn(d) });
    return JSON.stringify({ ...d, ...unitsOf(defaults) }) === JSON.stringify(begun);
  }

  /** The print bed that counts now, with its printer. */
  get bed(): OwnBed {
    const { planning, plan, design } = this.work;
    return this.own.now(planning ? plan : design);
  }

  /** One step that undo takes back; steps with the same `name` in a row are one. */
  change(next: Partial<Work>, name = ""): void {
    this.current.change(next, name);
  }

  /** The design whose settings are shown: the chosen bin while planning, if there is one. */
  shown(chosen: number | undefined): Design | undefined {
    const { planning, plan, design } = this.work;
    if (!planning) return design;
    return chosen === undefined ? undefined : plan.items[chosen]?.design;
  }

  /**
   * Changes settings of the design that is shown, in the plan too when it belongs there.
   * `grid` says who chooses the grid of its feet or clamps there from now on.
   */
  set(
    values: Partial<Design>,
    name = "",
    chosen?: number,
    grid?: "automatic" | "by the user",
  ): void {
    const before = this.shown(chosen);
    if (!before) return;
    const inPlan = this.work.planning || this.work.editing !== undefined;
    const after = edited(before, values);
    let design = inPlan ? forPlan(after) : after;
    const placed = this.work.plan.items[(this.work.planning ? chosen : this.work.editing) ?? -1];
    if (inPlan && !placed?.fixed && (values.width ?? values.depth) !== undefined)
      design = widened(before, design);
    if (values.filaments) {
      Object.assign(this.preferences, filamentsIn(design));
      write(PREFERENCES, this.preferences);
    }
    const { plan, planning } = this.work;
    const editing = planning ? chosen : this.work.editing;
    const items =
      editing === undefined
        ? plan.items
        : plan.items.map((i, n) => {
            if (n !== editing) return i;
            // It has to be printed again.
            const { printed: _, fixed, ...rest } = i;
            const own = grid === undefined ? fixed : grid === "by the user";
            const item = { ...rest, design, ...(own && { fixed: true as const }) };
            return grid === "automatic" ? freed(item) : item;
          });
    const next = settled(plan, { ...plan, items });
    // Its feet may have followed.
    if (editing !== undefined) design = next.items[editing]?.design ?? design;
    // The plan has a grid of its own.
    const units =
      editing === undefined
        ? { ...this.work.units, ...unitsFor(design.kind, values) }
        : this.work.units;
    const own = planning
      ? {}
      : { units, design, ...(design.kind !== before.kind && { others: this.kept() }) };
    this.change({ ...own, plan: next }, name);
  }

  /** The other designs with the present one among them; a bin of the plan is kept there. */
  private kept(): Work["others"] {
    const { design, others, editing } = this.work;
    return editing === undefined ? { ...others, [design.kind]: design } : others;
  }

  private get named(): Named {
    return this.work.planning ? "plan" : this.work.design.kind;
  }

  /** What the user calls the open work; a bin of the plan has no name of its own. */
  get name(): string {
    const { editing, names } = this.work;
    return editing === undefined ? (names[this.named] ?? "") : "";
  }

  rename(name: string): void {
    this.change({ names: { ...this.work.names, [this.named]: toName(name) } }, "name");
  }

  /** Opens a kind of part as it was left. */
  go(kind: Kind): void {
    const others = this.kept();
    const last = others[kind];
    const design = last && !this.untouched(last) ? last : this.fresh({ kind });
    this.open(design, this.work.names[kind]);
  }

  open(design: Design, name = "", units = this.work.units, model = this.work.model): void {
    const others = this.kept();
    this.change({
      design: this.equipped(design),
      others,
      planning: false,
      editing: undefined,
      units,
      names: { ...this.work.names, [design.kind]: name },
      ...(model !== undefined && { model }),
    });
  }

  /** Opens the plan, or another one. */
  openPlan(
    plan = this.work.plan,
    name = this.work.names.plan ?? "",
    model = this.work.model,
  ): void {
    const others = this.kept();
    const design = this.work.editing === undefined ? this.work.design : others.bin;
    this.change({
      design: design ?? this.equipped(defaults),
      others,
      plan,
      planning: true,
      editing: undefined,
      names: { ...this.work.names, plan: name },
      ...(model !== undefined && { model }),
    });
  }

  /** Cuts another model out of what is solid. */
  cutOut(model: number): void {
    this.change({ model });
  }

  /**
   * Starts what is open anew: the plan, or the part. A bin of the plan keeps its place there.
   * False when there is nothing to take back.
   */
  reset(): boolean {
    const { work } = this;
    const { planning, editing, design, units } = work;
    const { kind } = design;
    const single = !planning && editing === undefined;
    const begun = single ? this.equipped(toDesign({ kind })) : this.begun({ kind }, design);
    const next = { ...work, ...(planning ? { plan: emptyPlan } : { design: begun }) };
    const item = planning || editing === undefined ? undefined : work.plan.items[editing];
    if (item && editing !== undefined) {
      // Its grid follows from its place then.
      const { fixed, ...rest } = item;
      const items = work.plan.items.with(editing, { ...rest, design: forPlan(begun) });
      const after = settled(work.plan, { ...work.plan, items }).items[editing]?.design;
      if (!fixed && JSON.stringify(after) === JSON.stringify(design)) return false;
      this.set(begun, "", undefined, "automatic");
      return true;
    }
    const seen = (w: Work) => JSON.stringify([w.design, w.plan]);
    const usualUnits = !single || JSON.stringify(units) === JSON.stringify(unitsOf(defaults));
    if (seen(onBed(next, this.own.chosen)) === seen(work) && usualUnits && this.name === "")
      return false;
    if (planning) this.openPlan(emptyPlan, "");
    else this.open(begun, "", unitsOf(defaults));
    return true;
  }

  /** A bin with these settings in the place of another one in the plan. */
  private begun(values: Partial<Design> & { kind: Kind }, now: Design): Design {
    const { width, depth, customSize, outsideWidth, outsideDepth, alignment } = now;
    const place = { width, depth, customSize, outsideWidth, outsideDepth, alignment };
    return { ...this.equipped(toDesign(values)), ...place };
  }

  /** Other settings for the part that is shown; in the plan it keeps the place it takes. */
  replace(values: Partial<Design> & { kind: Kind }, chosen?: number): void {
    const now = this.shown(chosen);
    if (!now) return;
    const inPlan = this.work.planning || this.work.editing !== undefined;
    this.set(inPlan ? this.begun(values, now) : this.fresh(values), "", chosen, "automatic");
  }

  /** Whether the grid of what is shown follows from its place in the plan. */
  isAutomatic(chosen: number | undefined): boolean {
    const { planning, plan, editing } = this.work;
    const item = plan.items[(planning ? chosen : editing) ?? -1];
    return item !== undefined && !item.fixed;
  }

  /** Opens a bin of the plan by itself. */
  edit(index: number): void {
    const item = this.work.plan.items[index];
    if (!item) return;
    this.change({ design: item.design, others: this.kept(), editing: index, planning: false });
  }

  get canUndo(): boolean {
    return this.current.canUndo;
  }

  get canRedo(): boolean {
    return this.current.canRedo;
  }

  undo(): void {
    this.current.undo();
  }

  redo(): void {
    this.current.redo();
  }

  settled(): Promise<void> {
    return this.current.settled();
  }

  prefer(p: Partial<Preferences>): void {
    Object.assign(this.preferences, p);
    write(PREFERENCES, this.preferences);
    this.changed();
  }
}
