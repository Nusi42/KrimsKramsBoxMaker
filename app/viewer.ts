// Shows the parts: WebGL 2, drawn only when something changed.
import { regionAt, type Region } from "../engine/regions.ts";
import { rgbOf } from "../kit/print/colour.ts";
import { gestures, usualDrag, type Place } from "../kit/view/gestures.ts";
import { program, survivesLoss } from "../kit/view/program.ts";
import { h } from "./dom.ts";
import { firstHit } from "./pick.ts";
import type { Preview } from "./worker.ts";

const VERTEX = `#version 300 es
uniform mat4 view; uniform float nearer;
in vec3 at; out vec3 place;
void main() { place = at; gl_Position = view * vec4(at, 1.0); gl_Position.z -= nearer; }`;
// The face's direction comes from its slope on the screen: no normals to send.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 colour; uniform vec3 eye; uniform bool lit;
// What the pointer is on: how much of the other colour, and the box it is within.
uniform float glow; uniform vec3 glowing; uniform bool boxed; uniform vec3 middle; uniform mat3 box;
in vec3 place; out vec4 pixel;
void main() {
  if (!lit) { pixel = vec4(colour, 1.0); return; }
  vec3 n = normalize(cross(dFdx(place), dFdy(place)));
  vec3 v = normalize(eye - place);
  float key = max(dot(n, normalize(vec3(-0.35, -0.55, 0.9))), 0.0);
  float head = max(dot(n, v), 0.0);
  vec3 q = abs((place - middle) * box);
  bool on = !boxed || max(q.x, max(q.y, q.z)) <= 1.0;
  vec3 own = mix(colour, glowing, on ? glow : 0.0);
  pixel = vec4(own * (0.34 + 0.46 * key + 0.28 * head), 1.0);
}`;

type Mat = number[];
type V3 = [number, number, number];

const multiply = (a: Mat, b: Mat): Mat =>
  Array.from({ length: 16 }, (_, i) => {
    const row = i % 4;
    const col = i - row;
    return [0, 1, 2, 3].reduce((sum, k) => sum + (a[row + k * 4] ?? 0) * (b[col + k] ?? 0), 0);
  });

const FIELD_OF_VIEW = 32 * (Math.PI / 180);
/** Looking from the front right, from above. */
const HOME = { turn: -0.55, tilt: 0.62 };
export const DIRECTIONS = {
  home: HOME,
  front: { turn: 0, tilt: 0 },
  top: { turn: 0, tilt: Math.PI / 2 },
  below: { turn: 0, tilt: -Math.PI / 2 },
} as const;

interface Batch {
  array: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  count: number;
}
interface Drawn {
  faces: Batch;
  lines: Batch;
  /** Its filament's colour, or the name of the page's own for it. */
  colour: string;
}

/** A place on a part, and what it belongs to there. */
export interface Hit {
  part: number;
  region?: Region;
}
/** What is highlighted: whole parts, or what of them lies in a region. */
export interface Aim {
  parts: readonly number[];
  region?: Region;
  title: string;
}

export class Viewer {
  /** What the pointer would choose at a place, and what happens when it does. */
  aimAt: (hit: Hit) => Aim | undefined = () => undefined;
  choose: (hit: Hit, by: { touch: boolean }) => void = () => undefined;
  /** Writes a length in mm the way the user reads it; without it no sizes are shown. */
  measure: ((mm: number) => string) | undefined;
  /** Parts that are chosen already. */
  private chosen: readonly number[] = [];
  private aim: Aim | undefined;
  private pointer: Place | undefined;
  private parts: Preview["parts"] = [];
  private low: V3 = [0, 0, 0];
  private high: V3 = [0, 0, 0];
  private sizes: Batch | undefined;
  /** Width, depth and height, written beside their lines. */
  private readonly labels = [0, 1, 2].map(() =>
    h("span", { class: "size", "aria-hidden": "true" }),
  );
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  /** What is shown, to make it again when the graphics card was away. */
  private shown: { preview: Preview; pitch: number } | undefined;
  private drawn: Drawn[] = [];
  private floor: Batch | undefined;
  private turn = HOME.turn;
  private tilt = HOME.tilt;
  private zoom = 1;
  private pan: V3 = [0, 0, 0];
  private middle: V3 = [0, 0, 0];
  private radius = 50;
  private queued = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
    if (!gl)
      throw new Error(
        "This browser cannot show 3D (WebGL 2 is missing). Saving files still works.",
      );
    this.gl = gl;
    const make = () => program(gl, VERTEX, FRAGMENT, ["at"]);
    this.program = make();
    survivesLoss(canvas, () => {
      this.program = make();
      this.drawn = [];
      this.floor = this.sizes = undefined;
      if (this.shown) this.show(this.shown.preview, this.shown.pitch);
    });
    canvas.after(...this.labels);
    this.listen();
    new ResizeObserver(() => {
      this.draw();
    }).observe(canvas);
  }

  private batch(points: Float32Array, index?: Uint32Array): Batch {
    const { gl } = this;
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const buffers = [gl.createBuffer()];
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0] ?? null);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (index) {
      const buffer = gl.createBuffer();
      buffers.push(buffer);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    return { array, buffers, count: index ? index.length : points.length / 3 };
  }

  private drop(b: Batch): void {
    this.gl.deleteVertexArray(b.array);
    for (const buffer of b.buffers) this.gl.deleteBuffer(buffer);
  }

  show(preview: Preview, pitch: number): void {
    const { parts, edges } = preview;
    this.shown = { preview, pitch };
    for (const d of this.drawn) {
      this.drop(d.faces);
      this.drop(d.lines);
    }
    this.drawn = parts.map((p, i) => ({
      faces: this.batch(p.positions, p.triangles),
      lines: this.batch(edges[i] ?? new Float32Array()),
      colour: p.colour ?? (p.inPlace ? "--part-second" : "--part"),
    }));
    this.parts = parts;
    this.chosen = this.chosen.filter((i) => i < parts.length);
    this.aim = undefined;
    const least = (a: number) => Math.min(...parts.map((p) => p.min[a] ?? 0));
    const most = (a: number) => Math.max(...parts.map((p) => p.max[a] ?? 0));
    const size = [0, 1, 2].map((a) => most(a) - least(a));
    const first = parts[0];
    // Of parts beside each other, the first one is measured.
    this.low = preview.loose && first ? first.min : ([0, 1, 2].map(least) as V3);
    this.high = preview.loose && first ? first.max : ([0, 1, 2].map(most) as V3);
    this.middle = [0, 1, 2].map((a) => (most(a) + least(a)) / 2) as V3;
    this.radius = Math.max(20, Math.hypot(...size) / 2);
    if (this.floor) this.drop(this.floor);
    this.floor = this.batch(grid(Math.max(size[0] ?? 0, size[1] ?? 0) / 2, pitch));
    this.draw();
  }

  /** Highlights parts for as long as they are chosen. */
  mark(parts: readonly number[]): void {
    if (parts.join() === this.chosen.join()) return;
    this.chosen = parts;
    this.draw();
  }

  /** What lies under a point of the screen. */
  private under(p: Place): Hit | undefined {
    const { canvas } = this;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const reach = Math.tan(FIELD_OF_VIEW / 2);
    const u = (((p.x - left) / width) * 2 - 1) * reach * (width / height);
    const v = (1 - ((p.y - top) / height) * 2) * reach;
    const [right, up, back] = this.axes();
    const way = back.map((b, i) => (right[i] ?? 0) * u + (up[i] ?? 0) * v - b) as V3;
    const hit = firstHit(this.parts, this.eye(), way);
    if (!hit) return undefined;
    const region = regionAt(this.parts[hit.part]?.regions ?? [], hit.place);
    return { part: hit.part, ...(region && { region }) };
  }

  /** Highlights what the pointer is on, once before the next frame. */
  private follow(): void {
    const { pointer, canvas } = this;
    this.pointer = undefined;
    if (!pointer) return;
    const hit = this.under(pointer);
    this.aim = hit && this.aimAt(hit);
    canvas.title = this.aim?.title ?? "";
    canvas.classList.toggle("aimed", this.aim !== undefined);
  }

  look(direction: keyof typeof DIRECTIONS): void {
    ({ turn: this.turn, tilt: this.tilt } = DIRECTIONS[direction]);
    this.zoom = 1;
    this.pan = [0, 0, 0];
    this.draw();
  }

  /** Draws once before the next frame, however often it is asked. */
  draw(): void {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => {
      this.queued = false;
      this.follow();
      this.paint();
    });
  }

  private get distance(): number {
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    return (this.radius * 1.12) / Math.sin(FIELD_OF_VIEW / 2) / Math.min(1, aspect) / this.zoom;
  }

  private get target(): V3 {
    return this.middle.map((m, i) => m + (this.pan[i] ?? 0)) as V3;
  }

  private eye(): V3 {
    const [, , back] = this.axes();
    const far = this.distance;
    return this.target.map((t, i) => t + (back[i] ?? 0) * far) as V3;
  }

  /** The lines beside the parts that say how large they are, on the sides nearest to the eye. */
  private rulers(eye: V3): [V3, V3][] {
    const { low, high } = this;
    const [x, y] = [0, 1].map((a) =>
      (eye[a] ?? 0) < (this.middle[a] ?? 0)
        ? { at: low[a] ?? 0, way: -1 }
        : { at: high[a] ?? 0, way: 1 },
    ) as [{ at: number; way: number }, { at: number; way: number }];
    const off = this.radius * 0.09;
    const other = x.way < 0 ? high[0] + off : low[0] - off;
    const front = y.at + y.way * off;
    const side = x.at + x.way * off;
    return [
      [
        [low[0], front, low[2]],
        [high[0], front, low[2]],
      ],
      [
        [side, low[1], low[2]],
        [side, high[1], low[2]],
      ],
      [
        [other, y.at, low[2]],
        [other, y.at, high[2]],
      ],
    ];
  }

  /** Draws them, each with a stroke at its ends, and puts their labels beside them. */
  private paintSizes(eye: V3, seen: Mat, measure: (mm: number) => string): void {
    const { gl, canvas } = this;
    const tick = this.radius * 0.025;
    const lines = this.rulers(eye);
    const points = lines.flatMap(([from, to], i) => {
      const across: V3 = i === 0 ? [0, tick, 0] : [tick, 0, 0];
      const ends = [from, to].flatMap((p) =>
        [-1, 1].flatMap((s) => p.map((n, a) => n + s * (across[a] ?? 0))),
      );
      return [...from, ...to, ...ends];
    });
    if (this.sizes) this.drop(this.sizes);
    this.sizes = this.batch(new Float32Array(points));
    gl.bindVertexArray(this.sizes.array);
    gl.drawArrays(gl.LINES, 0, this.sizes.count);
    const onScreen = (p: V3): [number, number] => {
      const at = (row: number) =>
        [...p, 1].reduce((sum, n, i) => sum + n * (seen[row + i * 4] ?? 0), 0);
      const w = at(3);
      return [
        ((at(0) / w + 1) / 2) * canvas.clientWidth,
        ((1 - at(1) / w) / 2) * canvas.clientHeight,
      ];
    };
    lines.forEach(([from, to], i) => {
      const label = this.labels[i];
      if (!label) return;
      const [a, b] = [onScreen(from), onScreen(to)];
      // Seen from its end a line has no room for what it says.
      label.hidden = this.parts.length === 0 || Math.hypot(a[0] - b[0], a[1] - b[1]) < 26;
      label.textContent = measure((this.high[i] ?? 0) - (this.low[i] ?? 0));
      label.style.left = `${(a[0] + b[0]) / 2}px`;
      label.style.top = `${(a[1] + b[1]) / 2}px`;
    });
  }

  /** Right, up and back of the camera in the world. */
  private axes(): [V3, V3, V3] {
    const [st, ct] = [Math.sin(this.turn), Math.cos(this.turn)];
    const [sl, cl] = [Math.sin(this.tilt), Math.cos(this.tilt)];
    return [
      [ct, st, 0],
      [-st * sl, ct * sl, cl],
      [st * cl, -ct * cl, sl],
    ];
  }

  private paint(): void {
    const { gl, canvas } = this;
    const ratio = Math.min(devicePixelRatio, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (width === 0 || height === 0) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);

    const [right, up, back] = this.axes();
    const far = this.distance;
    const eye = this.eye();
    const away = (axis: V3) => -axis.reduce((sum, a, i) => sum + a * (eye[i] ?? 0), 0);
    const camera = [right, up, back];
    const view: Mat = [0, 1, 2].flatMap((c) => [...camera.map((a) => a[c] ?? 0), 0]);
    view.push(...camera.map(away), 1);
    const near = Math.max(1, far - this.radius * 4);
    const end = far + this.radius * 6;
    const f = 1 / Math.tan(FIELD_OF_VIEW / 2);
    const lens = [
      (f * height) / width,
      0,
      0,
      0,
      0,
      f,
      0,
      0,
      0,
      0,
      (end + near) / (near - end),
      -1,
      0,
      0,
      (2 * end * near) / (near - end),
      0,
    ];

    gl.useProgram(this.program);
    const at = (name: string) => gl.getUniformLocation(this.program, name);
    const seen = multiply(lens, view);
    gl.uniformMatrix4fv(at("view"), false, seen);
    gl.uniform3fv(at("eye"), eye);
    const style = getComputedStyle(canvas);
    const colour = (name: string) => {
      gl.uniform3fv(at("colour"), rgb(style.getPropertyValue(name)));
    };
    // Lines are drawn nearer by about the size of a pixel where they are: enough
    // to lie on their faces, too little to show through a thin wall.
    const nearer = (0.0009 * 2 * end * near) / (end - near);
    const lit = (on: boolean) => {
      gl.uniform1i(at("lit"), on ? 1 : 0);
      gl.uniform1f(at("nearer"), on ? 0 : nearer);
    };
    lit(true);
    gl.uniform3fv(at("glowing"), rgb(style.getPropertyValue("--part-glow")));
    const { aim } = this;
    if (aim?.region) {
      const { middle, half } = aim.region;
      gl.uniform3fv(at("middle"), [...middle]);
      // Its sides become 1: each half divided by its length twice.
      gl.uniformMatrix3fv(
        at("box"),
        false,
        half.flatMap((side) => {
          const long = side.reduce((sum, n) => sum + n * n, 0);
          return side.map((n) => n / long);
        }),
      );
    }
    for (const [i, d] of this.drawn.entries()) {
      const aimed = aim?.parts.includes(i) === true;
      gl.uniform1i(at("boxed"), aimed && aim.region ? 1 : 0);
      gl.uniform1f(at("glow"), aimed ? 0.7 : this.chosen.includes(i) ? 0.45 : 0);
      if (d.colour.startsWith("--")) colour(d.colour);
      else gl.uniform3fv(at("colour"), rgb(d.colour));
      gl.bindVertexArray(d.faces.array);
      gl.drawElements(gl.TRIANGLES, d.faces.count, gl.UNSIGNED_INT, 0);
    }
    lit(false);
    colour("--part-edge");
    for (const d of this.drawn) {
      gl.bindVertexArray(d.lines.array);
      gl.drawArrays(gl.LINES, 0, d.lines.count);
    }
    // From below, the grid would lie in front of the feet.
    if (this.floor && this.tilt >= 0) {
      gl.uniform1f(at("nearer"), 0);
      colour("--bed-line");
      gl.bindVertexArray(this.floor.array);
      gl.drawArrays(gl.LINES, 0, this.floor.count);
    }
    if (this.measure) {
      colour("--soft");
      this.paintSizes(eye, seen, this.measure);
    }
    gl.bindVertexArray(null);
  }

  private listen(): void {
    const { canvas } = this;
    const move = (dx: number, dy: number) => {
      const step = (2 * this.distance * Math.tan(FIELD_OF_VIEW / 2)) / canvas.clientHeight;
      const [right, up] = this.axes();
      this.pan = this.pan.map(
        (p, i) => p - (right[i] ?? 0) * dx * step + (up[i] ?? 0) * dy * step,
      ) as V3;
    };
    gestures(canvas, {
      turn: (dx, dy) => {
        this.aim = undefined;
        this.turn -= dx * 0.008;
        this.tilt = Math.min(Math.PI / 2, Math.max(-Math.PI / 2, this.tilt + dy * 0.008));
        this.draw();
      },
      move: (dx, dy) => {
        this.aim = undefined;
        move(dx, dy);
        this.draw();
      },
      closer: (times, at) => {
        const zoom = Math.min(20, Math.max(0.2, this.zoom * times));
        if (at) {
          const { left, top, width, height } = canvas.getBoundingClientRect();
          const share = this.zoom / zoom - 1;
          move((at.x - left - width / 2) * share, (at.y - top - height / 2) * share);
        }
        this.zoom = zoom;
        this.draw();
      },
      take: () => undefined,
      drag: usualDrag,
      click: (at, touch) => {
        const hit = this.under(at);
        if (hit) this.choose(hit, { touch });
      },
      hover: (e) => {
        this.pointer = e && { x: e.clientX, y: e.clientY };
        if (!e) {
          this.aim = undefined;
          canvas.title = "";
        }
        this.draw();
      },
      twice: () => {
        this.look("home");
      },
    });
  }
}

/** The lines of the grid the parts stand on, one unit wider than they are. */
function grid(half: number, pitch: number): Float32Array {
  const n = Math.min(60, Math.ceil(half / pitch) + 1);
  const end = n * pitch;
  const out: number[] = [];
  for (let i = -n; i <= n; i++) {
    out.push(
      i * pitch,
      -end,
      -0.05,
      i * pitch,
      end,
      -0.05,
      -end,
      i * pitch,
      -0.05,
      end,
      i * pitch,
      -0.05,
    );
  }
  return new Float32Array(out);
}

/** A colour of the style sheet, written `#rrggbb`, for the graphics card. */
function rgb(text: string): V3 {
  const [r, g, b] = rgbOf(text.trim());
  return [r / 255, g / 255, b / 255];
}
