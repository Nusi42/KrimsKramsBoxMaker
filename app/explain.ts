// Shows the figure of the setting in use over the 3D view: when its field gets the focus or
// its explanation is opened, and with a mouse already when it points at the row.
import type { Design } from "../engine/design.ts";
import type { FieldKey } from "../engine/fields.ts";
import type { LengthUnit } from "../engine/units.ts";
import { h } from "./dom.ts";
import { besideKeyboard } from "./beside.ts";
import { figureOf } from "./figures.ts";

/** So much of the page must be covered before it is a keyboard and no toolbar. */
const KEYBOARD = 120;

export class Explain {
  readonly element = h("div", { id: "figure", hidden: true });
  private readonly now: () => { design: Design; unit: LengthUnit } | undefined;
  /** The row in use, and the one the mouse points at. */
  private used: HTMLElement | undefined;
  private pointed: HTMLElement | undefined;
  /** Its explanation is open: it stays without the focus. */
  private pinned = false;

  constructor(panel: HTMLElement, view: HTMLElement, now: Explain["now"]) {
    this.now = now;
    const rowOf = (e: Event) =>
      (e.target as Element).closest<HTMLElement>("[data-key]") ?? undefined;
    const use = (row: HTMLElement | undefined, pinned = false) => {
      this.used = row;
      this.pinned = pinned;
      this.show();
    };
    panel.addEventListener("focusin", (e) => {
      use(rowOf(e), this.pinned && rowOf(e) === this.used);
    });
    panel.addEventListener("focusout", (e) => {
      if (!e.relatedTarget && !this.pinned) use(undefined);
    });
    panel.addEventListener("click", (e) => {
      const mark = (e.target as Element).closest(".info");
      // A tap gives a button no focus everywhere.
      if (mark) {
        const open = mark.getAttribute("aria-expanded") === "true";
        use(open ? rowOf(e) : undefined, open);
      }
    });
    panel.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse" || rowOf(e) === this.pointed) return;
      this.pointed = rowOf(e);
      this.show();
    });
    panel.addEventListener("pointerleave", () => {
      if (!this.pointed) return;
      this.pointed = undefined;
      this.show();
    });
    const gone = () => {
      this.pointed = undefined;
      use(undefined);
    };
    view.addEventListener("pointerdown", gone);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") gone();
    });
    for (const event of ["resize", "scroll"])
      window.visualViewport?.addEventListener(event, () => {
        this.place();
      });
    panel.addEventListener("scroll", () => {
      this.place();
    });
  }

  private figure(row: HTMLElement | undefined): SVGSVGElement | undefined {
    const now = this.now();
    if (!now || !row?.checkVisibility()) return undefined;
    return figureOf(row.dataset.key as FieldKey, now.design, now.unit);
  }

  /** Draws it for the design as it is now. */
  show(): void {
    const figure = this.figure(this.pointed) ?? this.figure(this.used);
    this.element.hidden = !figure;
    this.element.replaceChildren(...(figure ? [figure] : []));
    this.place();
  }

  /** With the keyboard of a phone open, it lies in what is left to see of the page. */
  private place(): void {
    const seen = window.visualViewport;
    const covered = seen !== null && innerHeight - seen.height * seen.scale > KEYBOARD;
    this.element.classList.toggle("floating", covered);
    if (!covered || !this.used || this.element.hidden) {
      this.element.style.top = "";
      return;
    }
    const { top, bottom } = this.used.getBoundingClientRect();
    const visible = { top: seen.offsetTop, bottom: seen.offsetTop + seen.height };
    const y = besideKeyboard(visible, { top, bottom }, this.element.offsetHeight);
    this.element.style.top = `${y}px`;
  }
}
