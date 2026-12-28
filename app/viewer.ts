// Shows the parts: WebGL 2, drawn only when something changed.
import { rgbOf } from "../engine/colour.ts";
import type { Preview } from "./worker.ts";

const VERTEX = `#version 300 es
uniform mat4 view; uniform float nearer;
in vec3 at; out vec3 place;
void main() { place = at; gl_Position = view * vec4(at, 1.0); gl_Position.z -= nearer; }`;
// The face's direction comes from its slope on the screen: no normals to send.
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 colour; uniform vec3 eye; uniform bool lit;
in vec3 place; out vec4 pixel;
void main() {
  if (!lit) { pixel = vec4(colour, 1.0); return; }
  vec3 n = normalize(cross(dFdx(place), dFdy(place)));
  vec3 v = normalize(eye - place);
  float key = max(dot(n, normalize(vec3(-0.35, -0.55, 0.9))), 0.0);
  float head = max(dot(n, v), 0.0);
  pixel = vec4(colour * (0.34 + 0.46 * key + 0.28 * head), 1.0);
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

export class Viewer {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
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
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("no shader");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "at");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "the shaders do not link");
    }
    this.program = program;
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

  show({ parts, edges }: Preview, pitch: number): void {
    for (const d of this.drawn) {
      this.drop(d.faces);
      this.drop(d.lines);
    }
    this.drawn = parts.map((p, i) => ({
      faces: this.batch(p.positions, p.triangles),
      lines: this.batch(edges[i] ?? new Float32Array()),
      colour: p.colour ?? (p.inPlace ? "--part-second" : "--part"),
    }));
    const least = (a: number) => Math.min(...parts.map((p) => p.min[a] ?? 0));
    const most = (a: number) => Math.max(...parts.map((p) => p.max[a] ?? 0));
    const size = [0, 1, 2].map((a) => most(a) - least(a));
    this.middle = [0, 1, 2].map((a) => (most(a) + least(a)) / 2) as V3;
    this.radius = Math.max(20, Math.hypot(...size) / 2);
    if (this.floor) this.drop(this.floor);
    this.floor = this.batch(grid(Math.max(size[0] ?? 0, size[1] ?? 0) / 2, pitch));
    this.draw();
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
      this.paint();
    });
  }

  private get distance(): number {
    const aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
    return (this.radius * 1.12) / Math.sin(FIELD_OF_VIEW / 2) / Math.min(1, aspect) / this.zoom;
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
    const target = this.middle.map((m, i) => m + (this.pan[i] ?? 0)) as V3;
    const eye = target.map((t, i) => t + (back[i] ?? 0) * far) as V3;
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
    gl.uniformMatrix4fv(at("view"), false, multiply(lens, view));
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
    for (const d of this.drawn) {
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
    gl.bindVertexArray(null);
  }

  private listen(): void {
    const { canvas } = this;
    const held = new Map<number, { x: number; y: number }>();
    const move = (dx: number, dy: number) => {
      const step = (2 * this.distance * Math.tan(FIELD_OF_VIEW / 2)) / canvas.clientHeight;
      const [right, up] = this.axes();
      this.pan = this.pan.map(
        (p, i) => p - (right[i] ?? 0) * dx * step + (up[i] ?? 0) * dy * step,
      ) as V3;
    };
    const closer = (by: number) => {
      this.zoom = Math.min(20, Math.max(0.2, this.zoom * by));
    };
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    for (const end of ["pointerup", "pointercancel"] as const) {
      canvas.addEventListener(end, (e) => held.delete(e.pointerId));
    }
    canvas.addEventListener("pointermove", (e) => {
      const before = held.get(e.pointerId);
      if (!before) return;
      const now = { x: e.clientX, y: e.clientY };
      const dx = now.x - before.x;
      const dy = now.y - before.y;
      const other = [...held].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        // Two fingers: closer and further, and move.
        const gap = (p: { x: number; y: number }) => Math.hypot(p.x - other.x, p.y - other.y);
        closer(gap(now) / Math.max(1, gap(before)));
        move(dx / 2, dy / 2);
      } else if (e.shiftKey || (e.buttons & 6) !== 0) {
        move(dx, dy);
      } else {
        this.turn -= dx * 0.008;
        this.tilt = Math.min(Math.PI / 2, Math.max(-Math.PI / 2, this.tilt + dy * 0.008));
      }
      held.set(e.pointerId, now);
      this.draw();
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        closer(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.04 : 0.0012)));
        this.draw();
      },
      { passive: false },
    );
    canvas.addEventListener("dblclick", () => {
      this.look("home");
    });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });
    canvas.addEventListener("keydown", (e) => {
      const step = 0.12;
      const keys: Record<string, () => void> = {
        ArrowLeft: () => (this.turn += step),
        ArrowRight: () => (this.turn -= step),
        ArrowUp: () => (this.tilt = Math.min(Math.PI / 2, this.tilt + step)),
        ArrowDown: () => (this.tilt = Math.max(-Math.PI / 2, this.tilt - step)),
        "+": () => {
          closer(1.15);
        },
        "-": () => {
          closer(1 / 1.15);
        },
      };
      const act = keys[e.key];
      if (!act) return;
      e.preventDefault();
      act();
      this.draw();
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
