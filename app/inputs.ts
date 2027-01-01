// One control for each type of setting: how it is typed, checked and shown.
import { type Finish } from "../kit/print/colour.ts";
import { BODY_COLOUR, SECOND_COLOUR } from "../engine/spec.ts";
import { filamentOf, MAX_FILAMENTS, PLAIN, type Design } from "../engine/design.ts";
import { ANCHORS, type Field, type Turns } from "../engine/fields.ts";
import type { Mark } from "../engine/marks.ts";
import { formatLength, lengthStep, parseLength, type LengthUnit } from "../kit/print/lengths.ts";
import {
  colourField,
  number,
  radios,
  readNumber,
  segments,
  typed,
  type Choice,
} from "../kit/ui/controls.ts";
import { afterRemoval, filamentList } from "../kit/ui/filaments.ts";
import { h } from "./dom.ts";
import { isDark } from "../kit/ui/page.ts";
import { usualList } from "./filaments.ts";
import { t } from "./lang.ts";
import { THEME } from "./state.ts";
import { GRID_KEYS } from "./plan-model.ts";
import { hasIcon, icon } from "./icons.ts";

/** Settings of any kind by their names, and the unit lengths are shown in. */
export interface Values {
  of: Readonly<Record<string, unknown>>;
  /** It is a part of the drawer plan. */
  inPlan?: boolean;
  /** Its grid follows from its place there. */
  automatic?: boolean;
  unit: LengthUnit;
}
type NumberField = Field & { type: "number" };
export interface Control {
  control: HTMLElement;
  /** Puts the value into the control. */
  fill: (v: Values) => void;
}
export type Simple = Exclude<Field, { type: "set" | "marks" | "picture" | "elements" }>;

/** In the drawer plan these settings can follow from the place, too. */
export const AUTOMATIC = { value: "auto", label: "Automatic" };
const canFollow = (key: string) => (GRID_KEYS as readonly string[]).includes(key);
const given = (key: string, v: Values) =>
  canFollow(key) && v.automatic ? AUTOMATIC.value : String(v.of[key]);

/** A coarser step with Shift. */
function stepOf(field: NumberField, unit: LengthUnit, e: KeyboardEvent): number {
  const step = field.unit === "length" ? lengthStep(field.step, unit) : field.step;
  return step * (e.shiftKey ? 10 : 1);
}

/**
 * Lengths one feels for rather than knows get a slider beside the number. It
 * goes as far as is usual, in mm; the number takes more.
 */
const SLIDERS: Record<string, number> = {
  outsideWidth: 400,
  outsideDepth: 400,
  height: 200,
  wallFloor: 5,
  cabinetWall: 6,
  drawerWall: 4,
  drawerClearance: 1,
  drawerFloor: 5,
  dividerDrop: 60,
  insertThickness: 3,
  holeSize: 60,
  holeLength: 100,
  holeDepth: 100,
  holeChamfer: 3,
  fillDrop: 60,
  cutterSink: 100,
  labelWidth: 200,
  patternDepth: 3,
  drainSize: 15,
  magnetDiameter: 12,
  magnetDepth: 6,
  screwDiameter: 6,
  screwDepth: 12,
  drawerWidth: 800,
  drawerDepth: 800,
  drawerGap: 5,
  cornerWidth: 300,
  cornerDepth: 300,
  plateFloor: 6,
  edge: 50,
  coveRadius: 30,
  mountDiameter: 6,
  stackHeight: 400,
  pitch: 100,
  unitHeight: 20,
  wall: 4,
  floor: 6,
  floorEdge: 10,
  cornerRadius: 20,
  dividerThickness: 4,
  scoopRadius: 40,
  labelDepth: 30,
  lidThickness: 6,
  gripWidth: 120,
  gripHeight: 40,
  patternCell: 30,
  patternRib: 6,
  patternBorder: 20,
  panel: 4,
  edgeHeight: 30,
  edgeCorner: 30,
  holeSpacing: 10,
  jointClearance: 0.5,
  rimPlay: 0.5,
  wallPlay: 0.5,
  lidClearance: 1,
  holeClearance: 2,
  platePlay: 0.5,
  stackGap: 0.6,
  "mark-size": 100,
  "mark-grow": 2,
};

/** Makes the controls of one list of settings. */
export class Inputs {
  /** What is shown now, to step from and to read units by. */
  shown: Values = { of: {}, unit: "mm" };
  private readonly put: (key: string, value: unknown) => void;
  private readonly putAll: (values: Record<string, unknown>, name: string) => void;
  /** Says something to the user, already in the page's language. */
  say: (text: string) => void = () => undefined;

  /** `putAll` changes several at once, which only the filaments need. */
  constructor(
    put: (key: string, value: unknown) => void,
    putAll: (values: Record<string, unknown>, name: string) => void = () => {
      throw new Error("no filaments here");
    },
  ) {
    this.put = put;
    this.putAll = putAll;
  }

  make(key: string, field: Simple, id: string): Control {
    const described = field.help === undefined ? undefined : `${id}-help`;
    switch (field.type) {
      case "bool": {
        const input = h("input", {
          type: "checkbox",
          id,
          role: "switch",
          "aria-describedby": described,
        });
        input.addEventListener("change", () => {
          this.put(key, input.checked);
        });
        return { control: input, fill: (v) => (input.checked = v.of[key] === true) };
      }
      case "choice": {
        if (field.options === ANCHORS) return this.pad(key, field, id, described);
        if (field.options.every((o) => hasIcon(`${key}-${o.value}`)))
          return this.segments(key, field, id, described);
        const own = canFollow(key) && h("option", { value: AUTOMATIC.value }, AUTOMATIC.label);
        const input = h(
          "select",
          { id, "aria-describedby": described },
          ...(own ? [own] : []),
          ...field.options.map((o) => h("option", { value: o.value }, o.label)),
        );
        input.addEventListener("change", () => {
          this.put(key, input.value);
        });
        return {
          control: input,
          fill: (v) => {
            if (own) own.hidden = own.disabled = v.inPlan !== true;
            input.value = given(key, v);
          },
        };
      }
      case "text": {
        const input = h("input", {
          type: "text",
          id,
          maxlength: field.max,
          "aria-describedby": described,
        });
        input.addEventListener("input", () => {
          this.put(key, input.value);
        });
        return {
          control: input,
          fill: (v) => {
            // Not while typing: it would move the cursor.
            if (input.value !== v.of[key]) input.value = String(v.of[key]);
          },
        };
      }
      case "lengths":
        return this.typed(id, described, {
          text: (v) =>
            (v.of[key] as readonly number[]).map((n) => formatLength(n, v.unit)).join("; "),
          read: (text) => {
            const all = text
              .split(";")
              .filter((t) => t.trim() !== "")
              .map((t) => parseLength(t, this.shown.unit));
            return all.every((n) => n !== undefined && n > 0) ? all : undefined;
          },
          put: (value) => {
            this.put(key, value);
          },
        });
      case "colour":
        return this.colour(key, id, described);
      case "colours":
        return this.filamentList(key, field, id);
      case "filament":
      case "names":
      case "finishes":
      case "spools":
        throw new Error(`${key} are entered with the filaments`);
      case "number":
        return this.number(key, field, id, described);
    }
  }

  /** The choices of a setting, with their icons where it has some. */
  private choices(key: string, field: Field & { type: "choice" }): Choice<string>[] {
    return field.options.map(({ value, label }) => {
      const name = `${key}-${value}`;
      return { value, label: t(label), ...(hasIcon(name) && { inside: icon(name) }) };
    });
  }

  /** A choice of few, each as an icon, with the name of the chosen one below. */
  private segments(
    key: string,
    field: Field & { type: "choice" },
    id: string,
    described: string | undefined,
  ): Control {
    const options = canFollow(key) ? [AUTOMATIC, ...field.options] : field.options;
    const { element, show } = segments(
      { id, label: t(field.label), described },
      this.choices(key, { ...field, options }),
      (value) => {
        this.put(key, value);
      },
    );
    const automatic = canFollow(key) && element.querySelector("label");
    return {
      control: element,
      fill: (v) => {
        if (automatic) automatic.hidden = v.inPlan !== true;
        show(given(key, v));
      },
    };
  }

  /** The sides and corners, laid out like the thing itself from above. */
  private pad(
    key: string,
    field: Field & { type: "choice" },
    id: string,
    described: string | undefined,
  ): Control {
    const all = radios(id, this.choices(key, field), (value) => {
      this.put(key, value);
    });
    return {
      control: h(
        "div",
        {
          id,
          class: "pad",
          role: "radiogroup",
          "aria-label": field.label,
          "aria-describedby": described,
        },
        ...all.map((a) => a.element),
      ),
      fill: (v) => {
        for (const a of all) a.input.checked = a.value === v.of[key];
      },
    };
  }

  /** A text box that takes a value on Enter or when left, and shows what it cannot read. */
  private typed(
    id: string,
    described: string | undefined,
    o: {
      text: (v: Values) => string;
      read: (text: string) => unknown;
      put: (value: unknown) => void;
      step?: (way: 1 | -1, e: KeyboardEvent) => void;
    },
  ): { control: HTMLInputElement; fill: Control["fill"] } {
    const { element, show } = typed({ ...o, t, id, described, text: () => o.text(this.shown) });
    return {
      control: element,
      fill: (v) => {
        this.shown = v;
        show();
      },
    };
  }

  private number(
    key: string,
    field: NumberField,
    id: string,
    described: string | undefined,
  ): Control {
    if (field.unit === "length") {
      const { element, show } = number({
        t,
        id,
        label: t(field.label),
        described,
        min: field.min,
        max: field.max,
        step: field.step,
        far: SLIDERS[id.replace(/^(field|plan|my)-/, "")],
        unit: () => this.shown.unit,
        get: () => this.shown.of[key] as number,
        put: (value) => {
          this.put(key, value);
        },
        text: (value) => formatLength(value, this.shown.unit),
        read: (text) => parseLength(text, this.shown.unit),
        by: (e) => stepOf(field, this.shown.unit, e),
      });
      return {
        control: element,
        fill: (v) => {
          this.shown = v;
          show();
        },
      };
    }
    const { zero } = field;
    const { element, show } = number({
      t,
      id,
      label: t(field.label),
      described,
      min: field.min,
      max: field.max,
      step: field.step,
      steps: {
        less: t(`${t(field.label)}: less`),
        more: t(`${t(field.label)}: more`),
        whole: field.whole === true,
      },
      get: () => this.shown.of[key] as number,
      put: (value) => {
        this.put(key, value);
      },
      by: (e) => stepOf(field, this.shown.unit, e),
      ...(zero !== undefined && {
        text: (value: number) => (value === 0 ? t(zero) : String(value)),
        read: (text: string) =>
          text.trim() === "" || text.trim() === t(zero) ? 0 : readNumber(text),
      }),
    });
    return {
      control: element,
      fill: (v) => {
        this.shown = v;
        show();
      },
    };
  }

  private colour(key: string, id: string, described: string | undefined): Control {
    const now = () => String(this.shown.of[key]);
    const { element, show } = colourField({
      t,
      id,
      described,
      names: () => ({ pick: t("Colour: pick"), text: t("Colour") }),
      now,
      none: SECOND_COLOUR,
      put: (colour) => {
        this.put(key, colour);
      },
    });
    return { control: element(), fill: show };
  }

  /** The filaments: their colours, and what the settings beside this one say of each. */
  private filamentList(key: string, field: Simple, id: string): Control {
    const beside = <T>(name: string) => (this.shown.of[name] ?? []) as readonly T[];
    const all = () =>
      beside<string>(key).map((colour, i) => ({
        colour,
        name: beside<string>("filamentNames")[i] ?? "",
        finish: beside<Finish>("filamentFinishes")[i] ?? ("matt" as const),
        spool: beside<Turns>("filamentSpools")[i] ?? PLAIN,
      }));
    type One = ReturnType<typeof all>[number];
    const put = (to: readonly One[], name: string, more: Record<string, unknown> = {}) => {
      this.putAll(
        {
          [key]: to.map((f) => f.colour),
          filamentNames: to.map((f) => f.name),
          filamentFinishes: to.map((f) => f.finish),
          filamentSpools: to.map((f) => f.spool),
          ...more,
        },
        name,
      );
    };
    const change = (i: number, to: Partial<One>, name: string) => {
      put(
        all().map((f, k) => (k === i ? { ...f, ...to } : f)),
        name,
      );
    };
    const { element, sync } = filamentList({
      id,
      label: t(field.label),
      icons: { icon },
      t,
      all,
      change: (i, to) => {
        change(i, to, `${key} ${i}`);
      },
      usual: () => {
        // All of it is in the first one then.
        const marks = beside<Mark>("marks").map((m) => ({ ...m, filament: 1, colour: "" }));
        this.putAll({ ...usualList(isDark(THEME)), marks, labelFilament: 1 }, "");
      },
      say: (text) => {
        this.say(text);
      },
      added: (colour) => {
        // What is there keeps the colours it is shown in while the list is empty.
        const before = all();
        const first = before.length === 0 ? BODY_COLOUR : colour;
        put([...before, { colour: first, name: "", finish: "matt", spool: PLAIN }], "");
      },
      remove: (i) => {
        // What was in this one is in that of the bin now.
        const design = this.shown.of as unknown as Design;
        const moved = (m: Mark): Mark => {
          const was = filamentOf(m, design);
          const now = afterRemoval(was, i, 0);
          return was === now ? m : { ...m, filament: now + 1, colour: "" };
        };
        const label = afterRemoval((design.labelFilament || 2) - 1, i, 0) + 1;
        put(all().toSpliced(i, 1), "", {
          marks: design.marks.map(moved),
          ...(label !== (design.labelFilament || 2) && { labelFilament: label }),
        });
      },
      most: MAX_FILAMENTS,
      more: undefined,
      form: () => "",
      turns: {
        of: (i) => all()[i]?.spool ?? PLAIN,
        put: (i, { colour, ...spool }: { colour?: string } & Partial<Turns>) => {
          const now = all()[i];
          if (!now) return;
          change(
            i,
            { spool: { ...now.spool, ...spool }, ...(colour && { colour }) },
            `${key} ${i} spool`,
          );
        },
      },
      finishes: {
        of: (i) => all()[i]?.finish ?? "matt",
        put: (i, finish) => {
          change(i, { finish }, "");
        },
      },
    });
    return { control: element, fill: sync };
  }
}
