import type { Page } from '@playwright/test';
import { test, expect, openNewMenu, hooks, restPointer } from './fixtures';

const running = (page: Page): Promise<void> => expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');

/** Drops piece on piece until the stack is at the top. */
async function lose(page: Page): Promise<void> {
  for (let i = 0; i < 80 && !(await page.getByTestId('results-screen').isVisible()); i++) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(90);
  }
  await expect(page.getByTestId('results-screen')).toBeVisible({ timeout: 15_000 });
}

/** The day of a moment by the calendar of the page, `back` days ago. */
const dayAgo = (page: Page, back: number): Promise<string> =>
  page.evaluate((n) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, back);

test.describe('challenges that are dealt', () => {
  test('the one of today is the same in every game of it, and its day is set in the calendar', async ({ page }) => {
    test.setTimeout(150_000);
    await openNewMenu(page);
    const today = await dayAgo(page, 0);
    const lastWeek = await dayAgo(page, 7);
    await page.getByTestId('menu-play').click();
    await page.getByTestId('category-today').click();
    await expect(page.getByTestId('mode-daily')).toBeFocused();
    await expect(page.getByTestId('mode-details').locator('h2')).toHaveText('Daily challenge');
    await page.getByTestId('mode-daily').click();
    await expect(page.getByTestId('challenge-setup')).toBeVisible();
    await restPointer(page);

    // An earlier day has a challenge of its own, and what lies ahead cannot be played.
    const calendar = page.getByTestId('calendar');
    await expect(calendar.locator('[aria-pressed="true"]')).toHaveAttribute('data-testid', `day-${today}`);
    const line = await page.getByTestId('challenge-line').textContent();
    await page.getByTestId(`day-${lastWeek}`).click();
    await expect(page.getByTestId('challenge-line')).not.toHaveText(line ?? '');
    expect(await calendar.locator('button:disabled').count()).toBe(await page.evaluate(() => (7 - new Date().getDay()) % 7));
    await page.getByTestId(`day-${today}`).click();
    await expect(page.getByTestId('challenge-line')).toHaveText(line ?? '');

    await page.getByTestId('setup-start').click();
    await running(page);
    expect(await hooks<string>(page, 'h.shell.session.config.variantId')).toBe(today);
    const start = await hooks<unknown>(page, '[h.shell.session.seed, h.shell.session.engine.rules.mods]');
    await lose(page);
    await expect(page.getByTestId('results-screen')).toContainText('Daily challenge');
    await expect.poll(() => hooks<unknown>(page, `h.progressStore.getState().progress.days["${today}"]`)).toEqual({ won: false });

    await page.getByTestId('results-retry').click();
    await running(page);
    expect(await hooks<unknown>(page, '[h.shell.session.seed, h.shell.session.engine.rules.mods]')).toEqual(start);
    await page.keyboard.press('Escape');
    await page.getByTestId('pause-quit').click();
    await page.getByTestId('menu-play').click();
    await expect(page.getByTestId('mode-daily')).toBeFocused();
    await page.getByTestId('mode-daily').click();
    await expect(page.getByTestId(`day-${today}`)).toHaveClass(/is-played/);

    // It stands among the high scores with its day.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByTestId('menu-highscores').click();
    await expect(page.getByTestId('highscores-list').locator('li')).toHaveCount(1);
  });

  test('a random one follows from its code, and the next one is a press away', async ({ page }) => {
    test.setTimeout(150_000);
    await openNewMenu(page);
    await page.getByTestId('menu-play').click();
    await page.getByTestId('category-today').click();
    await page.getByTestId('mode-random').focus();
    const text = page.getByTestId('mode-details').locator('.cards-text');
    const before = await text.textContent();
    await page.getByTestId('modes-another').click();
    await expect(text).not.toHaveText(before ?? '');

    await page.getByTestId('mode-random').click();
    await page.getByTestId('challenge-hard').getByText('Light', { exact: true }).click();
    expect(await hooks<string>(page, 'h.getSettings().setup.dealHard')).toBe('2');
    await expect(page.getByTestId('challenge-setup').locator('.cards-facts')).toContainText('Light');
    // Typed as somebody wrote it down.
    await page.getByTestId('challenge-code').fill('');
    await page.getByTestId('challenge-code').pressSequentially('k7-qdm');
    await expect(page.getByTestId('challenge-code')).toHaveValue('K7QDM');
    expect(await hooks<string>(page, 'h.getSettings().setup.variants.random')).toBe('K7QDM');

    await page.getByTestId('setup-start').click();
    await running(page);
    expect(await hooks<string>(page, 'h.shell.session.config.variantId')).toBe('K7QDM');
    await lose(page);
    await page.getByTestId('results-another').click();
    await running(page);
    const next = await hooks<{ variantId: string; modeId: string }>(page, 'h.shell.session.config');
    expect(next.modeId).toBe('random');
    expect(next.variantId).not.toBe('K7QDM');
    expect(await hooks<number>(page, 'h.shell.session.mode.difficulty')).toBe(2);
  });
});
