// From a picture to outlines: grey values first, then shapes that can be printed.
import { signedArea, type Vec2 } from "./shapes.ts";

/** A decoded picture: red, green, blue and opacity for each pixel, from the top left. */
export interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** Outlines of one depth. Anticlockwise ones are filled, clockwise ones are holes. */
export interface Layer {
  polygons: Vec2[][];
  /** The share of the full depth, up to 1. */
  depth: number;
}

/** What is drawn on a surface, in units of its own, y up. */
export interface Art {
  layers: Layer[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PictureOptions {
  convert: "shape" | "edges" | "dots" | "steps";
  channel: "brightness" | "red" | "green" | "blue" | "colour" | "opacity";
  invert: boolean;
  brightness: number;
  contrast: number;
  autoThreshold: boolean;
  threshold: number;
  steps: number;
  dots: number;
  dotShape: "round" | "square" | "lines";
  detail: number;
  blur: number;
  simplify: number;
  speck: number;
  fillHoles: boolean;
  trim: boolean;
  cropLeft: number;
  cropRight: number;
  cropTop: number;
  cropBottom: number;
}

/** How dark every point is, from 0 to 1, row by row from the bottom. */
interface Ink {
  width: number;
  height: number;
  at: Float64Array;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** The ink of one pixel. What is see-through counts as white. */
function inkOf(channel: PictureOptions["channel"], rgba: [number, number, number, number]): number {
  const [r, g, b, a] = rgba;
  const on = (v: number) => (1 - v / 255) * (a / 255);
  switch (channel) {
    case "brightness":
      return on(0.299 * r + 0.587 * g + 0.114 * b);
    case "red":
      return on(r);
    case "green":
      return on(g);
    case "blue":
      return on(b);
    case "colour":
      return ((Math.max(r, g, b) - Math.min(r, g, b)) / 255) * (a / 255);
    case "opacity":
      return a / 255;
  }
}

/** The cropped picture at the wanted size, each point the mean of the pixels it covers. */
function readInk(p: Pixels, o: PictureOptions): Ink | undefined {
  const from = (size: number, share: number) => Math.round((size * share) / 100);
  const x0 = from(p.width, o.cropLeft);
  const x1 = p.width - from(p.width, o.cropRight);
  const y0 = from(p.height, o.cropTop);
  const y1 = p.height - from(p.height, o.cropBottom);
  if (x1 - x0 < 2 || y1 - y0 < 2) return undefined;
  const scale = Math.min(1, o.detail / Math.max(x1 - x0, y1 - y0));
  const width = Math.max(2, Math.round((x1 - x0) * scale));
  const height = Math.max(2, Math.round((y1 - y0) * scale));
  const at = new Float64Array(width * height);
  const contrast = Math.tan(((clamp((o.contrast + 100) / 200) * 0.98 + 0.01) * Math.PI) / 2);
  for (let y = 0; y < height; y++) {
    const top = y0 + Math.floor(((height - 1 - y) * (y1 - y0)) / height);
    const bottom = Math.max(top + 1, y0 + Math.floor(((height - y) * (y1 - y0)) / height));
    for (let x = 0; x < width; x++) {
      const left = x0 + Math.floor((x * (x1 - x0)) / width);
      const right = Math.max(left + 1, x0 + Math.floor(((x + 1) * (x1 - x0)) / width));
      let sum = 0;
      for (let v = top; v < bottom; v++)
        for (let u = left; u < right; u++) {
          const i = (v * p.width + u) * 4;
          const c = (k: number) => p.data[i + k] ?? 0;
          sum += inkOf(o.channel, [c(0), c(1), c(2), c(3)]);
        }
      let ink = sum / ((bottom - top) * (right - left));
      if (o.invert) ink = 1 - ink;
      at[y * width + x] = clamp((ink - 0.5) * contrast + 0.5 - o.brightness / 100);
    }
  }
  return { width, height, at };
}

/** Softened by a bell curve `radius` points wide, one direction after the other. */
function blurred(ink: Ink, radius: number): Ink {
  if (radius <= 0) return ink;
  const reach = Math.ceil(radius * 2.5);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) =>
    Math.exp(-((i - reach) ** 2) / (2 * radius * radius)),
  );
  const total = weights.reduce((a, b) => a + b, 0);
  const pass = (from: Float64Array, dx: number, dy: number) =>
    from.map((_, i) => {
      const [x, y] = [i % ink.width, Math.floor(i / ink.width)];
      let sum = 0;
      for (let k = -reach; k <= reach; k++) {
        const u = Math.min(ink.width - 1, Math.max(0, x + k * dx));
        const v = Math.min(ink.height - 1, Math.max(0, y + k * dy));
        sum += (from[v * ink.width + u] ?? 0) * (weights[k + reach] ?? 0);
      }
      return sum / total;
    });
  return { ...ink, at: pass(pass(ink.at, 1, 0), 0, 1) };
}

/** Where the ink changes, as ink: 1 at the steepest place. */
function edgesOf(ink: Ink): Ink {
  const { width, height, at } = ink;
  const v = (x: number, y: number) =>
    at[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ?? 0;
  const steep = at.map((_, i) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    const side = (s: number) => v(x + s, y - 1) + 2 * v(x + s, y) + v(x + s, y + 1);
    const row = (s: number) => v(x - 1, y + s) + 2 * v(x, y + s) + v(x + 1, y + s);
    return Math.hypot(side(1) - side(-1), row(1) - row(-1));
  });
  const most = steep.reduce((a, b) => Math.max(a, b), 0);
  return { ...ink, at: most > 0.05 ? steep.map((s) => s / most) : steep.map(() => 0) };
}

/** The value that parts the dark points from the light ones best (Otsu's method). */
function bestThreshold({ at }: Ink): number {
  const bins = new Array<number>(256).fill(0);
  for (const v of at) bins[Math.round(v * 255)] = (bins[Math.round(v * 255)] ?? 0) + 1;
  const sum = bins.reduce((s, n, i) => s + n * i, 0);
  let [below, weight, best, from, to] = [0, 0, -1, 127, 127];
  for (let i = 0; i < 255; i++) {
    const n = bins[i] ?? 0;
    weight += n;
    below += n * i;
    const above = at.length - weight;
    if (weight === 0 || above === 0) continue;
    const spread = weight * above * (below / weight - (sum - below) / above) ** 2;
    if (spread > best * (1 + 1e-9)) [best, from, to] = [spread, i, i];
    else if (spread >= best * (1 - 1e-9)) to = i;
  }
  // In the middle of the gap when nothing lies between dark and light.
  return ((from + to) / 2 + 0.5) / 255;
}

/** For the corners inside (1 left below, 2 right below, 4 right above, 8 left above):
 *  the sides a line enters and leaves by, with the ink on its left. */
const TURNS: Record<number, string[]> = {
  1: ["BL"],
  2: ["RB"],
  3: ["RL"],
  4: ["TR"],
  6: ["TB"],
  7: ["TL"],
  8: ["LT"],
  9: ["BT"],
  11: ["RT"],
  12: ["LR"],
  13: ["BR"],
  14: ["LB"],
};

/** The outlines of everything at least as dark as `threshold`, finer than the points. */
export function contours(ink: Ink, threshold: number): Vec2[][] {
  const { width, height } = ink;
  const v = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : (ink.at[y * width + x] ?? 0);
  const next = new Map<number, number>();
  const points = new Map<number, Vec2>();
  // Every side of a cell has a number: twice the point it starts at, plus one when upright.
  const side = (x: number, y: number, name: string): number => {
    const upright = name === "L" || name === "R";
    const [px, py] = [name === "R" ? x + 1 : x, name === "T" ? y + 1 : y];
    const key = ((py + 1) * (width + 2) + px + 1) * 2 + (upright ? 1 : 0);
    if (!points.has(key)) {
      const a = v(px, py);
      const b = upright ? v(px, py + 1) : v(px + 1, py);
      const t = Math.min(0.999, Math.max(0.001, (threshold - a) / (b - a)));
      points.set(key, upright ? [px + 0.5, py + 0.5 + t] : [px + 0.5 + t, py + 0.5]);
    }
    return key;
  };
  for (let y = -1; y < height; y++) {
    for (let x = -1; x < width; x++) {
      const corners = [v(x, y), v(x + 1, y), v(x + 1, y + 1), v(x, y + 1)];
      const which = corners.reduce((n, c, i) => n + (c >= threshold ? 2 ** i : 0), 0);
      const joined = corners.reduce((a, b) => a + b, 0) / 4 >= threshold;
      const turns =
        which === 5
          ? joined
            ? ["TL", "BR"]
            : ["BL", "TR"]
          : which === 10
            ? joined
              ? ["LB", "RT"]
              : ["RB", "LT"]
            : (TURNS[which] ?? []);
      for (const [from = "", to = ""] of turns) next.set(side(x, y, from), side(x, y, to));
    }
  }
  const loops: Vec2[][] = [];
  while (next.size > 0) {
    const loop: Vec2[] = [];
    let [at] = next.keys();
    while (at !== undefined) {
      const point = points.get(at);
      if (point) loop.push(point);
      const to = next.get(at);
      next.delete(at);
      at = to !== undefined && next.has(to) ? to : undefined;
    }
    loops.push(loop);
  }
  return loops;
}

/** A closed line with fewer points, nowhere further than `by` from the old one. */
export function simplified(loop: Vec2[], by: number): Vec2[] {
  const keep = new Uint8Array(loop.length);
  const p = (i: number): Vec2 => loop[i % loop.length] ?? [0, 0];
  let far = 0;
  const away = (i: number, [x, y]: Vec2) => Math.hypot(p(i)[0] - x, p(i)[1] - y);
  loop.forEach((_, i) => {
    if (away(i, p(0)) > away(far, p(0))) far = i;
  });
  keep[0] = keep[far] = 1;
  const open: [number, number][] = [
    [0, far],
    [far, loop.length],
  ];
  for (let part = open.pop(); part; part = open.pop()) {
    const [from, to] = part;
    const [a, b] = [p(from), p(to)];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let [most, at] = [by, -1];
    for (let i = from + 1; i < to; i++) {
      const q = p(i);
      const off = Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / long;
      if (off > most) [most, at] = [off, i];
    }
    if (at >= 0) {
      keep[at] = 1;
      open.push([from, at], [at, to]);
    }
  }
  return loop.filter((_, i) => keep[i] === 1);
}

/** The picture as dots or lines that are thicker where it is darker. */
function halftone(ink: Ink, o: PictureOptions): Vec2[][] {
  const cell = ink.width / o.dots;
  const rows = Math.max(1, Math.round(ink.height / cell));
  const mean = (x: number, y: number): number => {
    let [sum, n] = [0, 0];
    for (let v = Math.floor(y * cell); v < Math.min(ink.height, Math.ceil((y + 1) * cell)); v++)
      for (let u = Math.floor(x * cell); u < Math.min(ink.width, Math.ceil((x + 1) * cell)); u++) {
        sum += ink.at[v * ink.width + u] ?? 0;
        n++;
      }
    return n === 0 ? 0 : sum / n;
  };
  const out: Vec2[][] = [];
  for (let y = 0; y < rows; y++) {
    const cy = (y + 0.5) * cell;
    const row = Array.from({ length: o.dots }, (_, x) => mean(x, y));
    row.forEach((dark, x) => {
      if (dark < 0.06) return;
      const cx = (x + 0.5) * cell;
      if (o.dotShape === "lines") {
        // Wide enough to join its neighbours.
        const [w, t] = [cell * 0.501, (cell * Math.min(1, dark)) / 2];
        out.push([
          [cx - w, cy - t],
          [cx + w, cy - t],
          [cx + w, cy + t],
          [cx - w, cy + t],
        ]);
        return;
      }
      const corners = o.dotShape === "round" ? 16 : 4;
      const r = cell * Math.sqrt(dark) * (o.dotShape === "round" ? 0.6 : 0.7);
      out.push(
        Array.from({ length: corners }, (_, i): Vec2 => {
          const a = ((i + 0.5) / corners) * 2 * Math.PI;
          return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
        }),
      );
    });
  }
  return out;
}

/** The picture as outlines, undefined when nothing of it is left. */
export function trace(p: Pixels, o: PictureOptions): Art | undefined {
  const read = readInk(p, o);
  if (!read) return undefined;
  const ink = blurred(read, o.blur);
  const outlines = (from: Ink, threshold: number) =>
    contours(from, threshold).flatMap((loop) => {
      const area = signedArea(loop) / 2;
      if (Math.abs(area) < Math.max(0.5, o.speck ** 2) || (area < 0 && o.fillHoles)) return [];
      const simple = simplified(loop, o.simplify);
      return simple.length < 3 ? [] : [simple];
    });
  const threshold = (from: Ink) =>
    Math.min(0.995, Math.max(0.005, o.autoThreshold ? bestThreshold(from) : 1 - o.threshold / 100));
  let layers: Layer[];
  switch (o.convert) {
    case "shape":
      layers = [{ polygons: outlines(ink, threshold(ink)), depth: 1 }];
      break;
    case "edges": {
      const edges = edgesOf(ink);
      layers = [{ polygons: outlines(edges, threshold(edges)), depth: 1 }];
      break;
    }
    case "dots":
      layers = [{ polygons: halftone(ink, o), depth: 1 }];
      break;
    case "steps":
      layers = Array.from({ length: o.steps }, (_, i) => ({
        polygons: outlines(ink, (i + 1) / (o.steps + 1)),
        depth: (i + 1) / o.steps,
      }));
  }
  layers = layers.filter((l) => l.polygons.length > 0);
  if (layers.length === 0) return undefined;
  if (!o.trim) return { layers, x0: 0, y0: 0, x1: ink.width, y1: ink.height };
  return { layers, ...boundsOf(layers) };
}

export function boundsOf(layers: readonly Layer[]): Omit<Art, "layers"> {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { polygons } of layers)
    for (const [x, y] of polygons.flat()) {
      b.x0 = Math.min(b.x0, x);
      b.x1 = Math.max(b.x1, x);
      b.y0 = Math.min(b.y0, y);
      b.y1 = Math.max(b.y1, y);
    }
  return b;
}
