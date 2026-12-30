// The setting that makes what lies under a click into the 3D view.
import type { FieldKey, Kind } from "../engine/fields.ts";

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
