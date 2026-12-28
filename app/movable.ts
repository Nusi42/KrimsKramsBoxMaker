// What pieces in a drawing have in common: they are pulled around, turned at a
// handle, and moved and turned with the keyboard.
import { follow, svg } from "./dom.ts";

export interface Place {
  x: number;
  y: number;
  /** Counter-clockwise, in degrees. */
  turn: number;
}
export interface Moves {
  /** By how much, and a name when it is a step of the keyboard. */
  move: (dx: number, dy: number, name?: string) => void;
  turn: (by: number, name?: string) => void;
  click: () => void;
  /** It was not let go anywhere: draw it where it was. */
  cancel: () => void;
}

export const at = ({ x, y, turn }: Place): string => `translate(${x} ${-y}) rotate(${-turn})`;

/** The same turn between -180 and 180 degrees. */
export const upTo180 = (turn: number): number => ((((turn + 180) % 360) + 360) % 360) - 180;

/** The handle to turn a chosen piece that is `high`. */
export function handleOf(high: number): { line: SVGElement; knob: SVGElement } {
  const reach = high / 2 + 7;
  return {
    line: svg("line", { class: "handle", y1: -high / 2, y2: -reach }),
    knob: svg("circle", { class: "handle", cy: -reach, r: 3 }),
  };
}

export function movable(
  root: SVGSVGElement,
  piece: SVGElement,
  p: Place,
  act: Moves,
  knob?: SVGElement,
): void {
  /** Follows the pointer from where it went down until it is let go. */
  const drag = (
    e: PointerEvent,
    to: (x: number, y: number, e: PointerEvent) => void,
    done: () => void,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const from = root.getScreenCTM()?.inverse();
    if (!from) return;
    const move = (now: PointerEvent) => {
      const q = new DOMPoint(now.clientX, now.clientY).matrixTransform(from);
      to(q.x, -q.y, now);
    };
    follow(root, e, move, (letGo) => {
      if (letGo) done();
      else act.cancel();
    });
  };
  piece.addEventListener("pointerdown", (e) => {
    const from = root.getScreenCTM()?.inverse();
    if (!from) return;
    const start = new DOMPoint(e.clientX, e.clientY).matrixTransform(from);
    let [dx, dy] = [0, 0];
    drag(
      e,
      (x, y) => {
        [dx, dy] = [x - start.x, y + start.y];
        piece.setAttribute("transform", at({ ...p, x: p.x + dx, y: p.y + dy }));
      },
      () => {
        if (Math.hypot(dx, dy) > 0.5) act.move(dx, dy);
        else act.click();
      },
    );
  });
  knob?.addEventListener("pointerdown", (e) => {
    let { turn } = p;
    drag(
      e,
      (x, y, now) => {
        const raw = (Math.atan2(y - p.y, x - p.x) * 180) / Math.PI - 90;
        turn = now.shiftKey ? Math.round(raw) : Math.round(raw / 15) * 15;
        piece.setAttribute("transform", at({ ...p, turn }));
      },
      () => {
        act.turn(turn - p.turn);
      },
    );
  });
  piece.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 10 : 1;
    const ways: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const way = ways[e.key];
    if (way) act.move(...way, "move");
    else if (e.key.toLowerCase() === "r") act.turn(e.shiftKey ? -15 : 15, "turn");
    else return;
    e.preventDefault();
  });
}
