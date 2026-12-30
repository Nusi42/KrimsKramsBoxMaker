// Shows the parts of the about box's picture in the program's own 3D view.
import type { Preview } from "../../app/worker.ts";
import { HOME, shownIn } from "../../app/on-view.ts";
import { SolidsView } from "../../kit/view/solids.ts";
import { PITCH } from "../../engine/spec.ts";

const canvas = document.querySelector("canvas");
if (canvas) {
  const viewer = new SolidsView(canvas, HOME);
  Object.assign(globalThis, {
    showScene: (preview: Preview) => {
      viewer.show(shownIn(preview), { square: PITCH, bed: undefined, measured: "all" });
      // Only the parts, without lines on the bed, and as large as they fit.
      viewer["floor"] = undefined;
      viewer["zoom"] = 1.28;
    },
  });
}
