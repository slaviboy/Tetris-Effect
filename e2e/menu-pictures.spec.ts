import type { Page } from '@playwright/test';
import { test, expect, openMenu, hooks, restPointer } from './fixtures';

/** How many times the world is drawn within `ms`. */
async function draws(page: Page, ms: number): Promise<number> {
  return page.evaluate(async (len) => {
    const view = (window as unknown as { __PRISMFALL__: { shell: { view: { render(f: unknown): void } } } }).__PRISMFALL__.shell.view;
    const own = view.render;
    let n = 0;
    view.render = function (frame) {
      n++;
      own.call(this, frame);
    };
    await new Promise((r) => setTimeout(r, len));
    view.render = own;
    return n;
  }, ms);
}

/** The world whose picture stands behind the menu, once it has come up and is the only one there. */
async function pictured(page: Page): Promise<string | null> {
  await expect(page.locator('.world-backdrop img.is-ready')).toHaveCount(1);
  return hooks<string | null>(page, 'h.appStore.getState().picture');
}

const setSetting = (page: Page, section: string, patch: unknown): Promise<void> =>
  page.evaluate(([s, p]) => (window as unknown as { __PRISMFALL__: { updateSection(s: string, p: unknown): void } }).__PRISMFALL__.updateSection(s as string, p), [section, patch] as const);

test.describe('menus over a still picture', () => {
  test('the menus show the chosen world as a picture from the start: nothing is drawn or built under it', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('boot-screen')).toBeVisible();
    const chosen = await hooks<string>(page, 'h.getSettings().setup.stageId');
    expect(await pictured(page)).toBe(chosen);
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('main-menu')).toBeVisible();
    expect(await pictured(page)).toBe(chosen);
    expect(await draws(page, 400)).toBe(0);

    // The picture is the same element from one screen to the next: it does not blink.
    await page.locator('.world-backdrop img').evaluate((img) => ((img as HTMLElement).dataset.mark = 'kept'));
    const kept = page.locator('.world-backdrop img[data-mark="kept"]');
    for (const [item, screen] of [['menu-settings', 'settings-panel'], ['menu-credits', 'credits-screen'], ['menu-highscores', 'highscores-screen'], ['menu-creator', 'level-creator']] as const) {
      await page.getByTestId(item).click();
      await expect(page.getByTestId(screen)).toBeVisible();
      await expect(kept, screen).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('main-menu')).toBeVisible();
    }
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await expect(page.getByTestId('mode-setup')).toBeVisible();
    await expect(kept).toHaveCount(1);
    expect(await draws(page, 400)).toBe(0);
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBeNull();
    // Its music plays all the same.
    await expect.poll(() => hooks<string | null>(page, 'h.shell.audio.stageId'), { timeout: 15_000 }).toBe(chosen);
  });

  test('a game shows the world itself, also in its results, and the main menu the picture again', async ({ page }) => {
    await openMenu(page);
    const chosen = await hooks<string>(page, 'h.getSettings().setup.stageId');
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');
    await expect(page.locator('.world-backdrop')).toHaveCount(0);
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBe(chosen);
    // Pieces dropped where they appear reach the top soon.
    for (let i = 0; i < 40 && !(await page.getByTestId('results-screen').isVisible()); i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(120);
    }
    await expect(page.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.world-backdrop')).toHaveCount(0);
    expect(await draws(page, 400)).toBeGreaterThan(5);
    await page.getByTestId('results-menu').click();
    await expect(page.getByTestId('main-menu')).toBeVisible();
    expect(await pictured(page)).toBe(chosen);
    expect(await draws(page, 400)).toBe(0);
  });

  test('a heavy world waits while the menus are open, with its music, and is built for the game', async ({ page }) => {
    await openMenu(page);
    await setSetting(page, 'setup', { stageId: 'savanna-dawn' });
    await page.evaluate(() => (window as unknown as { __PRISMFALL__: { shell: { flushSettings(): void } } }).__PRISMFALL__.shell.flushSettings());
    await page.waitForTimeout(400);
    await page.reload();
    await page.getByTestId('boot-start').click();
    await page.getByTestId('menu-play').click();
    await expect(page.getByTestId('mode-select')).toBeVisible();
    expect(await pictured(page)).toBe('savanna-dawn');
    // Longer than the build takes when it is not made to wait.
    await page.waitForTimeout(6500);
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBeNull();
    expect(await hooks<string | null>(page, 'h.shell.audio.stageId')).toBe('savanna-dawn');

    await page.getByTestId('mode-zen').click();
    await page.getByTestId('setup-start').click();
    // The loading screen shows the world being entered, and its bar moves.
    await expect(page.getByTestId('loading-screen')).toContainText('Savanna Dawn');
    expect(await pictured(page)).toBe('savanna-dawn');
    await expect.poll(() => hooks<number>(page, 'h.appStore.getState().loading?.progress ?? 1')).toBeGreaterThan(0.1);
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBe('savanna-dawn');
    await expect(page.locator('.world-backdrop')).toHaveCount(0);
    expect(await draws(page, 400)).toBeGreaterThan(5);
  });

  test('Voyage shows the world each area sets out from as a picture, and builds none while browsing', async ({ page }) => {
    await openMenu(page);
    await page.getByTestId('menu-voyage').click();
    await expect(page.getByTestId('voyage-screen')).toBeVisible();
    await restPointer(page);
    const seen: (string | null)[] = [];
    for (const area of await page.locator('.area-card').all()) {
      await area.focus();
      seen.push(await pictured(page));
    }
    expect(seen[0]).toBe('luminous-tide');
    expect(new Set(seen).size).toBe(4);
    await page.waitForTimeout(800);
    expect(await hooks<string | null>(page, 'h.shell.stageManager.activeId')).toBeNull();
    expect(await draws(page, 400)).toBe(0);
    // The area looked at brings its music; leaving gives it back to the chosen world.
    const last = seen.at(-1);
    await expect.poll(() => hooks<string | null>(page, 'h.shell.audio.stageId'), { timeout: 10_000 }).toBe(last);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('main-menu')).toBeVisible();
    const chosen = await hooks<string>(page, 'h.getSettings().setup.stageId');
    expect(await pictured(page)).toBe(chosen);
    await expect.poll(() => hooks<string | null>(page, 'h.shell.audio.stageId'), { timeout: 10_000 }).toBe(chosen);
  });

  test('with live worlds on the menus show the world itself', async ({ page }) => {
    await openMenu(page);
    await setSetting(page, 'interface', { liveWorldPreviews: true });
    const chosen = await hooks<string>(page, 'h.getSettings().setup.stageId');
    await expect.poll(() => hooks<string | null>(page, 'h.shell.stageManager.activeId'), { timeout: 30_000 }).toBe(chosen);
    await expect(page.locator('.world-backdrop')).toHaveCount(0);
    expect(await draws(page, 400)).toBeGreaterThan(5);
    await page.getByTestId('menu-play').click();
    await expect(page.getByTestId('mode-select')).toBeVisible();
    await expect(page.locator('.world-backdrop')).toHaveCount(0);
    expect(await draws(page, 400)).toBeGreaterThan(5);
  });
});
