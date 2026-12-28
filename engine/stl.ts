// STL files, written and read.

/** A triangle mesh: x, y, z per corner, three corners per triangle. */
export interface Triangles {
  positions: Float32Array;
  triangles: Uint32Array;
}

const HEADER = 80;
const RECORD = 50;

/** A binary STL of all the meshes together. */
export function writeStl(meshes: readonly Triangles[]): Uint8Array<ArrayBuffer> {
  const count = meshes.reduce((n, m) => n + m.triangles.length / 3, 0);
  const bytes = new Uint8Array(HEADER + 4 + count * RECORD);
  bytes.set(new TextEncoder().encode("KrimsKramsBoxMaker"));
  const view = new DataView(bytes.buffer);
  view.setUint32(HEADER, count, true);
  let at = HEADER + 4;
  for (const { positions, triangles } of meshes) {
    const p = (corner: number, axis: number) => positions[(triangles[corner] ?? 0) * 3 + axis] ?? 0;
    for (let t = 0; t < triangles.length; t += 3) {
      const u = [0, 1, 2].map((a) => p(t + 1, a) - p(t, a)) as [number, number, number];
      const v = [0, 1, 2].map((a) => p(t + 2, a) - p(t, a)) as [number, number, number];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(...n) || 1;
      n.forEach((x, a) => view.setFloat32(at + a * 4, x / length, true));
      for (let c = 0; c < 3; c++) {
        for (let a = 0; a < 3; a++) view.setFloat32(at + 12 + c * 12 + a * 4, p(t + c, a), true);
      }
      at += RECORD;
    }
  }
  return bytes;
}

/** Reads an STL, binary or text; corners in the same place become one. */
export function readStl(bytes: Uint8Array): Triangles {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.length >= HEADER + 4 ? view.getUint32(HEADER, true) : -1;
  const corners: number[] = [];
  // The length tells the two apart: some binary files begin with "solid" too.
  if (count >= 0 && bytes.length === HEADER + 4 + count * RECORD) {
    for (let t = 0; t < count; t++) {
      for (let i = 0; i < 9; i++)
        corners.push(view.getFloat32(HEADER + 4 + t * RECORD + 12 + i * 4, true));
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    for (const m of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
      corners.push(Number(m[1]), Number(m[2]), Number(m[3]));
    }
  }
  if (corners.length === 0 || corners.length % 9 !== 0 || !corners.every(Number.isFinite)) {
    throw new Error("This is not an STL file, or it is damaged.");
  }
  const seen = new Map<string, number>();
  const positions: number[] = [];
  const triangles: number[] = [];
  for (let i = 0; i < corners.length; i += 3) {
    const [x = 0, y = 0, z = 0] = corners.slice(i, i + 3).map(Math.fround);
    const key = `${x} ${y} ${z}`;
    let index = seen.get(key);
    if (index === undefined) {
      index = positions.length / 3;
      seen.set(key, index);
      positions.push(x, y, z);
    }
    triangles.push(index);
  }
  return { positions: new Float32Array(positions), triangles: new Uint32Array(triangles) };
}
