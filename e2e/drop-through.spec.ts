import { test, expect, chooseMenus, coverAGap, hooks, openMenu } from './fixtures';

test('a hard drop goes through blocks once it is switched on, also in the middle of a game', async ({ page }) => {
  await openMenu(page);
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-marathon').click();
  await page.getByTestId('setup-start').click();
  await expect.poll(() => hooks<boolean>(page, 'h.shell.session?.status === "running" && h.shell.session.engine.active !== null'), { timeout: 45_000 }).toBe(true);

  // Off at first: the piece would land on the blocks.
  await coverAGap(page);
  const ghost = (): Promise<number> => hooks<number>(page, 'h.shell.session.engine.ghostY()');
  expect(await ghost()).toBe(3);

  await page.keyboard.press('Escape');
  await page.getByTestId('pause-settings').click();
  await page.getByTestId('setting-gameplay-dropThrough').click();
  await page.getByTestId('settings-close').click();
  await page.getByTestId('pause-resume').click();
  await expect.poll(() => hooks<string>(page, 'h.shell.session.status'), { timeout: 15_000 }).toBe('running');

  // Its ghost is in the gap now, and the drop goes there: both rows are full.
  expect(await ghost()).toBe(0);
  await page.screenshot({ path: 'test-results/drop-through/ghost.png' });
  await page.keyboard.press('Space');
  await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.lines')).toBe(2);
  expect(await hooks<number>(page, 'h.shell.session.engine.stats.through')).toBe(1);

  // The results tell of it, and so do the high scores of both styles of menus.
  await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
  await expect(page.getByTestId('results-through')).toHaveText('1');
  await page.screenshot({ path: 'test-results/drop-through/results.png' });
  await page.getByTestId('results-menu').click();
  for (const style of ['classic', 'new'] as const) {
    await chooseMenus(page, style);
    await page.getByTestId('menu-highscores').click();
    await expect(page.getByTestId('highscores-list')).toContainText('2 lines, level 1, 1 through blocks');
    await page.screenshot({ path: `test-results/drop-through/scores-${style}.png` });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('main-menu')).toBeVisible();
  }

  // It stays on.
  await page.reload();
  await page.getByTestId('boot-start').click();
  await expect(page.getByTestId('main-menu')).toBeVisible();
  expect(await hooks<boolean>(page, 'h.getSettings().gameplay.dropThrough')).toBe(true);
});
