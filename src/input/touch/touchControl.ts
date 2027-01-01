import type { GameAction } from '../../game/core/types';
import type { InputAction } from '../../settings/schema';

/** What fingers can do: all that keys can. */
export type TouchAction = Extract<GameAction, InputAction>;

export interface TouchControlHost {
  /** Whether a game is running and taking input. */
  playing(): boolean;
  /** How wide a column of the well is on the screen, and where its middle is, in CSS pixels; and whether pieces fall upwards there. */
  well(): { readonly column: number; readonly middle: number; readonly up: boolean } | null;
  /** A value that changes with each new piece. */
  piece(): number;
  /** Whether this game lets a piece turn half round in one go. */
  halfTurns(): boolean;
  /** A press or a release, as of a key. `finger` tells one finger from another. */
  press(action: TouchAction, down: boolean, time: number, finger: number): void;
}

/** Elements that keep their own touches (the pause button, power-ups, menus) instead of moving a piece. */
const INTERACTIVE = 'button, a, input, select, textarea, [data-focusable], [role="switch"], [role="dialog"]';
/** Buttons of the pad name the action they stand for in this attribute. */
const PAD = '[data-touch]';
/** The game itself and what is drawn over it: nothing there scrolls or waits for the browser's own idea of a tap. */
const SURFACE = '#scene, .hud';
/** Between these a finger may slide without letting go. */
const SLIDE: readonly string[] = ['moveLeft', 'moveRight', 'softDrop'];

/** Columns a finger has to move for the first step, and for the way down. */
const FIRST_STEP = 0.6;
const DOWN_STEP = 0.8;
/** Pixels it has to move at least, so that a tap that trembles moves nothing. */
const LEAST = 14;
/** On a small well a column is narrower than a finger can aim, on a large one the way would be long. */
const COLUMN = { least: 24, most: 42 } as const;
/** How fast a flick is, in pixels per millisecond, and how far it goes at least. */
const FLICK_SPEED = 0.85;
const FLICK_WAY = 40;
/** Speed is measured over the last moments of the way. */
const SPEED_MS = 34;
const TAP_MS = 400;
/** Two fingers of one tap never come down at quite the same moment. */
const TOGETHER_MS = 140;

interface Finger {
  /** Where the way that is counted began: it starts anew with each step to the side. */
  x: number;
  y: number;
  readonly startX: number;
  readonly startY: number;
  readonly startTime: number;
  /** The last places it was at, for its speed. */
  readonly trail: { x: number; y: number; time: number }[];
  /** It has moved a piece: letting go is no tap. */
  used: boolean;
  /** A flick is the last thing a finger does before it is lifted. */
  spent: boolean;
  /** Steps to the side so far: the first one comes sooner. */
  steps: number;
  /** The piece this finger is dropping softly, or -1; and how far down it has come. */
  dropping: number;
  lowest: number;
  /** Which way was down when it was last looked at. */
  up: boolean;
}

/**
 * Play with the fingers, anywhere on the screen: a piece follows a finger from column to column,
 * a tap turns it, a tap with two fingers turns it half round where the game allows that, a finger
 * that goes down drops it softly, a flick down drops it at once and a flick up holds it.
 * Down is where the pieces fall: in a well that stands on its head it is up.
 * Buttons on the screen, where the player wants them, are pressed and held like keys. Everything
 * becomes presses and releases of the actions a key has too, so that modes which exchange left and
 * right do so here as well, and replays need to know nothing about it.
 */
export class TouchControl {
  /** Fingers on the free screen move the piece. */
  gestures = true;
  /** Columns the piece moves for each column the finger does. */
  sensitivity = 1;
  /** A tap on the left of the well turns the piece the other way. */
  tapSides = true;
  private readonly fingers = new Map<number, Finger>();
  private readonly pressed = new Map<number, { action: TouchAction; button: Element }>();

  constructor(private readonly host: TouchControlHost) {}

  attach(target: Window = window): void {
    target.addEventListener('touchstart', this.onTouch, { passive: false });
    target.addEventListener('pointerdown', this.onDown);
    target.addEventListener('pointermove', this.onMove, { passive: true });
    target.addEventListener('pointerup', this.onUp);
    target.addEventListener('pointercancel', this.onCancel);
    target.addEventListener('contextmenu', this.onContextMenu);
  }

  detach(target: Window = window): void {
    target.removeEventListener('touchstart', this.onTouch);
    target.removeEventListener('pointerdown', this.onDown);
    target.removeEventListener('pointermove', this.onMove);
    target.removeEventListener('pointerup', this.onUp);
    target.removeEventListener('pointercancel', this.onCancel);
    target.removeEventListener('contextmenu', this.onContextMenu);
  }

  /** Once per frame, before the game goes on. */
  sync(time: number): void {
    if (this.fingers.size === 0) return;
    const piece = this.host.piece();
    for (const [id, f] of this.fingers) {
      const last = f.trail[f.trail.length - 1];
      if (!last) continue;
      if (f.dropping >= 0 && f.dropping !== piece) {
        // The next piece does not fall fast because the last one did.
        this.stopDropping(f, id, time);
        f.y = last.y;
      }
      // A finger that has stopped sends nothing any more, but it is slow now.
      this.drag(f, id, last.x, last.y, time);
    }
  }

  private send(action: TouchAction, time: number, finger: number): void {
    this.host.press(action, true, time, finger);
    this.host.press(action, false, time, finger);
  }

  private stopDropping(f: Finger, id: number, time: number): void {
    if (f.dropping < 0) return;
    f.dropping = -1;
    this.host.press('softDrop', false, time, id);
  }

  /**
   * Touches of the game are kept from the browser, which would see a flick in them and swallow the
   * tap that comes after it, however late, even if that is on a button of the next menu. The pointer
   * events come all the same; clicks do not, so buttons over the game act when they are pressed.
   */
  private readonly onTouch = (e: TouchEvent): void => {
    if (e.cancelable && (e.target as Element | null)?.closest?.(SURFACE)) e.preventDefault();
  };

  private readonly onDown = (e: PointerEvent): void => {
    const target = e.target as Element | null;
    const button = target?.closest?.(PAD);
    if (button) {
      e.preventDefault();
      // The browser would keep the finger with the button it touched first.
      if (target?.hasPointerCapture?.(e.pointerId)) target.releasePointerCapture(e.pointerId);
      this.hold(e.pointerId, button, e.timeStamp);
      return;
    }
    if (e.pointerType === 'mouse' || !this.gestures || target?.closest?.(INTERACTIVE)) return;
    const at = { x: e.clientX, y: e.clientY };
    this.fingers.set(e.pointerId, { ...at, startX: at.x, startY: at.y, startTime: e.timeStamp, trail: [{ ...at, time: e.timeStamp }], used: false, spent: false, steps: 0, dropping: -1, lowest: at.y, up: false });
  };

  private hold(id: number, button: Element, time: number): void {
    if (!this.host.playing()) return;
    const action = button.getAttribute('data-touch') as TouchAction;
    this.pressed.set(id, { action, button });
    button.toggleAttribute('data-held', true);
    this.host.press(action, true, time, id);
  }

  private release(id: number, time: number): void {
    const held = this.pressed.get(id);
    if (!held) return;
    this.pressed.delete(id);
    if (![...this.pressed.values()].some((p) => p.button === held.button)) held.button.toggleAttribute('data-held', false);
    this.host.press(held.action, false, time, id);
  }

  private readonly onMove = (e: PointerEvent): void => {
    const held = this.pressed.get(e.pointerId);
    if (held) {
      if (!SLIDE.includes(held.action)) return;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest(PAD);
      if (!over || over === held.button || !SLIDE.includes(over.getAttribute('data-touch') ?? '')) return;
      this.release(e.pointerId, e.timeStamp);
      this.hold(e.pointerId, over, e.timeStamp);
      return;
    }
    const f = this.fingers.get(e.pointerId);
    if (f) this.drag(f, e.pointerId, e.clientX, e.clientY, e.timeStamp);
  };

  private drag(f: Finger, id: number, x: number, y: number, time: number): void {
    f.trail.push({ x, y, time });
    while (f.trail.length > 2 && time - (f.trail[0]?.time ?? time) > SPEED_MS) f.trail.shift();
    const well = this.host.well();
    if (f.spent || !well) return;
    if (!this.host.playing()) {
      // What it did before the game goes on counts for nothing.
      f.x = x;
      f.y = y;
      return;
    }
    if (well.up !== f.up) {
      f.up = well.up;
      f.y = f.lowest = y;
      this.stopDropping(f, id, time);
    }
    const down = well.up ? -1 : 1;
    const from = f.trail[0] ?? { x, y, time };
    const way = (y - from.y) * down;
    const speed = way / Math.max(8, time - from.time);
    const column = Math.min(COLUMN.most, Math.max(COLUMN.least, well.column)) / this.sensitivity;
    const first = (): number => (f.steps === 0 ? Math.max(LEAST, column * FIRST_STEP) : column);
    const dx = x - f.x;
    const dy = (y - f.y) * down;

    // On its way down a finger wanders: it has to turn to the side to move the piece there.
    const sideways = f.dropping < 0 ? Math.abs(dx) >= Math.abs(dy) * 0.7 : Math.abs(x - from.x) > Math.abs(way);
    if (sideways && Math.abs(dx) >= first()) {
      const action: TouchAction = dx < 0 ? 'moveLeft' : 'moveRight';
      while (Math.abs(x - f.x) >= first()) {
        f.x += Math.sign(dx) * first();
        f.steps++;
        this.send(action, time, id);
      }
      f.used = true;
      // The way down is counted from here.
      f.y = y;
      return;
    }

    const step = Math.max(LEAST, column * DOWN_STEP);
    if (f.dropping >= 0) {
      if (!sideways) f.x = x;
      if ((y - f.lowest) * down > 0) f.lowest = y;
      if (speed >= FLICK_SPEED * 1.4 && way >= FLICK_WAY) this.flick(f, id, 'hardDrop', time);
      else if ((f.lowest - y) * down > step) {
        this.stopDropping(f, id, time);
        f.y = y;
      }
      return;
    }
    if (Math.abs(dy) < Math.abs(dx) * 1.2) return;
    if (dy >= step) {
      if (speed >= FLICK_SPEED) {
        if (dy >= FLICK_WAY) this.flick(f, id, 'hardDrop', time);
        return;
      }
      f.used = true;
      f.x = x;
      f.lowest = y;
      f.dropping = this.host.piece();
      this.host.press('softDrop', true, time, id);
    } else if (dy <= -FLICK_WAY && speed <= -FLICK_SPEED * 0.7) this.flick(f, id, 'hold', time);
  }

  private flick(f: Finger, id: number, action: TouchAction, time: number): void {
    this.stopDropping(f, id, time);
    f.used = true;
    f.spent = true;
    this.send(action, time, id);
  }

  private readonly onUp = (e: PointerEvent): void => {
    this.release(e.pointerId, e.timeStamp);
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    // A quick flick may end before it was ever seen to move.
    this.drag(f, e.pointerId, e.clientX, e.clientY, e.timeStamp);
    this.fingers.delete(e.pointerId);
    this.stopDropping(f, e.pointerId, e.timeStamp);
    if (f.used || !this.host.playing()) return;
    const way = Math.hypot(e.clientX - f.startX, e.clientY - f.startY);
    const took = e.timeStamp - f.startTime;
    if (way < LEAST && took <= TAP_MS) {
      const second = [...this.fingers.values()].find((o) => !o.used && Math.abs(o.startTime - f.startTime) <= TOGETHER_MS);
      if (second && this.host.halfTurns()) {
        // The turn is made: the other finger has no tap left.
        second.used = true;
        this.send('rotate180', e.timeStamp, e.pointerId);
        return;
      }
      const middle = this.host.well()?.middle ?? 0;
      this.send(this.tapSides && e.clientX < middle ? 'rotateCCW' : 'rotateCW', e.timeStamp, e.pointerId);
    }
  };

  private readonly onCancel = (e: PointerEvent): void => {
    this.release(e.pointerId, e.timeStamp);
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    this.stopDropping(f, e.pointerId, e.timeStamp);
  };

  /** A finger that rests is no right click. */
  private readonly onContextMenu = (e: MouseEvent): void => {
    if (this.host.playing() && (this.fingers.size > 0 || this.pressed.size > 0)) e.preventDefault();
  };
}
