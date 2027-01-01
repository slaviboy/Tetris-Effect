import { test as base, expect, type Locator, type Page } from '@playwright/test';

/** Fails the test on any console error or uncaught page error. */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
      });
      page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
      await use(errors);
      expect(errors, 'no console errors or page errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Loads the app and passes the boot screen. */
export async function openMenu(page: Page, query = ''): Promise<void> {
  await page.goto(`./${query}`);
  await page.getByTestId('boot-start').click();
  await expect(page.getByTestId('main-menu')).toBeVisible();
}

/** Loads the app like `openMenu`, with the new menus (Settings, Interface, Menu style): a card for every mode. */
export async function openNewMenu(page: Page): Promise<void> {
  await openMenu(page);
  await chooseMenus(page, 'new');
}

/** Puts on one of the two styles of menus, and saves it at once: a page that is loaded again begins with it. */
export async function chooseMenus(page: Page, menuStyle: 'classic' | 'new'): Promise<void> {
  await page.evaluate((style) => {
    const { __GAME__: h } = window as unknown as { __GAME__: { updateSection(s: string, p: unknown): void; shell: { flushSettings(): void } } };
    h.updateSection('interface', { menuStyle: style });
    h.shell.flushSettings();
  }, menuStyle);
}

/**
 * The worlds themselves behind the menus instead of their pictures (Settings, Interface): for tests
 * that look at a world without a game. Under a picture none is built.
 */
export async function showLiveWorlds(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __GAME__: { updateSection(s: string, p: unknown): void } }).__GAME__.updateSection('interface', { liveWorldPreviews: true }));
}

/** Evaluates against the dev/test debug hooks. */
export async function hooks<T>(page: Page, fn: string): Promise<T> {
  // Undefined until the app has installed its hooks, so early polls retry instead of throwing.
  return page.evaluate(`(() => { const h = window.__GAME__; if (!h) return undefined; return ${fn}; })()`) as Promise<T>;
}

/**
 * Moves the pointer aside and lets it rest, as a keyboard player's would. One that has just moved
 * (a click counts) takes the focus from any card that a list opens or scrolls under it.
 */
export async function restPointer(page: Page): Promise<void> {
  await page.mouse.move(4, 4);
  await page.waitForTimeout(200);
}

/**
 * The tests that go through every world or every track are cut into this many, and none needs
 * another. Those of the tracks can run side by side; those of the worlds (tagged @worlds) build one
 * after the other as fast as they can, which takes 4 to 7 GB of memory, and stay alone.
 */
export const PARTS = [1, 2, 3, 4] as const;

/** With `PW_WORLDS=sundog-coast,moving-sands` those tests look at these worlds only: the ones that changed. */
export function askedFor(ids: readonly string[]): string[] {
  const wanted = process.env.PW_WORLDS?.split(',').map((w) => w.trim()).filter(Boolean) ?? [];
  const strangers = wanted.filter((w) => !ids.includes(w));
  if (strangers.length > 0) throw new Error(`PW_WORLDS names no world: ${strangers.join(', ')}`);
  return wanted.length > 0 ? ids.filter((id) => wanted.includes(id)) : [...ids];
}

/** What one of the parts takes of a list. */
export function partOf<T>(all: readonly T[], part: (typeof PARTS)[number]): T[] {
  return all.filter((_, i) => i % PARTS.length === part - 1);
}

/**
 * A test that builds one world after the other as fast as it can piles up what the last ones held,
 * gigabytes of it, until the browser finds the time to clear it away; others use this machine as well.
 */
export async function collectGarbage(page: Page): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.detach();
}

/** Lets go of the worlds that are kept ready off the screen, and of everything they held. */
export async function letGoOfWorlds(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __GAME__: { shell: { renderSystem: { environments: { clearCache(): void } } } } }).__GAME__.shell.renderSystem.environments.clearCache());
  await collectGarbage(page);
}

/** Lets the built-in AI play the current session quickly by injecting timed inputs. */
export async function autoplay(page: Page, pieces: number): Promise<void> {
  await page.evaluate(async (n) => {
    const h = (window as unknown as { __GAME__: { shell: { session: unknown; aiStep: () => boolean } } }).__GAME__;
    for (let i = 0; i < n; i++) {
      if (!h.shell.aiStep()) break;
      await new Promise((r) => setTimeout(r, 20));
    }
  }, pieces);
}

import { PNG } from 'pngjs';

/** Screenshot-based "is something actually rendered" check (WebGPU canvases can't be read back reliably). */
export async function canvasStats(page: Page): Promise<{ mean: number; stdDev: number; colorful: number }> {
  const png = PNG.sync.read(await page.screenshot());
  let sum = 0;
  let sumSq = 0;
  let colorful = 0;
  const n = png.width * png.height;
  for (let i = 0; i < png.data.length; i += 4) {
    const r = png.data[i] as number;
    const g = png.data[i + 1] as number;
    const b = png.data[i + 2] as number;
    const l = (r + g + b) / 3;
    sum += l;
    sumSq += l * l;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 60) colorful++;
  }
  const mean = sum / n;
  return { mean, stdDev: Math.sqrt(Math.max(0, sumSq / n - mean * mean)), colorful: colorful / n };
}

/** Starts a game in the given mode and lets the AI place some pieces so blocks are on screen. */
export async function startAndPlay(page: Page, mode = 'zen', pieces = 12): Promise<void> {
  await page.getByTestId('menu-play').click();
  await page.getByTestId(`mode-${mode}`).click();
  await page.getByTestId('setup-start').click();
  await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 15_000 }).toBe('running');
  await autoplay(page, pieces);
}

/**
 * A gap of two by two at the bottom of the well (columns 4 and 5) under a row that lacks its last block, and an
 * O high above it: it lands on that row, or in the gap for a player whose hard drops go through blocks.
 */
export async function coverAGap(page: Page): Promise<void> {
  await page.evaluate(() => {
    interface Board { width: number; cells: Uint8Array; clear(): void; set(x: number, y: number, id: number): void }
    const { engine } = (window as unknown as { __GAME__: { shell: { session: { engine: { board: Board; snapshot(): object; restore(s: object): void } } } } }).__GAME__.shell.session;
    const { board } = engine;
    board.clear();
    for (let x = 0; x < board.width; x++) {
      for (const y of [0, 1]) if (x !== 4 && x !== 5) board.set(x, y, 1 + (x % 7));
      if (x < board.width - 1) board.set(x, 2, 2 + (x % 6));
    }
    engine.restore({ ...engine.snapshot(), cells: board.cells.slice(), active: { type: 'O', rotation: 0, x: 4, y: 16 } });
  });
}

/**
 * The same for the piece in the air, whatever its blocks are: a gap of its own shape where it would land in an empty
 * well, under two rows of blocks. The column on the right stays open. Gives the cells of the gap.
 */
export async function coverItsPlace(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    interface Cell { x: number; y: number }
    interface Engine { board: { width: number; cells: Uint8Array; clear(): void; set(x: number, y: number, id: number): void }; active: object; snapshot(): object; restore(s: object): void; restingCells(): Cell[] }
    const { engine } = (window as unknown as { __GAME__: { shell: { session: { engine: Engine } } } }).__GAME__.shell.session;
    const { board, active } = engine;
    const put = (): void => engine.restore({ ...engine.snapshot(), cells: board.cells.slice(), active });
    board.clear();
    put();
    const gap = engine.restingCells();
    const rows = Math.max(...gap.map((c) => c.y)) + 3;
    for (let y = 0; y < rows; y++) for (let x = 0; x < board.width - 1; x++) if (!gap.some((c) => c.x === x && c.y === y)) board.set(x, y, 1 + ((x + y * 3) % 7));
    put();
    return gap.map((c) => `${c.x},${c.y}`).sort();
  });
}

/** Presses a row of the settings until it shows this value. */
export async function turnTo(row: Locator, value: string): Promise<void> {
  const shown = row.locator('.choice-value');
  for (let i = 0; i < 40 && (await shown.textContent()) !== value; i++) await row.click();
  await expect(shown).toHaveText(value);
}

/**
 * Installs a scriptable standard-mapping gamepad (navigator.getGamepads is replaced before the app
 * loads). Use `padPress` to tap a button by its standard index.
 */
export async function installFakePad(page: Page, id = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'): Promise<void> {
  await page.addInitScript((padId: string) => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = { id: padId, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons, timestamp: performance.now(), vibrationActuator: null, hapticActuators: [] };
    (window as unknown as { __fakePad: typeof pad }).__fakePad = pad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  }, id);
}

export async function padPress(page: Page, button: number, holdMs = 120): Promise<void> {
  const set = (down: boolean): Promise<void> =>
    page.evaluate(
      ([b, d]) => {
        const pad = (window as unknown as { __fakePad: { buttons: { pressed: boolean; value: number }[]; timestamp: number } }).__fakePad;
        const btn = pad.buttons[b as number];
        if (btn) {
          btn.pressed = d as boolean;
          btn.value = d ? 1 : 0;
        }
        pad.timestamp = performance.now();
      },
      [button, down] as const,
    );
  await set(true);
  await page.waitForTimeout(holdMs);
  await set(false);
  await page.waitForTimeout(80);
}
