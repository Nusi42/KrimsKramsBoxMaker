// A cabinet with drawers that bins fit into. It prints standing on its back.
import { sockets } from "./baseplate.ts";
import { unitsAlong } from "./base.ts";
import type { Design } from "./fields.ts";
import type { Part } from "./parts.ts";
import { centred, OVER, type Box2, type Shapes, type Vec2 } from "./shapes.ts";
import { GAP, LIP_HEIGHT, SOCKET_HEIGHT } from "./spec.ts";

const DRAWER_FLOOR = 1.2;
/** Air above the tallest bin. */
const HEADROOM = 1;
const HANDLE = { width: 40, depth: 14, thickness: 3 };

export interface CabinetSize {
  /** One drawer, outside. */
  drawer: { width: number; depth: number; height: number };
  /** The cabinet, outside and without the grid on top. */
  width: number;
  depth: number;
  height: number;
}

export function cabinetSize(d: Design): CabinetSize {
  const wall = 2 * d.drawerWall + GAP;
  const drawer = {
    width: d.width * d.pitch + wall,
    depth: d.depth * d.pitch + wall,
    height: DRAWER_FLOOR + d.drawerUnits * d.unitHeight + LIP_HEIGHT + HEADROOM,
  };
  const gap = 2 * d.drawerClearance;
  return {
    drawer,
    width: drawer.width + gap + 2 * d.cabinetWall,
    depth: drawer.depth + d.drawerClearance + d.cabinetWall,
    height: d.drawers * (drawer.height + gap + d.cabinetWall) + d.cabinetWall,
  };
}

export function buildCabinet(s: Shapes, d: Design): Part[] {
  const size = cabinetSize(d);
  const units = { x: unitsAlong(d.width, d.pitch, false), y: unitsAlong(d.depth, d.pitch, false) };
  const outer = centred(size.width, size.depth);

  const room: Box2 = {
    x0: outer.x0 + d.cabinetWall,
    x1: outer.x1 - d.cabinetWall,
    y0: outer.y0 - 1,
    y1: outer.y1 - d.cabinetWall,
  };
  const high = size.drawer.height + 2 * d.drawerClearance;
  const rooms = Array.from({ length: d.drawers }, (_, i) => {
    const z = d.cabinetWall + i * (high + d.cabinetWall);
    return s.box(room, z, z + high);
  });
  let shell = s.cut(s.slab(outer, 1, 0, size.height), rooms);
  if (d.cabinetTop) {
    const top = s.slab(outer, 1, size.height - OVER, size.height + SOCKET_HEIGHT);
    shell = shell.add(s.cut(top, sockets(s, units.x, units.y, size.height)));
  }

  const box = centred(size.drawer.width, size.drawer.depth);
  const inside = centred(
    size.drawer.width - 2 * d.drawerWall,
    size.drawer.depth - 2 * d.drawerWall,
  );
  let drawer = s.cut(s.slab(box, 1, 0, size.drawer.height), [
    s.box(inside, DRAWER_FLOOR, size.drawer.height + 1),
  ]);
  if (d.drawerGrid) {
    const grid = s.box(
      { x0: inside.x0 - OVER, x1: inside.x1 + OVER, y0: inside.y0 - OVER, y1: inside.y1 + OVER },
      DRAWER_FLOOR - OVER,
      DRAWER_FLOOR + SOCKET_HEIGHT,
    );
    drawer = drawer.add(s.cut(grid, sockets(s, units.x, units.y, DRAWER_FLOOR)));
  }
  drawer = drawer.add(
    handle(s, box.y0, Math.min(HANDLE.width, size.drawer.width * 0.6), size.drawer.height),
  );

  return [
    // On its back: no shelf hangs in the air.
    { name: "cabinet", solid: shell.rotate([-90, 0, 0]) },
    ...Array.from({ length: d.drawers }, (_, i) => ({ name: `drawer-${i + 1}`, solid: drawer })),
  ];
}

/** A ledge to pull at, held up by a slope that prints without supports. */
function handle(s: Shapes, front: number, width: number, height: number) {
  const top = Math.min(height, HANDLE.depth + HANDLE.thickness + (height - HANDLE.depth) / 2);
  const deep = Math.min(HANDLE.depth, top - HANDLE.thickness);
  const profile: Vec2[] = [
    [-OVER, top],
    [deep, top],
    [deep, top - HANDLE.thickness],
    [-OVER, top - HANDLE.thickness - deep - OVER],
  ];
  // "back" faces away from the drawer: the profile grows towards -y.
  return s.along("back", front, -width / 2, width / 2, profile);
}
