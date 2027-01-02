// What the page works on, kept in the browser between visits, with undo.
import type { Store } from "../kit/work/database.ts";
import { OpenWork, type Way } from "../kit/work/open.ts";
import { keep, kept, keptJson } from "../kit/work/store.ts";
import { changes, defaults, toDesign, type Design } from "../engine/design.ts";
import { record } from "../kit/work/read.ts";
import { beyondUnits } from "../engine/base.ts";
import { binSize } from "../engine/bin.ts";
import { fieldOf, KINDS, type Kind } from "../engine/fields.ts";
import { movedLayout } from "../engine/walls.ts";
import type { LengthUnit } from "../kit/print/lengths.ts";
import { UserBed, type OwnBed } from "../kit/work/bed.ts";
import { isDark } from "../kit/ui/page.ts";
import { followed, inOne, touched, type Listed } from "../kit/work/filaments.ts";
import { ownLengths, type OwnLengths } from "../kit/work/unit.ts";
import {
  asSettings,
  beginsIn,
  filamentsIn,
  HOLDER,
  samePrint,
  USUAL_MATERIAL,
  usualList,
  type Filaments,
} from "./filaments.ts";
import { ownPrice, priceOf } from "../kit/ui/filament.ts";
import { envelope, toName } from "./design-file.ts";
import {
  emptyPlan,
  forPlan,
  freed,
  planChanges,
  settled,
  toPlan,
  type Plan,
  type PlanItem,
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
   * The filaments a new design begins with, those somebody set last; the list is empty while
   * nobody did, and then it is the usual one for the page's colours.
   */
  list: Filaments;
  /**
   * The single designs whose filaments are still those the program chose, which go with the
   * page's colours; an item of the plan says it itself.
   */
  untouched: readonly Kind[];
  /** The single designs that came from a file or a link: they stay as they are in there. */
  opened: readonly Kind[];
  /**
   * The number of the model to cut out, which lies beside the work; undefined for the one of the
   * last visit.
   */
  model?: number;
}
/** The number for work without a model. */
export const NO_MODEL = 0;

export interface Preferences {
  /** Parts are shown put together or on the grid, not laid out for printing. */
  assembled: boolean;
  /** Of these, a bin with a lid is shown shut. */
  closed: boolean;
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
  list: w.list,
  untouched: w.untouched,
  opened: w.opened,
  untouchedItems: w.plan.items.flatMap((i, n) => (i.untouched ? [n] : [])),
});
/** What is kept for new designs until somebody has set a list. */
const NO_FILAMENTS: Filaments = { material: USUAL_MATERIAL, ...asSettings([]) };
/** Filaments from what was kept; the material is newer than the rest. */
function filamentsFrom(raw: Record<string, unknown>): Filaments {
  const own = filamentsIn(toDesign(raw));
  return "material" in raw ? own : { ...own, material: NO_FILAMENTS.material };
}
const placesIn = (raw: unknown): readonly unknown[] => (Array.isArray(raw) ? raw : []);
const kindsIn = (raw: unknown): Kind[] =>
  KINDS.map((k) => k.value).filter((k) => placesIn(raw).includes(k));
function fromStore(from: Record<string, unknown>): Work {
  const items = placesIn(from.untouchedItems);
  const plan = "plan" in from ? toPlan(from.plan) : emptyPlan;
  const others = Array.isArray(from.others) ? from.others.map(toDesign) : [];
  return {
    design: "design" in from ? toDesign(from.design) : defaults,
    others: Object.fromEntries(others.map((d) => [d.kind, d])),
    plan: {
      ...plan,
      items: plan.items.map((i, n) => (items.includes(n) ? { ...i, untouched: true as const } : i)),
    },
    // Up to version 1.4 it was among the preferences.
    list: filamentsFrom("list" in from ? record(from.list) : read(PREFERENCES)),
    untouched: kindsIn(from.untouched),
    opened: kindsIn(from.opened),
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
  return {
    assembled: p.assembled !== false,
    closed: p.closed === true,
  };
}

/** Up to version 1.4 the unit was among the preferences. */
function earlierUnit(): LengthUnit | undefined {
  const { unit } = read(PREFERENCES);
  return unit === "in" || unit === "mm" ? unit : undefined;
}

/** The bed as version 1.1 kept it, among the preferences. */
function earlierBed(): unknown {
  const p = read(PREFERENCES);
  const bed = bedOnly(toDesign(record(p.bed)));
  // The standard size without a printer is what it kept when nobody chose.
  return p.printer || !sameBed(bed, defaults) ? { ...bed, printer: p.printer } : undefined;
}

/** The design with the filaments for new ones when it names none. */
function withFilaments(design: Design, own: Filaments): Design {
  if (design.filaments.length > 0) return design;
  const usual = own.filaments.length === 0;
  return { ...design, ...filamentsIn(own), ...(usual && asSettings(usualList(isDark(THEME)))) };
}

/** All designs of the work, changed. */
function everywhere(w: Work, to: (one: Listed<Design>) => Design): Work {
  const single = (d: Design) => to({ of: d, untouched: w.untouched.includes(d.kind) });
  const items = w.plan.items.map((i) => ({
    ...i,
    design: to({ of: i.design, untouched: i.untouched === true }),
  }));
  return {
    ...w,
    design: w.editing === undefined ? single(w.design) : (items[w.editing]?.design ?? w.design),
    others: Object.fromEntries(Object.entries(w.others).map(([kind, d]) => [kind, single(d)])),
    plan: { ...w.plan, items },
  };
}
/** These kinds with or without this one. */
const marked = (kinds: readonly Kind[], kind: Kind, is: boolean): readonly Kind[] => [
  ...kinds.filter((k) => k !== kind),
  ...(is ? [kind] : []),
];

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
  /** What 1 kg of filament costs. */
  readonly price: ReturnType<typeof ownPrice>;
  private readonly current: OpenWork<Work>;
  private readonly changed: Changed;

  /** The user's print bed; whatever is opened is split for it once it was chosen. */
  readonly own: UserBed;

  /** Millimetres or inches, as this user wants them. */
  readonly unit: OwnLengths["unit"];
  /** Lengths in it, to read. */
  readonly lengths: OwnLengths;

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
    this.lengths = ownLengths("KrimsKramsBoxMaker.unit", { before: earlierUnit() });
    this.lengths.onUnit(changed);
    this.unit = this.lengths.unit;
    this.price = ownPrice("KrimsKramsBoxMaker.price", {
      // Up to version 1.5 it was among the preferences.
      before: priceOf(read(PREFERENCES).price),
      changed,
    });
  }

  /**
   * Filaments nobody has touched go with the colours of the page: when it is complete, when
   * those changed, and after undo and redo.
   */
  followTheme(): void {
    const next = followed(HOLDER, this.work, {
      each: everywhere,
      usual: usualList(isDark(THEME)),
    });
    if (next) this.current.amend(next);
  }

  /** Goes on with the last visit. `lost` runs once, when the browser does not keep the work. */
  static async start(o: { store: Store; changed: Changed; lost: () => void }): Promise<State> {
    const preferences = storedPreferences();
    const own = new UserBed({
      storedAs: "KrimsKramsBoxMaker.bed",
      changer: "KrimsKramsBoxMaker.changer",
      earlier: earlierBed(),
      // For everything there is.
      changed: () => {
        open.amend({});
      },
    });
    const begin = (raw: unknown): Work => {
      const work = fromStore(record(raw));
      // Work that is there and has no list stays in the colours it was shown in.
      if (raw !== undefined) {
        if ("list" in record(raw) || work.list.filaments.length === 0) return work;
        // Up to version 1.4 single designs got the list of the preferences when they were shown,
        // those of the plan did not. None of them said a material.
        const shown = (d: Design): Design => ({
          ...withFilaments(d, work.list),
          material: d.material,
        });
        const others = Object.entries(work.others).map(([kind, d]) => [kind, shown(d)] as const);
        return { ...work, design: shown(work.design), others: Object.fromEntries(others) };
      }
      const untouched = marked(work.untouched, work.design.kind, work.list.filaments.length === 0);
      return { ...work, untouched, design: withFilaments(work.design, work.list) };
    };
    const open: OpenWork<Work> = await OpenWork.start<Work>({
      ...o,
      changed: (_, by) => {
        o.changed(by);
      },
      key: WORK,
      earlier: EARLIER,
      first: () => begin(undefined),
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

  /** Whether a design that begins now has the filaments the program chose. */
  private get usual(): boolean {
    return this.work.list.filaments.length === 0;
  }
  /** Whether those of what is shown are. */
  private isListed(chosen: number | undefined): boolean {
    const { planning, editing, plan, untouched, design } = this.work;
    const item = planning ? chosen : editing;
    return item === undefined
      ? !planning && untouched.includes(design.kind)
      : plan.items[item]?.untouched === true;
  }
  /** A new part of the plan with the filaments of what is there, so that it stays in one colour. */
  likeOthers(design: Design): Pick<PlanItem, "design" | "untouched"> {
    const other = this.work.plan.items.at(-1);
    const untouched = (other ? other.untouched === true : this.usual) && {
      untouched: true as const,
    };
    return {
      design: other
        ? { ...design, ...filamentsIn(other.design) }
        : withFilaments(design, this.work.list),
      ...untouched,
    };
  }
  /** A label that was not there before stands out, in a filament of its own. */
  private labelled(design: Design, before: Design["label"], values: Partial<Design>): Design {
    const begins =
      before === "none" &&
      design.label !== "none" &&
      design.labelStyle === defaults.labelStyle &&
      values.labelStyle === undefined;
    if (!begins) return design;
    const { style, filament } = beginsIn(design, this.own.several);
    return { ...design, labelStyle: style, labelFilament: filament };
  }

  /** A design to start from, for this user. */
  private fresh(values: Partial<Design> & { kind: Kind }): Design {
    const design = toDesign({ ...unitsFor(values.kind, this.work.units), ...values });
    return this.labelled(withFilaments(design, this.work.list), "none", values);
  }

  /** Whether nobody has set anything about it but what it began with. */
  private isPlain(d: Design): boolean {
    const { kind, bedWidth, bedDepth } = d;
    const begun = toDesign({ ...{ kind, bedWidth, bedDepth }, ...filamentsIn(d) });
    return JSON.stringify({ ...d, ...unitsOf(defaults) }) === JSON.stringify(begun);
  }

  /** The same of what is shown. */
  isUntouched(chosen: number | undefined): boolean {
    const design = this.shown(chosen);
    return design === undefined || this.isPlain(design);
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
   * `grid` says who chooses the grid of its feet or clamps there from now on, and `untouched`
   * that its filaments are those the program chose, or not; without it that stays as it is
   * unless they change.
   */
  set(
    values: Partial<Design>,
    name = "",
    chosen?: number,
    grid?: "automatic" | "by the user",
    untouched?: boolean,
  ): void {
    const before = this.shown(chosen);
    if (!before) return;
    const inPlan = this.work.planning || this.work.editing !== undefined;
    const after = this.labelled(edited(before, values), before.label, values);
    let design = inPlan ? forPlan(after) : after;
    const placed = this.work.plan.items[(this.work.planning ? chosen : this.work.editing) ?? -1];
    if (inPlan && !placed?.fixed && (values.width ?? values.depth) !== undefined)
      design = widened(before, design);
    const isOther = touched(HOLDER, before, design);
    const still = untouched ?? (this.isListed(chosen) && !isOther);
    // New designs begin with what was set last.
    const { material } = design;
    const own = this.work.list;
    const last = isOther ? { ...filamentsIn(design), ...(still && asSettings([])) } : own;
    const list = (isOther || before.material !== material) && { list: { ...last, material } };
    const { plan, planning } = this.work;
    const editing = planning ? chosen : this.work.editing;
    const items =
      editing === undefined
        ? plan.items
        : plan.items.map((i, n) => {
            if (n !== editing) return i;
            // It has to be printed again.
            const { printed: _, untouched: __, fixed, ...rest } = i;
            const own = grid === undefined ? fixed : grid === "by the user";
            const item = {
              ...{ ...rest, design },
              ...(own && { fixed: true as const }),
              ...(still && { untouched: true as const }),
            };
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
    const shown = planning
      ? {}
      : { units, design, ...(design.kind !== before.kind && { others: this.kept() }) };
    this.change(
      {
        ...{ ...shown, ...list, plan: next },
        ...(editing === undefined && {
          untouched: marked(this.work.untouched, design.kind, still),
        }),
      },
      name,
    );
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
    const untouched = this.work.untouched.includes(kind);
    const name = this.work.names[kind] ?? "";
    const opened = this.work.opened.includes(kind);
    if (!last) {
      this.open(this.fresh({ kind }), { name, untouched: this.usual });
      return;
    }
    if (opened || !this.isPlain(last)) {
      this.open(last, { name, untouched, opened });
      return;
    }
    // One that is as it began begins anew, with the units of now. Only its filaments stay, if
    // somebody has chosen them.
    const fresh = this.fresh({ kind });
    const own = !untouched && last.filaments.length > 0;
    const usual = [this.work.list.material, NO_FILAMENTS.material];
    // Of work that says nothing of filaments nobody has chosen the material either.
    if (last.filaments.length === 0) usual.push(defaults.material);
    const material = usual.includes(last.material) ? fresh.material : last.material;
    this.open(
      { ...fresh, ...(own ? filamentsIn(last) : { material }) },
      { name, untouched: !own && this.usual },
    );
  }

  /**
   * Opens a single design. One from a file or a link is `opened`, and its filaments are not
   * `untouched`.
   */
  open(
    design: Design,
    o: { name: string; untouched: boolean; opened?: boolean } & Partial<
      Pick<Work, "units" | "model" | "list">
    >,
  ): void {
    const others = this.kept();
    const { name, untouched, units = this.work.units, model = this.work.model } = o;
    this.change({
      design,
      others,
      planning: false,
      editing: undefined,
      units,
      names: { ...this.work.names, [design.kind]: name },
      untouched: marked(this.work.untouched, design.kind, untouched),
      opened: marked(this.work.opened, design.kind, o.opened ?? false),
      ...(o.list && { list: o.list }),
      ...(model !== undefined && { model }),
    });
  }

  /** Opens the plan, or another one. */
  openPlan(
    plan = this.work.plan,
    name = this.work.names.plan ?? "",
    model = this.work.model,
    more: Partial<Pick<Work, "list">> = {},
  ): void {
    const others = this.kept();
    const design = this.work.editing === undefined ? this.work.design : others.bin;
    this.change({
      ...more,
      design: design ?? withFilaments(defaults, this.work.list),
      ...(!design && { untouched: marked(this.work.untouched, defaults.kind, this.usual) }),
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
    const usual = withFilaments(toDesign({ kind }), NO_FILAMENTS);
    const begun = single ? usual : this.begun({ kind }, design);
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
    const list = NO_FILAMENTS;
    const seen = (w: Work) => JSON.stringify([w.design, w.plan]);
    const usualUnits = !single || JSON.stringify(units) === JSON.stringify(unitsOf(defaults));
    const usualFilaments =
      (!single || this.isListed(undefined)) && JSON.stringify(work.list) === JSON.stringify(list);
    const same = seen(onBed(next, this.own.chosen)) === seen(work);
    if (same && usualUnits && usualFilaments && this.name === "") return false;
    if (planning) this.openPlan(emptyPlan, "", undefined, { list });
    else this.open(begun, { name: "", untouched: true, units: unitsOf(defaults), list });
    return true;
  }

  /** A bin with these settings in the place of another one in the plan. */
  private begun(values: Partial<Design> & { kind: Kind }, now: Design): Design {
    const { width, depth, customSize, outsideWidth, outsideDepth, alignment } = now;
    const place = { width, depth, customSize, outsideWidth, outsideDepth, alignment };
    // Its filaments are those of all in the drawer.
    const design = { ...toDesign(values), ...filamentsIn(now), ...place };
    return this.labelled(design, "none", values);
  }

  /** Other settings for the part that is shown; in the plan it keeps the place it takes. */
  replace(values: Partial<Design> & { kind: Kind }, chosen?: number): void {
    const now = this.shown(chosen);
    if (!now) return;
    const inPlan = this.work.planning || this.work.editing !== undefined;
    if (inPlan) this.set(this.begun(values, now), "", chosen, "automatic", this.isListed(chosen));
    else this.set(this.fresh(values), "", chosen, "automatic", this.usual);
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
    this.followTheme();
  }

  redo(): void {
    this.current.redo();
    this.followTheme();
  }

  /** Puts what is open into one filament, as one step: the part, or everything in the drawer. */
  inOneFilament(): void {
    const { planning, editing, plan, design } = this.work;
    if (!planning && editing === undefined) {
      this.change({ design: inOne(HOLDER, design) });
      return;
    }
    const items = plan.items.map((item, i) => {
      if (!planning && i !== editing) return item;
      const one = inOne(HOLDER, item.design);
      if (samePrint(one, item.design)) return item;
      // It has to be printed again.
      const { printed: _, ...rest } = item;
      return { ...rest, design: one };
    });
    this.change({
      plan: { ...plan, items },
      ...(!planning && { design: items[editing ?? -1]?.design ?? design }),
    });
  }

  settled(): Promise<void> {
    return this.current.settled();
  }

  prefer(p: Partial<Preferences>): void {
    Object.assign(this.preferences, p);
    // What an earlier version kept there stays until the work has it.
    write(PREFERENCES, { ...read(PREFERENCES), ...this.preferences });
    this.changed();
  }
}
