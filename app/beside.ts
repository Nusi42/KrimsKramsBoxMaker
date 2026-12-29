// Where something may lie while the keyboard of a phone covers part of the page.

interface Around {
  top: number;
  bottom: number;
}
/**
 * Where a figure lies on a phone while the keyboard covers part of the page: at the top of
 * what is left to see, or at its bottom when the row in use is at the top.
 */
export function besideKeyboard(seen: Around, row: Around, high: number): number {
  const edge = 6;
  const above = seen.top + edge;
  return row.top < above + high + edge ? Math.max(above, seen.bottom - high - edge) : above;
}
