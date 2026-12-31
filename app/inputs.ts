// One control for each type of setting: how it is typed, checked and shown.
import { type Finish } from "../kit/print/colour.ts";
import { BODY_COLOUR, SECOND_COLOUR } from "../engine/spec.ts";
import { MAX_FILAMENTS } from "../engine/design.ts";
import { ANCHORS, type Field } from "../engine/fields.ts";
import { formatLength, MM_PER_INCH, parseLength, type LengthUnit } from "../engine/units.ts";
import { colourField, number, radios, segments, typed, type Choice } from "../kit/ui/controls.ts";
import { filamentList } from "../kit/ui/filaments.ts";
import { h } from "./dom.ts";
import { t } from "./lang.ts";
import { hasIcon, icon } from "./icons.ts";

/** Settings of any kind by their names, and the unit lengths are shown in. */
export interface Values {
  of: Readonly<Record<string, unknown>>;
  unit: LengthUnit;
}
type NumberField = Field & { type: "number" };
export interface Control {
  control: HTMLElement;
  /** Puts the value into the control. */
  fill: (v: Values) => void;
}
export type Simple = Exclude<Field, { type: "set" | "marks" | "picture" | "elements" }>;

/** A coarser step with Shift. */
function stepOf(field: NumberField, unit: LengthUnit, e: KeyboardEvent): number {
  const inches = field.step >= 1 ? 1 / 16 : 1 / 128;
  const step = field.unit === "length" && unit === "in" ? inches * MM_PER_INCH : field.step;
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
        const input = h(
          "select",
          { id, "aria-describedby": described },
          ...field.options.map((o) => h("option", { value: o.value }, o.label)),
        );
        input.addEventListener("change", () => {
          this.put(key, input.value);
        });
        return { control: input, fill: (v) => (input.value = String(v.of[key])) };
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
        return this.filaments(key, field, id);
      case "names":
      case "finishes":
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
    const { element, show } = segments(
      { id, label: t(field.label), described },
      this.choices(key, field),
      (value) => {
        this.put(key, value);
      },
    );
    return {
      control: element,
      fill: (v) => {
        show(String(v.of[key]));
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
    const { element, show } = typed({ ...o, id, described, text: () => o.text(this.shown) });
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
        id,
        label: t(field.label),
        described,
        min: field.min,
        max: field.max,
        step: field.step,
        far: SLIDERS[id.replace(/^(field|plan)-/, "")],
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
    const { element, show } = number({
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

  /** The colours of the filaments with their names and finishes, settings beside this one. */
  private filaments(key: string, field: Simple, id: string): Control {
    const colours = () => this.shown.of[key] as readonly string[];
    const names = () => {
      const given = this.shown.of.filamentNames as readonly string[] | undefined;
      return colours().map((_, i) => given?.[i] ?? "");
    };
    const finishes = () => {
      const given = this.shown.of.filamentFinishes as readonly Finish[] | undefined;
      return colours().map((_, i) => given?.[i] ?? "matt");
    };
    const put = (
      filaments: readonly string[],
      filamentNames: readonly string[],
      filamentFinishes: readonly Finish[],
      name: string,
    ) => {
      this.putAll({ [key]: filaments, filamentNames, filamentFinishes }, name);
    };
    const { element, sync } = filamentList({
      id,
      label: t(field.label),
      icons: { icon },
      t,
      all: () => colours().map((colour, i) => ({ colour, name: names()[i] ?? "" })),
      change: (i, { colour, name }) => {
        put(
          colour === undefined ? colours() : colours().with(i, colour),
          name === undefined ? names() : names().with(i, name),
          finishes(),
          `${key} ${i}`,
        );
      },
      add: () => {
        const all = colours();
        put([...all, all.length === 0 ? BODY_COLOUR : SECOND_COLOUR], names(), finishes(), "");
      },
      remove: (i) => {
        put(colours().toSpliced(i, 1), names().toSpliced(i, 1), finishes().toSpliced(i, 1), "");
      },
      least: 0,
      most: MAX_FILAMENTS,
      more: undefined,
      form: () => "",
      turns: undefined,
      finishes: {
        of: (i) => finishes()[i] ?? "matt",
        put: (i, to) => {
          put(colours(), names(), finishes().with(i, to), "");
        },
      },
    });
    return { control: element, fill: sync };
  }
}
