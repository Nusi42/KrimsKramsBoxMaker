// The design file, and the same envelope for the browser's storage: who wrote
// it, in which format. See docs/design-file.md for when the format changes.
import {
  changes,
  FORMAT,
  isFormat,
  lostIn,
  record,
  toDesign,
  type Design,
} from "../engine/design.ts";
import { lostInPlan, planChanges, toPlan, type Plan } from "./plan-model.ts";
import { PROGRAM } from "../engine/program.ts";

export { PROGRAM };

/** What every file and the stored work begin with. `version` is the app's that wrote it. */
export const envelope = (version: string) => ({ program: PROGRAM, format: FORMAT, version });

/** What the user calls their work, as a file can be called. */
export const toName = (raw: unknown): string =>
  typeof raw === "string"
    ? raw
        // eslint-disable-next-line no-control-regex
        .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "")
        .replace(/^[\s.]+/, "")
        .slice(0, 60)
    : "";

/** A design or a plan as a file: only what differs from the defaults of its format. */
export const toFile = (what: { design: Design } | { plan: Plan }, version: string, name = "") => ({
  ...envelope(version),
  ...(name.trim() !== "" && { name: name.trim() }),
  ...("plan" in what ? { plan: planChanges(what.plan) } : { design: changes(what.design) }),
});

export type Opened = ({ design: Design } | { plan: Plan }) & {
  /** What was in the file and is not in the design, for the user to know. */
  lost: string[];
  /** What the user called it, or "". */
  name: string;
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
  if (!isFormat(format)) return undefined;
  if (format > FORMAT)
    throw new Error(
      `This file needs a newer version of this program, ${typeof version === "string" ? version.slice(0, 30) : "?"} or later.`,
    );
  const name = toName(from.name);
  if (isObject(from.plan)) return { name, plan: toPlan(from.plan), lost: lostInPlan(from.plan) };
  if (isObject(from.design))
    return { name, design: toDesign(from.design), lost: lostIn(from.design) };
  return undefined;
}
