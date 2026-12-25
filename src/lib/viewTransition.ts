import type { Alpine } from "alpinejs";

/** Must match the `view-transition-name` of `.bottom-sheet` in `src/view-transitions.css`. */
const SHEET_NAME = "booking-sheet";

type Kind =
  | "day-next"
  | "day-prev"
  | "expand"
  | "sheet-open"
  | "sheet-step"
  | "sheet-close"
  | "mode"
  | "theme";

let current = 0;

function isRendered(el: HTMLElement | null | undefined): el is HTMLElement {
  return !!el && el !== document.body && el.isConnected && el.getClientRects().length > 0;
}

/**
 * Runs a state change inside a native same-document View Transition. `kind` is exposed as
 * `<html data-vt>` so the CSS can pick names and animations. Resolves once the DOM is updated
 * (not when the animation ends). Without API support or with reduced motion it just updates.
 *
 * Rendering is paused while the callback runs, so `requestAnimationFrame` never fires in it:
 * elements revealed by `update` must use `x-show.immediate`, not plain `x-show`.
 *
 * `source` is the element the sheet grows from / shrinks into, or the theme reveal's origin.
 */
export function createTransition(Alpine: Alpine) {
  const apply = async (update: () => void) => {
    update();
    await Alpine.nextTick();
    // `x-show.immediate` reveals from a 0ms timer.
    await new Promise((resolve) => setTimeout(resolve));
  };

  return async (kind: Kind, update: () => void, source?: HTMLElement | null): Promise<void> => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof document.startViewTransition !== "function" || reduced) return apply(update);

    const root = document.documentElement;
    const id = ++current;
    const target = isRendered(source) ? source : null;
    root.dataset.vt = kind;

    if (target && kind === "sheet-open") target.style.viewTransitionName = SHEET_NAME;
    if (target && kind === "theme") {
      const box = target.getBoundingClientRect();
      root.style.setProperty("--vt-x", `${box.left + box.width / 2}px`);
      root.style.setProperty("--vt-y", `${box.top + box.height / 2}px`);
    }

    const transition = document.startViewTransition(async () => {
      if (target && kind === "sheet-open") target.style.viewTransitionName = "";
      await apply(update);
      if (target && kind === "sheet-close") target.style.viewTransitionName = SHEET_NAME;
    });

    // `ready` rejects when a newer transition (or a hidden tab) skips this one; that is fine.
    transition.ready.catch(() => {});
    transition.finished
      .catch(() => {})
      .then(() => {
        if (target && kind === "sheet-close") target.style.viewTransitionName = "";
        if (id === current) delete root.dataset.vt;
      });

    await transition.updateCallbackDone;
  };
}
