// The design file, and the same envelope for the browser's storage: who wrote
// it, in which format. See docs/design-file.md for when the format changes.
import { changes, lostIn, record, toDesign, type Design } from "../engine/design.ts";
import { lostInPlan, planChanges, toPlan, type Plan } from "./plan-model.ts";
import { PROGRAM } from "../engine/program.ts";
import { STEPS } from "../engine/steps.ts";
import { saved } from "../kit/work/saved.ts";

export { PROGRAM };

type Raw = Record<string, unknown>;
/** Reads and marks what this version saves. */
const file = (version: string) =>
  saved<Raw, Opened>({
    program: PROGRAM,
    version,
    steps: STEPS,
    read: (from) => {
      const name = toName(from.name);
      if (isObject(from.plan))
        return { name, plan: toPlan(from.plan), lost: lostInPlan(from.plan) };
      if (isObject(from.design))
        return { name, design: toDesign(from.design), lost: lostIn(from.design) };
      throw new Error("This file holds no design of this program.");
    },
  });

/** What every file and the stored work begin with. `version` is the app's that wrote it. */
export const envelope = (version: string) => file(version).header();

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
 * What a file holds. Throws, in words for the user, when it is none of this program, or
 * when a newer format wrote it: guessing would lose things.
 */
export const fromFile = (raw: unknown): Opened => file("").open(raw, record(raw));
