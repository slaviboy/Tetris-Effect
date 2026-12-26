import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react';

/**
 * Hover-to-focus for menu items, but only when the pointer actually moved. Browsers also fire
 * mouseenter when the layout shifts under a resting pointer (a row appears or disappears), which
 * would steal focus from keyboard and controller players mid-navigation.
 */
let lastMove = -Infinity;
let lastX = Number.NaN;
let lastY = Number.NaN;
/** Pixels a millisecond, over the last move. */
let speed = 0;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.clientX !== lastX || e.clientY !== lastY) {
        const now = performance.now();
        speed = Math.hypot(e.clientX - lastX, e.clientY - lastY) / Math.max(1, now - lastMove) || 0;
        lastX = e.clientX;
        lastY = e.clientY;
        lastMove = now;
      }
    },
    { capture: true, passive: true },
  );
}

/** True when the pointer moved within the last few frames. */
export function pointerRecentlyMoved(windowMs = 120): boolean {
  return performance.now() - lastMove < windowMs;
}

/**
 * True when the pointer is somewhere else than where it was last seen to move: Chrome (from 159 on)
 * tells of an item that is entered before it tells of the move into it. A mouse event has whole
 * pixels where a pointer event has fractions, so less than a pixel is no move.
 */
export function pointerJustCame(x: number, y: number): boolean {
  return Math.abs(x - lastX) >= 1 || Math.abs(y - lastY) >= 1;
}

/** onMouseEnter handler: focus the hovered item if the player is using the mouse. */
export function hoverFocus(e: MouseEvent<HTMLElement>): void {
  if (pointerRecentlyMoved() || pointerJustCame(e.clientX, e.clientY)) e.currentTarget.focus({ preventScroll: true });
}

/** A pointer that is faster than this (pixels a millisecond) is on its way across, not looking. */
const LOOKING = 1;
/** So long after its last move a pointer that came in fast has stopped. */
const STOPPED_MS = 60;
let stopped: ReturnType<typeof setTimeout> | undefined;

/**
 * onPointerMove handler for the items of a grid with something beside it that belongs to the item in
 * focus: focuses the item the pointer looks at, not those it only crosses on its way to the side.
 */
export function restFocus(e: ReactPointerEvent<HTMLElement>): void {
  const item = e.currentTarget;
  clearTimeout(stopped);
  if (e.pointerType === 'touch' || item === document.activeElement) return;
  const focus = (): void => {
    if (item.matches(':hover')) item.focus({ preventScroll: true });
  };
  if (speed < LOOKING) focus();
  else stopped = setTimeout(focus, STOPPED_MS);
}
