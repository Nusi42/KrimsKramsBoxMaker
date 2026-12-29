// What a click into the 3D view means: the place of a ray on the parts, and
// the setting that makes what lies there.
import type { FieldKey, Kind } from "../engine/fields.ts";
import type { PartMesh } from "../engine/build.ts";
import type { Vec3 } from "../engine/regions.ts";

export interface Target {
  key: FieldKey;
  /** Which text, picture or element it is. */
  item?: number;
  /** The name of a wall or cell in a drawing. */
  piece?: string;
}

const EDGES = {
  front: "edgeFront",
  back: "edgeBack",
  left: "edgeLeft",
  right: "edgeRight",
} as const;

/** Where a place belongs that has no name of its own, by its part. */
function byPart(kind: Kind, part: string): FieldKey {
  if (kind === "walls") return part.startsWith("floor") ? "floorStyle" : "wallPlay";
  if (kind === "baseplate") return part.startsWith("baseplate") ? "edgeFront" : "joints";
  if (/(^|-)label-plate/.test(part)) return "label";
  if (/(^|-)lid/.test(part)) return "lid";
  if (/(^|-)divider/.test(part)) return "insertSlots";
  if (part.startsWith("cabinet")) return "cabinetWall";
  return "interior";
}

/** The setting for a region of engine/regions.ts, or for the part around it. */
export function targetOf(kind: Kind, part: string, region: string | undefined): Target {
  const [what, which = ""] = region?.split(":") ?? [];
  switch (what) {
    case "mark":
      return { key: "marks", item: Number(which) };
    case "element":
      return { key: "elements", item: Number(which) };
    case "divider":
      return { key: "openWalls", piece: which };
    case "stretch":
      return { key: "wallsTurned", piece: which };
    case "floor":
      return { key: "floorsOut", piece: which };
    case "cell":
      return { key: "plateCells", piece: which };
    case "wall":
      return { key: kind === "cabinet" ? "drawerWall" : "wall" };
    case "label":
    case "scoop":
    case "handle":
    case "lip":
      return { key: what };
    case "edge":
      return { key: EDGES[which as keyof typeof EDGES] };
    case "feet":
      return { key: "base" };
    default:
      return { key: byPart(kind, part) };
  }
}

/** How far along the ray it meets a box; Infinity when it does not. */
function meetsBox(from: Vec3, way: Vec3, min: Vec3, max: Vec3): number {
  let [near, far] = [0, Infinity];
  for (const a of [0, 1, 2] as const) {
    const [p, q] = [(min[a] - from[a]) / way[a], (max[a] - from[a]) / way[a]];
    // A ray along a side of the box divides by nothing: then only where it starts counts.
    if (Number.isNaN(p) || Number.isNaN(q)) continue;
    near = Math.max(near, Math.min(p, q));
    far = Math.min(far, Math.max(p, q));
  }
  return near <= far ? near : Infinity;
}

type Solid = Pick<PartMesh, "positions" | "triangles" | "min" | "max">;

/** The first face a ray meets: its part and the place on it. */
export function firstHit(
  parts: readonly Solid[],
  from: Vec3,
  way: Vec3,
): { part: number; place: Vec3 } | undefined {
  let best = Infinity;
  let part = -1;
  const [dx, dy, dz] = way;
  parts.forEach(({ positions, triangles, min, max }, index) => {
    if (meetsBox(from, way, min, max) >= best) return;
    for (let i = 0; i < triangles.length; i += 3) {
      const a = (triangles[i] ?? 0) * 3;
      const b = (triangles[i + 1] ?? 0) * 3;
      const c = (triangles[i + 2] ?? 0) * 3;
      const [ax, ay, az] = [positions[a] ?? 0, positions[a + 1] ?? 0, positions[a + 2] ?? 0];
      const ux = (positions[b] ?? 0) - ax;
      const uy = (positions[b + 1] ?? 0) - ay;
      const uz = (positions[b + 2] ?? 0) - az;
      const vx = (positions[c] ?? 0) - ax;
      const vy = (positions[c + 1] ?? 0) - ay;
      const vz = (positions[c + 2] ?? 0) - az;
      const px = dy * vz - dz * vy;
      const py = dz * vx - dx * vz;
      const pz = dx * vy - dy * vx;
      const det = ux * px + uy * py + uz * pz;
      if (Math.abs(det) < 1e-12) continue;
      const [sx, sy, sz] = [from[0] - ax, from[1] - ay, from[2] - az];
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy;
      const qy = sz * ux - sx * uz;
      const qz = sx * uy - sy * ux;
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (vx * qx + vy * qy + vz * qz) / det;
      if (t > 0 && t < best) [best, part] = [t, index];
    }
  });
  if (part < 0) return undefined;
  return { part, place: [from[0] + dx * best, from[1] + dy * best, from[2] + dz * best] };
}
