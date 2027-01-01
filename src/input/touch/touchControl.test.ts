import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameAction } from '../../game/core/types';
import { TouchControl, type TouchControlHost } from './touchControl';

const COLUMN = 30;

interface Hand {
  /** Puts a finger down, moves it along (each step in `ms`), and lifts it unless told otherwise. */
  stroke(way: readonly (readonly [dx: number, dy: number, ms: number])[], options?: { at?: readonly [number, number]; stay?: boolean; id?: number }): void;
  lift(id?: number): void;
  wait(ms: number): void;
}

/** What was sent: a press and release at once as the name of the action, a hold as `name+` and `name-`. */
function setup(change: Partial<TouchControl> = {}): { sent: string[]; host: TouchControlHost & { isPlaying: boolean; up: boolean; serial: number; half: boolean }; hand: Hand; touch: TouchControl; fire: (type: string, init: object) => boolean } {
  const sent: string[] = [];
  const host = {
    isPlaying: true,
    up: false,
    serial: 1,
    half: false,
    playing: () => host.isPlaying,
    well: () => ({ column: COLUMN, middle: 200, up: host.up }),
    piece: () => host.serial,
    halfTurns: () => host.half,
    press: (action: GameAction, down: boolean) => {
      if (!down && sent[sent.length - 1] === `${action}+`) sent[sent.length - 1] = action;
      else sent.push(`${action}${down ? '+' : '-'}`);
    },
  };
  const touch = Object.assign(new TouchControl(host), change);
  const handlers = new Map<string, (e: object) => void>();
  touch.attach({ addEventListener: (type: string, h: (e: object) => void) => handlers.set(type, h) } as unknown as Window);
  let now = 1000;
  const places = new Map<number, [number, number]>();
  const fire = (type: string, init: object): boolean => {
    let prevented = false;
    handlers.get(type)?.({ pointerType: 'touch', pointerId: 1, target: null, timeStamp: now, preventDefault: () => (prevented = true), ...init });
    return prevented;
  };
  const hand: Hand = {
    stroke(way, { at = [250, 400], stay = false, id = 1 } = {}) {
      let [x, y] = at;
      fire('pointerdown', { clientX: x, clientY: y, pointerId: id });
      for (const [dx, dy, ms] of way) {
        // As a screen reports it: once every 16 ms.
        const steps = Math.max(1, Math.round(ms / 16));
        for (let i = 0; i < steps; i++) {
          now += ms / steps;
          x += dx / steps;
          y += dy / steps;
          fire('pointermove', { clientX: x, clientY: y, pointerId: id });
          touch.sync(now);
        }
      }
      places.set(id, [x, y]);
      if (!stay) hand.lift(id);
    },
    lift(id = 1) {
      const [x, y] = places.get(id) ?? [0, 0];
      now += 8;
      fire('pointerup', { clientX: x, clientY: y, pointerId: id });
    },
    wait(ms) {
      for (let t = 0; t < ms; t += 16) {
        now += 16;
        touch.sync(now);
      }
    },
  };
  return { sent, host, hand, touch, fire };
}

describe('a finger on the screen', () => {
  it('turns the piece with a tap: to the right, or to the left on that side of the well', () => {
    const { sent, hand, touch } = setup();
    hand.stroke([[2, -3, 80]], { at: [250, 700] });
    hand.stroke([], { at: [90, 300] });
    expect(sent).toEqual(['rotateCW', 'rotateCCW']);
    touch.tapSides = false;
    hand.stroke([], { at: [90, 300] });
    expect(sent[2]).toBe('rotateCW');
  });

  it('turns the piece half round with a tap of two, where the game allows that', () => {
    const { sent, host, hand } = setup();
    const both = (between: number, at: readonly [number, number] = [90, 420]): void => {
      hand.stroke([], { id: 1, stay: true });
      hand.wait(between);
      hand.stroke([], { id: 2, at, stay: true });
      hand.wait(64);
      hand.lift(2);
      hand.lift(1);
    };
    both(32);
    expect(sent, 'two taps, one on each side').toEqual(['rotateCCW', 'rotateCW']);
    sent.length = 0;
    host.half = true;
    both(32);
    both(0, [300, 500]);
    expect(sent).toEqual(['rotate180', 'rotate180']);
    // One that taps while another rests is a tap of its own.
    sent.length = 0;
    both(260);
    expect(sent).toEqual(['rotateCCW', 'rotateCW']);
    // And one that goes on to move the piece still does.
    sent.length = 0;
    hand.stroke([], { id: 1, stay: true });
    hand.stroke([], { id: 2 });
    hand.stroke([[COLUMN * 1.7, 0, 300]], { id: 1 });
    expect(sent).toEqual(['rotate180', 'moveRight', 'moveRight']);
  });

  it('does nothing when it only rests', () => {
    const { sent, hand } = setup();
    hand.stroke([[1, 1, 700]]);
    expect(sent).toEqual([]);
  });

  it('takes the piece along, column by column, and back', () => {
    const { sent, hand } = setup();
    hand.stroke([[COLUMN * 3.7, 10, 400]], { stay: true });
    expect(sent).toEqual(Array(4).fill('moveRight'));
    hand.stroke([], { id: 2, at: [300, 300] });
    expect(sent.pop()).toBe('rotateCW');
    sent.length = 0;
    // The first finger is still there: its way back is counted from its last step.
    hand.stroke([[-COLUMN * 2.7, 0, 300]], { id: 3 });
    expect(sent).toEqual(Array(3).fill('moveLeft'));
  });

  it('moves further for less when it is set to be more sensitive', () => {
    const { sent, hand, touch } = setup();
    touch.sensitivity = 2;
    hand.stroke([[COLUMN * 3, 0, 400]]);
    expect(sent.length).toBeGreaterThanOrEqual(6);
  });

  it('drops softly while it goes down slowly, until it is lifted or goes back up', () => {
    const { sent, hand } = setup();
    hand.stroke([[4, 60, 400]], { stay: true });
    expect(sent).toEqual(['softDrop+']);
    hand.wait(300);
    expect(sent).toEqual(['softDrop+']);
    hand.lift();
    expect(sent).toEqual(['softDrop']);

    sent.length = 0;
    hand.stroke([[0, 60, 400], [0, -40, 300]], { stay: true });
    expect(sent).toEqual(['softDrop']);
  });

  it('wanders a little on its way down without moving the piece, and moves it when it turns', () => {
    const { sent, hand } = setup();
    hand.stroke([[45, 300, 900]], { stay: true });
    expect(sent).toEqual(['softDrop+']);
    hand.stroke([[0, 60, 300], [70, 0, 200]], { id: 2 });
    expect(sent.filter((a) => a === 'moveRight')).toHaveLength(2);
  });

  it('drops at once with a flick, once, however long it is', () => {
    const { sent, hand } = setup();
    hand.stroke([[8, 260, 110]]);
    expect(sent).toEqual(['hardDrop']);
    // Gone before the screen has seen it move.
    const { sent: quick, fire } = setup();
    fire('pointerdown', { clientX: 250, clientY: 300, timeStamp: 100 });
    fire('pointerup', { clientX: 252, clientY: 380, timeStamp: 140 });
    expect(quick).toEqual(['hardDrop']);
  });

  it('may move the piece and drop it without letting go', () => {
    const { sent, hand } = setup();
    hand.stroke([[-COLUMN * 2, 0, 250], [0, 140, 70]]);
    expect(sent).toEqual(['moveLeft', 'moveLeft', 'hardDrop']);
  });

  it('holds the piece with a flick up', () => {
    const { sent, hand } = setup();
    hand.stroke([[5, -120, 90]]);
    expect(sent).toEqual(['hold']);
    hand.stroke([[0, -100, 700]]);
    expect(sent).toEqual(['hold']);
  });

  it('starts dropping when it stops after a short quick way down', () => {
    const { sent, hand } = setup();
    hand.stroke([[0, 34, 24]], { stay: true });
    expect(sent).toEqual([]);
    hand.wait(120);
    expect(sent).toEqual(['softDrop+']);
  });

  it('lets the next piece fall as it does by itself', () => {
    const { sent, host, hand } = setup();
    hand.stroke([[0, 60, 400]], { stay: true });
    host.serial = 2;
    hand.wait(200);
    expect(sent).toEqual(['softDrop']);
  });

  it('goes the way the pieces fall in a well that stands on its head', () => {
    const { sent, host, hand } = setup();
    host.up = true;
    hand.stroke([[0, -160, 80]]);
    hand.stroke([[0, 160, 80]]);
    hand.stroke([[0, -60, 400]], { stay: true });
    expect(sent).toEqual(['hardDrop', 'hold', 'softDrop+']);
    // Turned back while the finger is down: it starts anew.
    host.up = false;
    hand.wait(32);
    expect(sent[2]).toBe('softDrop');
  });

  it('counts nothing while no game runs, and leaves buttons and menus alone', () => {
    const { sent, host, hand, fire, touch } = setup();
    host.isPlaying = false;
    hand.stroke([[200, 0, 200]], { stay: true });
    host.isPlaying = true;
    hand.wait(48);
    hand.lift();
    fire('pointerdown', { clientX: 250, clientY: 300, target: { closest: (s: string) => (s.includes('button') ? {} : null) } });
    fire('pointerup', { clientX: 250, clientY: 300 });
    fire('pointerdown', { clientX: 250, clientY: 300, pointerType: 'mouse' });
    fire('pointerup', { clientX: 250, clientY: 300, pointerType: 'mouse' });
    touch.gestures = false;
    hand.stroke([[90, 0, 200]]);
    expect(sent).toEqual([]);
  });

  it('is kept from the browser on the game, where a flick would swallow the next tap, but not in menus', () => {
    const { fire } = setup();
    const inside = (what: string): object => ({ closest: (s: string) => (s.split(', ').includes(what) ? {} : null) });
    expect(fire('touchstart', { cancelable: true, target: inside('#scene') })).toBe(true);
    expect(fire('touchstart', { cancelable: true, target: inside('.hud') })).toBe(true);
    expect(fire('touchstart', { cancelable: true, target: inside('.menu-screen') })).toBe(false);
    // One that already scrolls something cannot be taken away any more.
    expect(fire('touchstart', { cancelable: false, target: inside('#scene') })).toBe(false);
  });

  it('lets go when the browser takes the finger away', () => {
    const { sent, hand, fire } = setup();
    hand.stroke([[0, 60, 400]], { stay: true });
    fire('pointercancel', {});
    expect(sent).toEqual(['softDrop']);
  });
});

describe('buttons on the screen', () => {
  const button = (action: string): { held: boolean; el: object } => {
    const b = { held: false, el: {} };
    b.el = { getAttribute: () => action, toggleAttribute: (_: string, on: boolean) => (b.held = on), closest: (s: string) => (s === '[data-touch]' ? b.el : null) };
    return b;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('are held like keys', () => {
    const { sent, fire, touch } = setup();
    touch.gestures = false;
    const left = button('moveLeft');
    expect(fire('pointerdown', { target: left.el })).toBe(true);
    expect([sent, left.held]).toEqual([['moveLeft+'], true]);
    fire('pointerup', {});
    expect([sent, left.held]).toEqual([['moveLeft'], false]);
  });

  it('let a finger slide from one to the other, but not to those that do something at once', () => {
    const { sent, fire } = setup();
    const [left, right, drop] = [button('moveLeft'), button('moveRight'), button('hardDrop')];
    let under: object | null = left.el;
    vi.stubGlobal('document', { elementFromPoint: () => under });
    fire('pointerdown', { target: left.el });
    under = right.el;
    fire('pointermove', { clientX: 80, clientY: 700 });
    expect([left.held, right.held]).toEqual([false, true]);
    under = drop.el;
    fire('pointermove', { clientX: 300, clientY: 700 });
    under = null;
    fire('pointermove', { clientX: 300, clientY: 100 });
    fire('pointerup', {});
    expect(sent).toEqual(['moveLeft', 'moveRight']);
  });

  it('do nothing while the game stands still', () => {
    const { sent, host, fire } = setup();
    host.isPlaying = false;
    fire('pointerdown', { target: button('hardDrop').el });
    fire('pointerup', {});
    expect(sent).toEqual([]);
  });
});
