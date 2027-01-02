// How much a bin holds, as it is read beside its size.
import { MM_PER_INCH, type LengthUnit } from "../kit/print/lengths.ts";

/** US fluid ounces are 231 / 128 cubic inches. */
const MM3_PER_OUNCE = (231 / 128) * MM_PER_INCH ** 3;

/** A volume in mm³ with its unit: "212 ml", "7.2 fl oz". Small ones get a decimal. */
export function roughVolume(mm3: number, unit: LengthUnit): string {
  const n = mm3 / (unit === "mm" ? 1000 : MM3_PER_OUNCE);
  return `${Number(n.toFixed(n < 20 ? 1 : 0))}\u00a0${unit === "mm" ? "ml" : "fl\u00a0oz"}`;
}
