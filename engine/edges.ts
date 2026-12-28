// The lines that make a shape readable on the screen: edges with a real angle.
import type { Triangles } from "./stl.ts";

/** Two faces that turn less than about 25° look round. */
const ROUND = 0.906;

/** The ends of every sharp or open edge: x, y, z, x, y, z. */
export function sharpEdges({ positions: p, triangles: t }: Triangles): Float32Array {
  const normals = new Float32Array(t.length);
  const at = (corner: number, axis: number) => p[(t[corner] ?? 0) * 3 + axis] ?? 0;
  for (let i = 0; i < t.length; i += 3) {
    const [ux, uy, uz] = [0, 1, 2].map((a) => at(i + 1, a) - at(i, a)) as [number, number, number];
    const [vx, vy, vz] = [0, 1, 2].map((a) => at(i + 2, a) - at(i, a)) as [number, number, number];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...n) || 1;
    n.forEach((x, a) => (normals[i + a] = x / length));
  }
  const vertices = p.length / 3;
  const open = new Map<number, number>();
  const out: number[] = [];
  const draw = (a: number, b: number) => {
    for (const v of [a, b]) for (let k = 0; k < 3; k++) out.push(p[v * 3 + k] ?? 0);
  };
  for (let h = 0; h < t.length; h++) {
    const a = t[h] ?? 0;
    const b = t[h % 3 === 2 ? h - 2 : h + 1] ?? 0;
    const key = Math.min(a, b) * vertices + Math.max(a, b);
    const other = open.get(key);
    if (other === undefined) {
      open.set(key, h);
      continue;
    }
    open.delete(key);
    const [m, n] = [h - (h % 3), other - (other % 3)];
    const same = [0, 1, 2].reduce(
      (sum, k) => sum + (normals[m + k] ?? 0) * (normals[n + k] ?? 0),
      0,
    );
    if (same < ROUND) draw(a, b);
  }
  for (const h of open.values()) draw(t[h] ?? 0, t[h % 3 === 2 ? h - 2 : h + 1] ?? 0);
  return new Float32Array(out);
}
