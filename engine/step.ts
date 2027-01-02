// STEP files for CAD programs: closed solids with flat faces. Triangles in one
// plane become one face, so a wall is a wall and not a net; what is round
// stays made of narrow flat strips.
import type { PartMesh } from "./build.ts";
import { areaVector, type Triangles } from "../kit/print/stl.ts";

type Vec = [number, number, number];

/** Corners within this distance in mm of a face's plane belong to it. */
const FLAT = 5e-4;
/** And their triangles look the same way, to this cosine. */
const SAME_WAY = 0.99999;

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface Face {
  normal: Vec;
  /** Rows of corners: the outline first, then the holes. */
  loops: number[][];
}

/** The flat faces of a closed mesh. */
export function flatFaces(mesh: Triangles): Face[] {
  const t = mesh.triangles;
  const count = t.length / 3;
  const at = (v: number): Vec => [
    mesh.positions[v * 3] ?? 0,
    mesh.positions[v * 3 + 1] ?? 0,
    mesh.positions[v * 3 + 2] ?? 0,
  ];
  const corner = (h: number) => t[h] ?? 0;
  const next = (h: number) => (h % 3 === 2 ? h - 2 : h + 1);
  const vertices = mesh.positions.length / 3;
  // Half-edge h runs from its corner to the next one; its twin runs back.
  const byEdge = new Map<number, number>();
  for (let h = 0; h < t.length; h++) byEdge.set(corner(h) * vertices + corner(next(h)), h);
  const twin = (h: number) => byEdge.get(corner(next(h)) * vertices + corner(h)) ?? -1;

  const areas = Array.from({ length: count }, (_, i) => areaVector(mesh, i * 3));
  const size = (i: number) => Math.hypot(...(areas[i] ?? [0, 0, 0]));
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => size(b) - size(a));
  const group = new Int32Array(count).fill(-1);
  const faces: Face[] = [];
  for (const seed of order) {
    if (group[seed] !== -1) continue;
    const id = faces.length;
    const normal = unit(areas[seed] ?? [0, 0, 1]);
    const level = dot(normal, at(corner(seed * 3)));
    const members = [seed];
    group[seed] = id;
    for (const tri of members) {
      for (let h = tri * 3; h < tri * 3 + 3; h++) {
        const other = Math.floor(twin(h) / 3);
        if (other < 0 || group[other] !== -1) continue;
        const flat = [0, 1, 2].every(
          (c) => Math.abs(dot(normal, at(corner(other * 3 + c))) - level) < FLAT,
        );
        // A sliver has no direction worth asking for.
        const sameWay = size(other) < 1e-4 || dot(unit(areas[other] ?? normal), normal) > SAME_WAY;
        if (!flat || !sameWay) continue;
        group[other] = id;
        members.push(other);
      }
    }
    // The border: from every half-edge without a neighbour in the group, turn
    // around its end corner to the next one.
    const inGroup = (h: number) => h >= 0 && group[Math.floor(h / 3)] === id;
    const border = new Set(
      members
        .flatMap((tri) => [tri * 3, tri * 3 + 1, tri * 3 + 2])
        .filter((h) => !inGroup(twin(h))),
    );
    const loops: number[][] = [];
    for (const start of border) {
      const loop: number[] = [];
      let h = start;
      do {
        loop.push(corner(h));
        border.delete(h);
        h = next(h);
        while (inGroup(twin(h))) h = next(twin(h));
      } while (h !== start && loop.length <= t.length);
      loops.push(loop);
    }
    const turn = (loop: number[]) =>
      dot(
        normal,
        loop.reduce<Vec>(
          (sum, v, i) => {
            const c = cross(at(v), at(loop[(i + 1) % loop.length] ?? v));
            return [sum[0] + c[0], sum[1] + c[1], sum[2] + c[2]];
          },
          [0, 0, 0],
        ),
      );
    loops.sort((a, b) => turn(b) - turn(a));
    faces.push({ normal, loops });
  }
  return faces;
}

const real = (n: number) => {
  const s = String(Number(n.toFixed(6)));
  return s.includes("e") ? "0." : s.includes(".") ? s : `${s}.`;
};
const triple = (v: Vec) => `(${v.map(real).join(",")})`;
/** A name as STEP takes it: plain ASCII, quotes doubled. */
const hex = (n: number, digits: number) => n.toString(16).toUpperCase().padStart(digits, "0");
/** A text as STEP has it: in ASCII, all other letters by their numbers. */
const label = (text: string) =>
  `'${[...text]
    .map((c) => {
      const code = c.codePointAt(0) ?? 0;
      if (c === "'") return "''";
      if (c === "\\") return "\\\\";
      if (code >= 0x20 && code <= 0x7e) return c;
      return code <= 0xffff ? `\\X2\\${hex(code, 4)}\\X0\\` : `\\X4\\${hex(code, 8)}\\X0\\`;
    })
    .join("")}'`;

export function writeStep(parts: readonly PartMesh[], title: string): Uint8Array<ArrayBuffer> {
  const lines: string[] = [];
  const add = (text: string) => {
    lines.push(`#${lines.length + 1}=${text};`);
    return `#${lines.length}`;
  };
  const app = add("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const mechanical = add(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const design = add(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const mm = add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
  const rad = add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
  const sr = add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const near = add(
    `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-3),${mm},'distance_accuracy_value','')`,
  );
  const space = add(
    `(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${near}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr}))REPRESENTATION_CONTEXT('',''))`,
  );
  const axis = (at: Vec, z: Vec, x: Vec) => {
    const p = add(`CARTESIAN_POINT('',${triple(at)})`);
    const dz = add(`DIRECTION('',${triple(z)})`);
    const dx = add(`DIRECTION('',${triple(x)})`);
    return add(`AXIS2_PLACEMENT_3D('',${p},${dz},${dx})`);
  };
  const origin = axis([0, 0, 0], [0, 0, 1], [1, 0, 0]);

  for (const part of parts) {
    const at = (v: number): Vec => [
      part.positions[v * 3] ?? 0,
      part.positions[v * 3 + 1] ?? 0,
      part.positions[v * 3 + 2] ?? 0,
    ];
    const points = new Map<number, { point: string; vertex: string }>();
    const vertexOf = (v: number) => {
      let known = points.get(v);
      if (!known) {
        const point = add(`CARTESIAN_POINT('',${triple(at(v))})`);
        known = { point, vertex: add(`VERTEX_POINT('',${point})`) };
        points.set(v, known);
      }
      return known;
    };
    const edges = new Map<string, string>();
    const edgeOf = (a: number, b: number) => {
      const [from, to] = a < b ? [a, b] : [b, a];
      const key = `${from} ${to}`;
      let curve = edges.get(key);
      if (!curve) {
        const start = vertexOf(from);
        const end = vertexOf(to);
        const way = sub(at(to), at(from));
        const direction = add(`DIRECTION('',${triple(unit(way))})`);
        const vector = add(`VECTOR('',${direction},1.)`);
        const line = add(`LINE('',${start.point},${vector})`);
        curve = add(`EDGE_CURVE('',${start.vertex},${end.vertex},${line},.T.)`);
        edges.set(key, curve);
      }
      return add(`ORIENTED_EDGE('',*,*,${curve},${a < b ? ".T." : ".F."})`);
    };
    const faces = flatFaces(part).map(({ normal, loops }) => {
      const bounds = loops.map((loop, i) => {
        const oriented = loop.map((v, j) => edgeOf(v, loop[(j + 1) % loop.length] ?? v));
        const edgeLoop = add(`EDGE_LOOP('',(${oriented.join(",")}))`);
        return add(`${i === 0 ? "FACE_OUTER_BOUND" : "FACE_BOUND"}('',${edgeLoop},.T.)`);
      });
      const [a = 0, b = 0] = loops[0] ?? [];
      const along = unit(sub(at(b), at(a)));
      // Exactly square to the normal, whatever rounding did to the corners.
      const lean = dot(along, normal);
      const x = unit([
        along[0] - lean * normal[0],
        along[1] - lean * normal[1],
        along[2] - lean * normal[2],
      ]);
      const plane = add(`PLANE('',${axis(at(a), normal, x)})`);
      return add(`ADVANCED_FACE('',(${bounds.join(",")}),${plane},.T.)`);
    });
    const shell = add(`CLOSED_SHELL('',(${faces.join(",")}))`);
    const solid = add(`MANIFOLD_SOLID_BREP(${label(part.name)},${shell})`);
    const shape = add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${origin},${solid}),${space})`);
    const product = add(`PRODUCT(${label(part.name)},${label(part.name)},'',(${mechanical}))`);
    add(`PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(${product}))`);
    const formation = add(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
    const definition = add(`PRODUCT_DEFINITION('design','',${formation},${design})`);
    const defined = add(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
    add(`SHAPE_DEFINITION_REPRESENTATION(${defined},${shape})`);
  }
  const head = [
    "ISO-10303-21;",
    "HEADER;",
    `FILE_DESCRIPTION((${label(title)}),'2;1');`,
    `FILE_NAME(${label(`${title}.step`)},'1970-01-01T00:00:00',(''),(''),'KrimsKramsBoxMaker','KrimsKramsBoxMaker','');`,
    "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
    "ENDSEC;",
    "DATA;",
  ];
  return new TextEncoder().encode(
    [...head, ...lines, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n"),
  );
}
