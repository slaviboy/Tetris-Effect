import type { Page } from '@playwright/test';
import { test, expect, openNewMenu, hooks, restPointer } from './fixtures';

const running = (page: Page): Promise<void> => expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');
const xp = (page: Page): Promise<number> => hooks<number>(page, 'h.progressStore.getState().progress.xp');

/** Someone with so many points already. */
async function begin(page: Page, points: number): Promise<void> {
  await hooks(page, `h.shell.saveProgress({ ...structuredClone(h.progressStore.getState().progress), xp: ${points} }).then(() => null)`);
}

/** Starts a game and lets the built-in player place so many pieces. */
async function play(page: Page, modeId: string, variantId: string, pieces: number): Promise<void> {
  await hooks(page, `h.shell.startGame({ modeId: '${modeId}', variantId: '${variantId}', stageId: 'moving-sands', seed: 7 }) ?? null`);
  await running(page);
  await expect
    .poll(async () => {
      await hooks(page, 'h.shell.aiStep() ?? null');
      return hooks<number>(page, 'h.shell.session.engine.stats.pieces');
    }, { timeout: 40_000, intervals: [60] })
    .toBeGreaterThanOrEqual(pieces);
}

test.describe('the progress of a player', () => {
  test('a finished game brings points, and a full row brings the next level', async ({ page }) => {
    test.setTimeout(150_000);
    await openNewMenu(page);
    await expect(page.getByTestId('menu-level')).toHaveCount(0);
    await begin(page, 460);
    await play(page, 'jelly', 'soft', 24);
    await hooks(page, 'h.shell.session.engine.complete() ?? null');
    await expect(page.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });
    const gains = await hooks<{ from: number; xp: number; parts: { text: string }[] }>(page, 'h.appStore.getState().results.gains');
    expect(gains.from).toBe(460);
    expect(gains.parts.map((p) => p.text)).toContain('First game of Jelly');
    await expect(page.getByTestId('gains-xp')).toHaveText(`+${gains.xp.toLocaleString('en-US')}`);
    await expect(page.getByTestId('gains-level')).toHaveText(/Level [2-9]/, { timeout: 10_000 });
    expect(await xp(page)).toBe(460 + gains.xp);

    // It is there in the main menu and on the progress screen, and after the page was loaded again.
    await page.getByTestId('results-menu').click();
    await expect(page.getByTestId('menu-level')).toContainText(/Level [2-9]/);
    const level = (await page.getByTestId('menu-level').textContent()) ?? '';
    await openNewMenu(page);
    await expect(page.getByTestId('menu-level')).toHaveText(level);
    await page.getByTestId('menu-progress').click();
    await expect(page.getByTestId('progress-level')).toHaveText(level);
    await page.keyboard.press('e');
    await expect(page.locator('.achievement').first()).toBeFocused();
    expect(await page.locator('.achievement').count()).toBeGreaterThan(60);
    await page.keyboard.press('e');
    await expect(page.getByTestId('extra-blocks-own')).toBeFocused();
    await page.keyboard.press('e');
    await expect(page.getByTestId('stats-modes').locator('tbody tr')).toHaveCount(1);
    await expect(page.getByTestId('stats-modes')).toContainText('Jelly');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('main-menu')).toBeVisible();
  });

  test('a goal of the day leads to the mode it is about', async ({ page }) => {
    await openNewMenu(page);
    await page.getByTestId('menu-progress').click();
    await restPointer(page);
    const goal = page.locator('[data-testid^="goal-mode."]');
    const mode = ((await goal.getAttribute('data-testid')) ?? '').replace('goal-mode.', '');
    await goal.click();
    await expect(page.getByTestId('mode-select')).toBeVisible();
    await expect(page.getByTestId(`mode-${mode}`)).toBeFocused();
    // The way back goes through the progress screen.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('progress-screen')).toBeVisible();
  });

  test('a game that is left is told of in passing', async ({ page }) => {
    test.setTimeout(90_000);
    await openNewMenu(page);
    await begin(page, 495);
    await play(page, 'zen', 'still', 14);
    await page.keyboard.press('Escape');
    await page.getByTestId('pause-quit').click();
    await expect(page.getByText(/^Level 2$/).first()).toBeVisible();
    await expect(page.getByTestId('menu-level')).toContainText('Level 2');
  });

  test('what a level brings can be put on, and the rest says what it takes', async ({ page }) => {
    await openNewMenu(page);
    await begin(page, 1200); // level 3: Knitwear and Embers
    await page.getByTestId('menu-progress').click();
    await page.getByTestId('progress-tab-extras').click();
    await expect(page.getByTestId('extra-blocks-own')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.extra.is-locked')).toHaveCount(16);

    await page.getByTestId('extra-blocks-knit').click();
    await expect(page.getByTestId('extra-blocks-knit')).toHaveAttribute('aria-pressed', 'true');
    expect(await hooks<string>(page, 'h.getSettings().graphics.blockDesign')).toBe('knit');
    await page.getByTestId('extra-blocks-gold').click();
    await expect(page.getByText('Gold bars: opens at level 50')).toBeVisible();
    expect(await hooks<string>(page, 'h.getSettings().graphics.blockDesign')).toBe('knit');

    const night = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--night').trim());
    expect(await night()).toBe('#120f2a');
    await page.getByTestId('extra-colors-ember').click();
    await expect.poll(night).toBe('#1f110c');
    await page.waitForTimeout(600); // settings are saved a moment after the last change
    await openNewMenu(page);
    await expect.poll(night).toBe('#1f110c');

    // The settings offer what is open, and one switch opens everything.
    await page.getByTestId('menu-settings').click();
    await page.getByRole('tab', { name: 'Interface', exact: true }).click();
    const colors = page.getByTestId('setting-interface-colors');
    await expect(colors).toContainText('Embers');
    await colors.click();
    await expect(colors).toContainText('Night');
    await page.getByTestId('setting-interface-allExtras').click();
    await colors.click();
    await colors.click();
    await expect(colors).toContainText('Deep sea');
    await page.keyboard.press('Escape');
    await page.getByTestId('menu-progress').click();
    await page.getByTestId('progress-tab-extras').click();
    await expect(page.locator('.extra.is-locked')).toHaveCount(0);
  });

  test('games of before there were levels count, until everything is erased', async ({ page }) => {
    await openNewMenu(page);
    await hooks(page, `(async () => {
      const kv = h.shell.backend;
      await kv.putKV('progress', { version: 1, modesPlayed: { marathon: 12 }, bestByMode: { marathon: 90000 }, stages: { 'moving-sands': { plays: 12, bestScore: 90000 } } });
      await kv.putKV('lifetimeStats', { games: 12, playTimeMs: 5400000, pieces: 4000, lines: 1500, quads: 30, maxCombo: 5 });
      return null;
    })()`);
    await openNewMenu(page);
    await expect(page.getByTestId('menu-level')).toContainText(/Level 1\d/);
    await page.getByTestId('menu-progress').click();
    await page.getByTestId('progress-tab-achievements').click();
    await expect(page.getByTestId('achievement-lines.1000')).toHaveClass(/is-earned/);
    await expect(page.getByTestId('achievement-lines.10000')).not.toHaveClass(/is-earned/);
    await page.getByTestId('progress-tab-statistics').click();
    await expect(page.getByTestId('stats-all')).toContainText('1,500');
    await page.getByTestId('progress-back').click();

    await page.getByTestId('menu-settings').click();
    await page.getByRole('tab', { name: 'Data', exact: true }).click();
    await page.getByTestId('data-reset-progress').click();
    await page.getByTestId('data-confirm-reset').click();
    await expect.poll(() => xp(page)).toBe(0);
    await openNewMenu(page);
    await expect(page.getByTestId('menu-level')).toHaveCount(0);
    expect(await hooks<number>(page, 'h.progressStore.getState().lifetime.games')).toBe(0);
  });
});
