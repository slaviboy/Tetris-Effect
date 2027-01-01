import type { CDPSession, Locator, Page } from '@playwright/test';
import { test, expect, autoplay, chooseMenus, coverAGap, hooks } from './fixtures';

interface Point {
  readonly x: number;
  readonly y: number;
}
interface Rect extends Point {
  readonly w: number;
  readonly h: number;
}

const PHONE = { width: 390, height: 844 };
const SIDEWAYS = { width: 844, height: 390 };
/** What a thumb needs at least. */
const THUMB = 44;

/** A hand on the glass. Its fingers go down, from place to place and up again; the browser sees the touches a phone would send. */
class Hand {
  private readonly fingers = new Map<number, Point>();

  private constructor(
    private readonly page: Page,
    private readonly cdp: CDPSession,
  ) {}

  static async of(page: Page): Promise<Hand> {
    return new Hand(page, await page.context().newCDPSession(page));
  }

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd'): Promise<unknown> {
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...this.fingers].map(([id, at]) => ({ ...at, id })) });
  }

  async down(at: Point, finger = 0): Promise<void> {
    this.fingers.set(finger, at);
    await this.send('touchStart');
  }

  /** So many steps on the way there, with a pause before each. */
  async move(to: Point, steps: number, pause: number, finger = 0): Promise<void> {
    const from = this.fingers.get(finger) ?? to;
    for (let i = 1; i <= steps; i++) {
      if (pause > 0) await this.page.waitForTimeout(pause);
      this.fingers.set(finger, { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps });
      await this.send('touchMove');
    }
  }

  async up(finger = 0): Promise<void> {
    this.fingers.delete(finger);
    await this.send('touchEnd');
  }

  /** As fast as a hand flicks: a hundred pixels in a few hundredths of a second. */
  async flick(from: Point, by: number): Promise<void> {
    await this.down(from);
    await this.move({ x: from.x, y: from.y + by }, 3, 0);
    await this.up();
  }
}

const middleOf = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

async function openWithAFinger(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.getByTestId('boot-start')).toHaveText('Tap to begin');
  await page.getByTestId('boot-start').tap();
  await expect(page.getByTestId('main-menu')).toBeVisible();
}

/** Into a game by its cards, as a player goes. */
async function play(page: Page, mode = 'marathon'): Promise<void> {
  await page.getByTestId('menu-play').tap();
  await page.getByTestId(`mode-${mode}`).tap();
  await page.getByTestId('setup-start').tap();
  await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 45_000 }).toBe('running');
  await expect.poll(() => hooks<boolean>(page, 'h.shell.session.engine.active !== null')).toBe(true);
}

const well = (page: Page): Promise<Rect> => hooks<Rect>(page, 'h.shell.renderSystem.boardRect()');
const pieces = (page: Page): Promise<number> => hooks<number>(page, 'h.shell.session.engine.stats.pieces');
const rotation = (page: Page): Promise<number> => hooks<number>(page, 'h.shell.session.engine.active?.rotation');
const held = (page: Page): Promise<string | null> => hooks<string | null>(page, 'h.shell.session.engine.hold');
const left = (page: Page): Promise<number> => hooks<number>(page, 'Math.min(...h.shell.session.engine.activeCells().map((c) => c.x))');
const right = (page: Page): Promise<number> => hooks<number>(page, 'Math.max(...h.shell.session.engine.activeCells().map((c) => c.x))');
const low = (page: Page): Promise<number> => hooks<number>(page, 'Math.min(...h.shell.session.engine.activeCells().map((c) => c.y))');

/** The O piece looks the same whichever way it is turned: another one is needed to see a turn. */
async function notTheSquare(page: Page, hold: () => Promise<void>): Promise<void> {
  if ((await hooks<string>(page, 'h.shell.session.engine.active.type')) !== 'O') return;
  await hold();
  await expect.poll(() => held(page)).toBe('O');
}

async function box(at: Locator): Promise<Rect> {
  const b = await at.boundingBox();
  if (!b) throw new Error('not on the screen');
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

/** Within the window, and large enough for a thumb. */
async function expectToHit(at: Locator, size: { width: number; height: number }): Promise<void> {
  await expect(at).toBeVisible();
  const b = await box(at);
  expect(b.w, 'width').toBeGreaterThanOrEqual(THUMB - 0.5);
  expect(b.h, 'height').toBeGreaterThanOrEqual(THUMB - 0.5);
  expect(b.x, 'left edge').toBeGreaterThanOrEqual(0);
  expect(b.y, 'top edge').toBeGreaterThanOrEqual(0);
  expect(b.x + b.w, 'right edge').toBeLessThanOrEqual(size.width + 0.5);
  expect(b.y + b.h, 'bottom edge').toBeLessThanOrEqual(size.height + 0.5);
}

/** What can be pressed on this screen and is too small for a finger. */
const tooSmall = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll('button, select, input:not([type=file]), [data-focusable], [role="radio"]')]
      .map((e) => ({ e, b: e.getBoundingClientRect() }))
      .filter(({ b }) => b.width > 0 && b.height > 0 && (b.width < 40 || b.height < 40))
      .map(({ e, b }) => `${e.className} "${(e.textContent ?? '').trim().slice(0, 20)}" ${Math.round(b.width)}x${Math.round(b.height)}`),
  );

/** How far the page is wider than the window. */
const sticksOut = (page: Page): Promise<number> => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const apart = (a: Rect, b: Rect): boolean => a.x + a.w <= b.x + 1 || b.x + b.w <= a.x + 1 || a.y + a.h <= b.y + 1 || b.y + b.h <= a.y + 1;

test.describe('a phone held upright', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('fingers play anywhere on the screen: drag, tap, pull down, flick down, flick up', async ({ page }) => {
    await openWithAFinger(page);
    await play(page);
    const hand = await Hand.of(page);
    const r = await well(page);
    const middle: Point = { x: r.x + r.w / 2, y: r.y + r.h * 0.55 };

    // What the fingers do is written there for the first pieces, and no buttons stand in the way.
    await expect(page.getByTestId('gesture-hint')).toBeVisible();
    await expect(page.getByTestId('touch-pad')).toHaveCount(0);

    // The piece goes with the finger, wall to wall, without the finger being lifted.
    await hand.down(middle);
    await hand.move({ x: 8, y: middle.y }, 12, 16);
    await expect.poll(() => left(page)).toBe(0);
    await hand.move({ x: PHONE.width - 4, y: middle.y + 6 }, 20, 16);
    await expect.poll(() => right(page)).toBe(9);
    await hand.up();
    expect(await pieces(page), 'a drag drops nothing').toBe(0);

    // A tap right of the middle turns it right, one on the left turns it back.
    await notTheSquare(page, () => hand.flick(middle, -180));
    const turn = await rotation(page);
    await page.touchscreen.tap(r.x + r.w * 0.8, middle.y);
    await expect.poll(() => rotation(page)).toBe((turn + 1) % 4);
    await page.touchscreen.tap(r.x + r.w * 0.2, middle.y);
    await expect.poll(() => rotation(page)).toBe(turn);

    // A flick down drops it at once.
    const before = await pieces(page);
    await hand.flick(middle, 200);
    await expect.poll(() => pieces(page)).toBe(before + 1);

    // A finger that goes down slowly lets it fall fast: at this level it would take twenty seconds by itself.
    await expect.poll(() => low(page)).toBeGreaterThan(12);
    await hand.down(middle);
    await hand.move({ x: middle.x, y: middle.y + 70 }, 7, 40);
    await expect.poll(() => pieces(page), { timeout: 5_000 }).toBe(before + 2);
    // The one after it does not, though the finger still rests there.
    await page.waitForTimeout(700);
    expect(await pieces(page)).toBe(before + 2);
    expect(await low(page)).toBeGreaterThan(12);
    await hand.up();

    // A flick up puts it aside.
    if ((await held(page)) === null) {
      await hand.flick({ x: middle.x, y: r.y + r.h * 0.7 }, -200);
      await expect.poll(() => held(page)).not.toBeNull();
    }

    // The pause button is hit and moves nothing, right after a flick and with another finger on the glass.
    const at = await left(page);
    await expectToHit(page.getByTestId('hud-pause'), PHONE);
    await hand.down({ x: middle.x, y: r.y + r.h * 0.8 });
    await hand.down(middleOf(await box(page.getByTestId('hud-pause'))), 1);
    await expect(page.getByTestId('pause-resume')).toBeVisible();
    await hand.up(1);
    await hand.up();
    expect(await left(page)).toBe(at);
    await page.getByTestId('pause-resume').tap();
    await expect.poll(() => hooks<string>(page, 'h.shell.session.status')).toBe('running');

    // The first tap after a flick counts, also in the menu that comes after it.
    await hand.flick(middle, 200);
    await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
    await expect(page.getByTestId('results-menu')).toBeVisible();
    await page.getByTestId('results-menu').tap();
    await expect(page.getByTestId('main-menu')).toBeVisible();
  });

  test('mute and pause have a corner each, and the numbers fit between them however long they get', async ({ page }) => {
    await openWithAFinger(page);
    await play(page);
    const speaker = page.getByTestId('hud-mute');
    const pause = page.getByTestId('hud-pause');
    for (const width of [412, 390, 360, 320]) {
      await page.setViewportSize({ width, height: PHONE.height });
      for (const score of [0, 1_234_567]) {
        await page.evaluate((s) => Object.assign((window as unknown as { __GAME__: { shell: { session: { engine: object } } } }).__GAME__.shell.session.engine, { score: s, lines: s ? 149 : 0 }), score);
        await expect(page.getByTestId('hud-score')).toHaveText(score.toLocaleString('en-US'));
        for (const button of [speaker, pause]) await expectToHit(button, { width, height: PHONE.height });
        const row: readonly [string, Rect][] = [
          ['mute', await box(speaker)],
          ...(await page.locator('.hud-numbers .hud-stat').evaluateAll((all) => all.map((e) => {
            const b = e.getBoundingClientRect();
            return [e.className, { x: b.x, y: b.y, w: b.width, h: b.height }] as [string, { x: number; y: number; w: number; h: number }];
          }))),
          ['pause', await box(pause)],
        ];
        expect(row.length, 'score, level, lines and time').toBe(6);
        for (let i = 1; i < row.length; i++) expect(row[i]![1].x - row[i - 1]![1].x - row[i - 1]![1].w, `${row[i - 1]![0]} and ${row[i]![0]}, ${width} wide, score ${score}`).toBeGreaterThanOrEqual(3);
      }
    }
    await page.setViewportSize(PHONE);

    // Without any numbers there is nothing to fit, and they are as large as ever when they come back.
    const large = (): Promise<number> => page.getByTestId('hud-level').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const numbers = (on: boolean): Promise<void> => page.evaluate((v) => (window as unknown as { __GAME__: { updateSection(s: string, p: object): void } }).__GAME__.updateSection('interface', { showScore: v, showLevel: v, showLines: v, showTime: v }), on);
    await page.evaluate(() => Object.assign((window as unknown as { __GAME__: { shell: { session: { engine: object } } } }).__GAME__.shell.session.engine, { score: 0, lines: 0 }));
    await expect(page.getByTestId('hud-score')).toHaveText('0');
    const usual = await large();
    await numbers(false);
    await expect(page.locator('.hud-numbers .hud-stat')).toHaveCount(0);
    await numbers(true);
    await expect.poll(large).toBeCloseTo(usual, 1);

    // A tap on the speaker is none for the piece.
    await notTheSquare(page, () => hooks(page, "h.shell.session.engine.active.type === 'O' && h.shell.session.handleAction('hold', true, performance.now())"));
    const [turn, at] = [await rotation(page), await left(page)];
    await speaker.tap();
    await expect(speaker).toHaveAttribute('aria-pressed', 'true');
    expect(await hooks<boolean>(page, 'h.getSettings().audio.muted')).toBe(true);
    await speaker.tap();
    await expect(speaker).toHaveAttribute('aria-pressed', 'false');
    expect([await rotation(page), await left(page), await pieces(page)]).toEqual([turn, at, 0]);
  });

  for (const [mode, columns] of [['hexagons', 11], ['triangles', 8]] as const) {
    test(`${mode}: a piece goes with the finger from column to column, and a tap turns it by a sixth, one with two fingers by a half`, async ({ page }) => {
      await openWithAFinger(page);
      await play(page, mode);
      const hand = await Hand.of(page);
      const r = await well(page);
      expect(r.x, 'the whole well is on the screen').toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(PHONE.width);
      const middle: Point = { x: r.x + r.w / 2, y: r.y + r.h * 0.55 };
      const across = (pick: 'min' | 'max'): Promise<number> => hooks<number>(page, `Math.${pick}(...h.shell.session.engine.activeCells().map((c) => c.x))`);
      await hand.down(middle);
      await hand.move({ x: 8, y: middle.y }, 12, 16);
      await expect.poll(() => across('min')).toBe(0);
      await hand.move({ x: PHONE.width - 4, y: middle.y + 6 }, 20, 16);
      await expect.poll(() => across('max')).toBe(columns - 1);
      await hand.up();
      // A column of the well for each column of the finger's way; the first step comes sooner, after six tenths of one.
      const at = await across('max');
      const column = Math.min(42, Math.max(24, r.w / columns));
      await hand.down(middle);
      await hand.move({ x: middle.x - column * 2.9, y: middle.y }, 12, 16);
      await hand.up();
      await expect.poll(() => across('max')).toBe(at - 3);
      const turn = await rotation(page);
      await page.touchscreen.tap(r.x + r.w * 0.8, middle.y);
      await expect.poll(() => rotation(page)).toBe((turn + 1) % 6);
      await hand.down({ x: r.x + r.w * 0.3, y: middle.y });
      await hand.down({ x: r.x + r.w * 0.7, y: middle.y + 30 }, 1);
      await hand.up(1);
      await hand.up();
      await expect.poll(() => rotation(page)).toBe((turn + 4) % 6);
      // Who plays with buttons has one for it, beside the one that drops.
      await page.evaluate(() => (window as unknown as { __GAME__: { updateSection(s: string, p: object): void } }).__GAME__.updateSection('touch', { controls: 'buttons' }));
      for (const action of ['rotateCCW', 'rotateCW', 'rotate180', 'hardDrop']) await expectToHit(page.getByTestId(`touch-${action}`), PHONE);
      await page.getByTestId('touch-rotate180').tap();
      await expect.poll(() => rotation(page)).toBe((turn + 1) % 6);
      expect(await pieces(page), 'nothing was dropped').toBe(0);
      await page.evaluate(() => (window as unknown as { __GAME__: { updateSection(s: string, p: object): void } }).__GAME__.updateSection('touch', { controls: 'gestures' }));
      await autoplay(page, 14);
      await page.screenshot({ path: `test-results/modes/${mode}-phone.png` });
    });
  }

  test('a flick goes through blocks once that is switched on in the pause menu', async ({ page }) => {
    await openWithAFinger(page);
    await play(page);
    await coverAGap(page);
    expect(await hooks<number>(page, 'h.shell.session.engine.ghostY()')).toBe(3);
    await page.getByTestId('hud-pause').tap();
    await page.getByTestId('pause-settings').tap();
    const row = page.getByTestId('setting-gameplay-dropThrough');
    await row.scrollIntoViewIfNeeded();
    await expectToHit(row, PHONE);
    await row.locator('select').selectOption({ label: 'All modes' });
    await page.getByTestId('settings-close').tap();
    await page.getByTestId('pause-resume').tap();
    await expect.poll(() => hooks<string>(page, 'h.shell.session.status'), { timeout: 15_000 }).toBe('running');
    expect(await hooks<number>(page, 'h.shell.session.engine.ghostY()')).toBe(0);
    const hand = await Hand.of(page);
    await hand.flick(middleOf(await well(page)), 220);
    await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.stats.through')).toBe(1);
    await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.lines')).toBe(2);
  });

  test('buttons for the thumbs: chosen in the settings, pressed, held and slid across', async ({ page }) => {
    await openWithAFinger(page);
    await page.getByTestId('menu-settings').tap();
    await page.getByRole('tab', { name: 'Touch', exact: true }).tap();
    await page.getByTestId('setting-touch-controls').locator('select').selectOption({ label: 'Buttons' });
    await expect.poll(() => hooks<string>(page, 'h.getSettings().touch.controls')).toBe('buttons');
    // What only fingers without buttons need is gone, what buttons need is there.
    await expect(page.getByTestId('setting-touch-sensitivity')).toHaveCount(0);
    await expect(page.getByTestId('setting-touch-buttonSize')).toBeVisible();
    await expectToHit(page.getByTestId('settings-close'), PHONE);
    await page.getByTestId('settings-close').tap();

    await play(page);
    const pad = page.getByTestId('touch-pad');
    await expect(pad).toBeVisible();
    await expect(page.getByTestId('gesture-hint')).toHaveCount(0);
    await expect(page.getByTestId('touch-rotate180'), 'only where a game has half a turn').toHaveCount(0);
    const r = await well(page);
    const buttons = ['moveLeft', 'moveRight', 'softDrop', 'hold', 'rotateCCW', 'rotateCW', 'hardDrop'].map((a) => page.getByTestId(`touch-${a}`));
    for (const b of buttons) {
      await expectToHit(b, PHONE);
      expect(apart(await box(b), r), 'beside the well').toBe(true);
    }

    // One tap, one column.
    const start = await left(page);
    await page.getByTestId('touch-moveLeft').tap();
    await expect.poll(() => left(page)).toBe(start - 1);

    // Held, it repeats like a key; without being lifted the finger slides over to the other direction.
    const hand = await Hand.of(page);
    await hand.down(middleOf(await box(page.getByTestId('touch-moveLeft'))));
    await expect(page.getByTestId('touch-moveLeft')).toHaveAttribute('data-held', '');
    await expect.poll(() => left(page)).toBe(0);
    await hand.move(middleOf(await box(page.getByTestId('touch-moveRight'))), 6, 16);
    await expect.poll(() => right(page)).toBe(9);
    await hand.up();
    await expect(page.locator('.thumb-button[data-held]')).toHaveCount(0);

    await notTheSquare(page, () => page.getByTestId('touch-hold').tap());
    const turn = await rotation(page);
    await page.getByTestId('touch-rotateCW').tap();
    await expect.poll(() => rotation(page)).toBe((turn + 1) % 4);
    await page.getByTestId('touch-rotateCCW').tap();
    await expect.poll(() => rotation(page)).toBe(turn);
    const before = await pieces(page);
    await page.getByTestId('touch-hardDrop').tap();
    await expect.poll(() => pieces(page)).toBe(before + 1);
    if ((await held(page)) === null) {
      await page.getByTestId('touch-hold').tap();
      await expect.poll(() => held(page)).not.toBeNull();
    }

    // With buttons alone, a finger elsewhere does nothing.
    const at = await left(page);
    await hand.down({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    await hand.move({ x: r.x + 4, y: r.y + r.h / 2 }, 8, 12);
    await hand.up();
    await page.waitForTimeout(120);
    expect(await left(page)).toBe(at);
  });

  for (const style of ['classic', 'new'] as const) {
    test(`every menu has its way back, keeps within the screen and can be read (${style} menus)`, async ({ page }) => {
      await openWithAFinger(page);
      await chooseMenus(page, style);
      for (const item of ['menu-voyage', 'menu-play', 'menu-creator', 'menu-music', 'menu-progress', 'menu-highscores', 'menu-settings', 'menu-credits']) {
        await page.getByTestId(item).tap();
        await expect(page.getByTestId('main-menu')).toHaveCount(0);
        const way = item === 'menu-settings' ? page.getByTestId('settings-close') : page.getByRole('button', { name: 'Back', exact: true });
        await expectToHit(way, PHONE);
        expect(await sticksOut(page), `${item}: nothing sticks out`).toBeLessThanOrEqual(0);
        expect(await tooSmall(page), item).toEqual([]);
        await way.tap();
        await expect(page.getByTestId('main-menu')).toBeVisible();
      }
    });
  }

  test('no row of the settings lies over the next one, in no tab', async ({ page }) => {
    await openWithAFinger(page);
    await page.getByTestId('menu-settings').tap();
    const tabs = await page.getByRole('tab').allTextContents();
    expect(tabs).toContain('Touch');
    for (const name of tabs) {
      await page.getByRole('tab', { name, exact: true }).first().tap();
      const over = await page.evaluate(() => {
        const rows = [...document.querySelectorAll('.settings-rows > *')].map((e) => e.getBoundingClientRect()).filter((b) => b.height > 0);
        const wideOnes = rows.filter((b) => b.left < -1 || b.right > window.innerWidth + 1).length;
        return { overlaps: rows.slice(1).filter((b, i) => b.top < (rows[i] as DOMRect).bottom - 1).length, wideOnes };
      });
      expect(over, name).toEqual({ overlaps: 0, wideOnes: 0 });
      expect(await tooSmall(page), name).toEqual([]);
    }
  });

  test('Voyage: a tap shows an area, a button sets out', async ({ page }) => {
    await openWithAFinger(page);
    await page.getByTestId('menu-voyage').tap();
    const areas = page.locator('.area-card');
    await areas.nth(2).tap();
    await expect(areas.nth(2)).toHaveClass(/is-current/);
    expect(await hooks<string>(page, 'h.appStore.getState().screen'), 'still choosing').toBe('voyage');
    await expectToHit(page.getByTestId('voyage-start'), PHONE);
    await page.getByTestId('voyage-start').tap();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 45_000 }).toBe('running');
    await expect(areas, 'the menu is gone').toHaveCount(0);
    await expect(page.getByTestId('hud-voyage')).toBeVisible();
  });
});

test.describe('a phone held sideways', () => {
  test.use({ viewport: SIDEWAYS, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test('the well stands between the thumbs, and nothing lies over it', async ({ page }) => {
    await openWithAFinger(page);
    await page.evaluate(() => (window as unknown as { __GAME__: { updateSection(s: string, p: object): void } }).__GAME__.updateSection('touch', { controls: 'both' }));
    await play(page);
    const r = await well(page);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBeLessThanOrEqual(SIDEWAYS.height);
    for (const a of ['moveLeft', 'moveRight', 'softDrop', 'hold', 'rotateCCW', 'rotateCW', 'hardDrop']) {
      const b = page.getByTestId(`touch-${a}`);
      await expectToHit(b, SIDEWAYS);
      expect(apart(await box(b), r), a).toBe(true);
    }
    for (const id of ['hud-score', 'hud-level', 'hud-lines', 'hud-time']) {
      const number = await box(page.getByTestId(id));
      expect(apart(number, r), id).toBe(true);
      expect(apart(number, await box(page.getByTestId('touch-moveRight'))), `${id} above the thumb`).toBe(true);
    }
    // Mute stands beside Pause, far enough away for a finger.
    const [speaker, pause] = [await box(page.getByTestId('hud-mute')), await box(page.getByTestId('hud-pause'))];
    for (const id of ['hud-mute', 'hud-pause']) await expectToHit(page.getByTestId(id), SIDEWAYS);
    expect(pause.x - speaker.x - speaker.w).toBeGreaterThanOrEqual(12);
    expect(apart(speaker, r)).toBe(true);
    // Both at once: a finger on the well and the thumbs on their buttons.
    const start = await left(page);
    await page.getByTestId('touch-moveLeft').tap();
    await expect.poll(() => left(page)).toBe(start - 1);
    const hand = await Hand.of(page);
    await hand.flick({ x: r.x + r.w / 2, y: r.y + r.h * 0.3 }, 160);
    await expect.poll(() => pieces(page)).toBe(1);
  });
});

for (const [name, viewport, touch] of [
  ['a phone', PHONE, true],
  ['a phone held sideways', SIDEWAYS, true],
  ['a small window', { width: 1024, height: 768 }, false],
  ['a large window', { width: 1600, height: 900 }, false],
] as const) {
  test.describe(`a replay on ${name}`, () => {
    test.use({ viewport, hasTouch: touch, isMobile: touch });

    test('its controls stand under the well, all within reach', async ({ page }) => {
      const press = (id: string): Promise<void> => (touch ? page.getByTestId(id).tap() : page.getByTestId(id).click());
      await page.goto('./');
      await press('boot-start');
      await press('menu-play');
      await press('mode-marathon');
      await press('setup-start');
      await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 45_000 }).toBe('running');
      await autoplay(page, 12);
      await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
      await press('results-replay');
      const bar = page.getByTestId('replay-bar');
      await expect(bar).toBeVisible({ timeout: 45_000 });
      await expect.poll(async () => (await box(bar)).y - ((await well(page)).y + (await well(page)).h), { message: 'the bar is under the well' }).toBeGreaterThanOrEqual(-1);
      for (const id of ['back', 'pause', 'forward', 'speed', 'restart', 'close']) {
        const b = await box(page.getByTestId(`replay-${id}`));
        expect(b.x, id).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w, id).toBeLessThanOrEqual(viewport.width);
        expect(b.y + b.h, id).toBeLessThanOrEqual(viewport.height);
        expect(b.h, id).toBeGreaterThanOrEqual(touch ? 40 : 30);
      }
      await press('replay-close');
      await expect(bar).toHaveCount(0);
    });
  });
}
