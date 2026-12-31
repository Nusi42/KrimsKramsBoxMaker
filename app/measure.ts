// Finds how large a picture is: a line over something in it whose length is known.
import { formatLength, parseLength, type LengthUnit } from "../kit/print/lengths.ts";
import { arrowWay, follow, h, placeIn, svg } from "./dom.ts";

type Point = { x: number; y: number };

/** A drawing of the picture with a line to pull over something; `take` gets the picture's width in mm. */
export function measure(
  picture: string,
  unit: LengthUnit,
  take: (width: number) => void,
): HTMLElement {
  const stage = h("div", { class: "editor" });
  const length = h("input", {
    type: "text",
    id: "measured",
    inputmode: "decimal",
    autocomplete: "off",
  });
  length.value = formatLength(100, unit);
  length.addEventListener("focus", () => {
    length.select();
  });
  const use = h("button", { type: "button", class: "main" }, "Use this length");
  const box = h(
    "div",
    { class: "measure" },
    h(
      "p",
      { class: "help" },
      "Put the two ends of the line on something you have measured, such as a ruler beside the tool. A photo should be taken from straight above and far away.",
    ),
    stage,
    h(
      "div",
      { class: "row" },
      h("label", { for: "measured" }, "This line is long"),
      h(
        "span",
        { class: "number" },
        length,
        h("span", { class: "unit" }, document.createTextNode(unit)),
      ),
    ),
    use,
  );
  const image = new Image();
  image.src = picture;
  const ends: [Point, Point] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  const draw = () => {
    const [w, high] = [image.naturalWidth, image.naturalHeight];
    ends[0] = { x: w * 0.25, y: high / 2 };
    ends[1] = { x: w * 0.75, y: high / 2 };
    const thin = Math.max(w, high) / 150;
    const line = svg("line", { class: "handle", "stroke-width": thin });
    const root = svg(
      "svg",
      { viewBox: `0 0 ${w} ${high}`, class: "measured" },
      svg("image", { href: picture, width: w, height: high }),
      line,
    );
    const place = () => {
      const [a, b] = ends;
      for (const [k, v] of Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }))
        line.setAttribute(k, String(v));
    };
    ends.forEach((end, i) => {
      const knob = svg("circle", {
        class: "handle",
        r: thin * 3,
        tabindex: 0,
        role: "button",
        "aria-label": `End ${i + 1} of the line: arrow keys move it`,
      });
      const put = (x: number, y: number) => {
        end.x = Math.min(w, Math.max(0, x));
        end.y = Math.min(high, Math.max(0, y));
        knob.setAttribute("cx", String(end.x));
        knob.setAttribute("cy", String(end.y));
        place();
      };
      knob.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        const move = (m: PointerEvent) => {
          const p = placeIn(root, m);
          if (p) put(p.x, p.y);
        };
        follow(knob, e, move, () => undefined);
      });
      knob.addEventListener("keydown", (e) => {
        const way = arrowWay(e.key, e.shiftKey ? 10 : 1);
        if (!way) return;
        e.preventDefault();
        put(end.x + way[0], end.y - way[1]);
      });
      root.append(knob);
      put(end.x, end.y);
    });
    stage.replaceChildren(root);
  };
  image.addEventListener("load", draw);
  use.addEventListener("click", () => {
    const mm = parseLength(length.value, unit);
    const pixels = Math.hypot(ends[1].x - ends[0].x, ends[1].y - ends[0].y);
    if (mm === undefined || mm <= 0 || pixels < 1) {
      length.setAttribute("aria-invalid", "true");
      return;
    }
    take(Math.round(((mm * image.naturalWidth) / pixels) * 100) / 100);
  });
  return box;
}
