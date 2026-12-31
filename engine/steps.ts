// The steps from each format of a file or link to the next one. They are in here, not on the
// page, because links need them too. See docs/design-file.md for when a format changes.
import type { Step } from "../kit/work/saved.ts";

/** What a file, a link or the browser holds, before anything in it was checked. */
export const STEPS: readonly Step<Record<string, unknown>>[] = [];
