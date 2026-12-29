// The design file, and the same envelope for the browser's storage: who wrote
// it, in which format. See docs/design-file.md for when the format changes.
import { changes, FORMAT, lostIn, record, toDesign, type Design } from "../engine/design.ts";
import { lostInPlan, planChanges, toPlan, type Plan } from "./plan-model.ts";

export const PROGRAM = "KrimsKramsBoxMaker";

/** What every file and the stored work begin with. `version` is the app's that wrote it. */
export const envelope = (version: string) => ({ program: PROGRAM, format: FORMAT, version });

/** A design or a plan as a file: only what differs from the defaults of its format. */
export const toFile = (what: { design: Design } | { plan: Plan }, version: string) => ({
  ...envelope(version),
  ...("plan" in what ? { plan: planChanges(what.plan) } : { design: changes(what.design) }),
});

export type Opened = ({ design: Design } | { plan: Plan }) & {
  /** What was in the file and is not in the design, for the user to know. */
  lost: string[];
};

const isObject = (raw: unknown) => typeof raw === "object" && raw !== null && !Array.isArray(raw);

/**
 * What a file holds; undefined when it is none of this program. Throws, in
 * words for the user, when a newer format wrote it: guessing would lose things.
 *
 * Migrations go here and into `openHash`, on the raw data, before `toDesign`
 * and `toPlan` see it: from `format` up to `FORMAT`, step by step.
 */
export function fromFile(raw: unknown): Opened | undefined {
  const from = record(raw);
  const { format, version } = from;
  if (from.program !== PROGRAM) return undefined;
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) return undefined;
  if (format > FORMAT)
    throw new Error(
      `This file needs a newer version of this program, ${typeof version === "string" ? version.slice(0, 30) : "?"} or later.`,
    );
  if (isObject(from.plan)) return { plan: toPlan(from.plan), lost: lostInPlan(from.plan) };
  if (isObject(from.design)) return { design: toDesign(from.design), lost: lostIn(from.design) };
  return undefined;
}
