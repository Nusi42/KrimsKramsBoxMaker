// Bins of a free size, and the walls, ledges and scoops put into them by hand.
import assert from "node:assert/strict";
import { test } from "node:test";
import { feetOf, footprint } from "./base.ts";
import { binSize, roomOf } from "./bin.ts";
import { build } from "./build.ts";
import { openHash, toElement, toHash, type Design } from "./design.ts";
import { ELEMENT_KEYS, standing, type Element } from "./elements.ts";
import { ANCHORS } from "./fields.ts";
import type { Manifold } from "./shapes.ts";
import { design, freshShapes, part, wasm } from "./testing.ts";

const custom = (over: Partial<Design> = {}): Partial<Design> => ({
  customSize: true,
  outsideWidth: 94,
  outsideDepth: 60,
  heightUnits: 3,
  ...over,
});
const near = (a: number, b: number, by = 1e-3) => {
  assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
};
const shared = (a: Manifold, b: Manifold) => a.intersect(b).volume();

test("a bin of a free size has whole feet at the side they are aligned to", () => {
  const feet = (over: Partial<Design> = {}) => {
    const d = design(custom(over));
    const { x0, x1, y0, y1 } = footprint(d);
    return feetOf(d).map((f) =>
      [f.x0 - x0, x1 - f.x1, f.y0 - y0, y1 - f.y1].map((v) => Number(v.toFixed(3))),
    );
  };
  assert.deepEqual(feet(), [
    [0, 52.5, 0, 18.5],
    [42, 10.5, 0, 18.5],
  ]);
  assert.deepEqual(feet({ alignment: "back-right" })[0], [10.5, 42, 18.5, 0]);
  assert.deepEqual(feet({ alignment: "center" })[0], [5.25, 47.25, 9.25, 9.25]);
  // The rest behind is 18.5: enough for a foot, and the one beside is 10.5.
  assert.equal(feet({ restFeet: true }).length, 6);
  // Quarter feet fit into the rest by themselves.
  assert.equal(feet({ feet: "4" }).length, 9 * 5);
});

for (const { value: alignment } of ANCHORS)
  test(`a bin of a free size aligned to ${alignment} sits in a baseplate`, async () => {
    const s = await freshShapes();
    const p = part(s, "baseplate", { kind: "baseplate", width: 5, depth: 5 });
    for (const over of [{}, { restFeet: true }, { feet: "2" }] as const) {
      const d = custom({ alignment, ...over });
      const b = part(s, "bin", d);
      const { min, max } = b.boundingBox();
      near(max[0] - min[0], 94);
      near(max[1] - min[1], 60);
      // Its first whole foot over a cell of the plate.
      const whole = feetOf(design({ ...d, restFeet: false, feet: "1" }))[0];
      assert.ok(whole);
      const lies = b.translate([-21 + 0.25 - whole.x0, -21 + 0.25 - whole.y0, 0]);
      near(shared(lies, p), 0);
      assert.ok(shared(lies.translate([1, 0, 0]), p) > 1);
    }
  });

test("a bin smaller than a unit still has a foot", async () => {
  const s = await freshShapes();
  const b = part(s, "bin", custom({ outsideWidth: 30, outsideDepth: 25 }));
  near(b.boundingBox().min[2], 0);
  assert.equal(feetOf(design(custom({ outsideWidth: 30, outsideDepth: 25 }))).length, 1);
});

test("elements lie at the side they are aligned to and stay in the bin", () => {
  const room = roomOf(design(custom()));
  const at = (over: Partial<Element>) => standing(toElement(over), room);
  const shelf = at({ is: "ledge", align: "back", deep: 12 });
  near(shelf.y, room.y1 - 6);
  const upright = at({ align: "left", turn: 90, length: 20, thick: 2 });
  near(upright.x, room.x0 + 1);
  near(upright.y, 0);
  near(at({ align: "front-right", length: 20, thick: 2 }).x, room.x1 - 10);
  assert.equal(at({ x: 1000 }).x, room.x1);
});

test("walls, ledges and scoops take room from the bin", async () => {
  const s = await freshShapes();
  const plain = part(s, "bin", custom()).volume();
  const more = (over: Partial<Element>, d: Partial<Design> = {}) => {
    const b = part(s, "bin", custom({ elements: [toElement(over)], ...d }));
    assert.equal(b.decompose().length, 1);
    return b.volume() - plain;
  };
  // A wall across: thickness by depth by height, less the rounded edge of the floor.
  const high = 21 - 7;
  near(more({ turn: 90, length: 20, thick: 2 }), 2 * 20 * high, 60);
  assert.ok(more({ is: "ledge", align: "back" }) > 1000);
  assert.ok(more({ is: "scoop", align: "front", turn: 180, length: 30 }) > 500);
  const tall = more({ turn: 90 });
  assert.ok(more({ turn: 90, drop: 5 }) < tall);
});

test("the openings of a floor leave a wall that was put in by hand whole", async () => {
  const s = await freshShapes();
  for (const base of ["standard", "flat"] as const)
    for (const turn of [90, 60]) {
      // Between the outer walls, where of the bin only this one stands above the floor.
      const above = (floorPattern: "none" | "squares") => {
        const over = { base, floorPattern, elements: [toElement({ turn, x: 12 })] };
        const { floor } = binSize(design(over));
        const room = s.box({ x0: -38, x1: 38, y0: -38, y1: 38 }, floor + 0.01, floor + 4);
        return part(s, "bin", over).intersect(room).volume();
      };
      near(above("squares"), above("none"), 0.01);
    }
});

test("elements go down into a hollow base, and one without hold is noticed", async () => {
  const s = await freshShapes();
  for (const base of ["lite", "riser"] as const) {
    const volume = (elements: Element[]) => {
      const b = part(s, "bin", { base, elements });
      assert.equal(b.decompose().length, 1);
      return b.volume();
    };
    assert.ok(volume([toElement({ turn: 30 })]) > volume([]) + 1000);
  }
  const loose = design({ elements: [toElement({ is: "ledge", length: 20 })] });
  assert.match((await build(wasm, loose)).notes.join(), /hangs in the air/);
});

test("elements survive a link, and nonsense in one does not", () => {
  const d = design({ elements: [toElement({ is: "scoop", turn: 45, align: "front" })] });
  assert.deepEqual(openHash(toHash(d))?.design.elements, d.elements);
  const odd = toElement({ is: "castle", length: 1e9, x: "7" });
  assert.equal(odd.is, "wall");
  assert.equal(odd.length, 1000);
  assert.deepEqual(Object.keys(odd), ELEMENT_KEYS);
});
