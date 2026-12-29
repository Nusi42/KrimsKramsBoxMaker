// How much a print takes, roughly: a slicer knows it exactly, but only after
// the choice is made.
import { PLA_DENSITY } from "./spec.ts";

/** Two lines around everything, and this share of what is inside them. */
const SHELL = 0.9;
const INFILL = 0.15;
/** In mm³ per second: what a printer with a 0.4 nozzle lays down on average. */
const FLOW = 9;
/** To heat up, level the bed and clean the nozzle, in seconds. */
const START = 360;

/** What is laid down for a solid, in mm³: thin walls are solid, thick blocks mostly hollow. */
export function printedVolume(volume: number, surface: number): number {
  const shell = Math.min(volume, surface * SHELL);
  return shell + (volume - shell) * INFILL;
}

export interface Estimate {
  /** In g of PLA. */
  weight: number;
  /** In minutes. */
  time: number;
}
/** For so many mm³ in so many prints. */
export const estimate = (printed: number, prints = 1): Estimate => ({
  weight: (printed / 1000) * PLA_DENSITY,
  time: (printed / FLOW + prints * START) / 60,
});
