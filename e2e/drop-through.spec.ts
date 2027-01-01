import { test, expect, chooseMenus, coverAGap, coverItsPlace, hooks, openMenu, turnTo } from './fixtures';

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
  await turnTo(page.getByTestId('setting-gameplay-dropThrough'), 'All modes');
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
  expect(await hooks<string>(page, 'h.getSettings().gameplay.dropThrough')).toBe('always');
});

for (const mode of ['hexagons', 'triangles'] as const) {
  test(`${mode}: hard drops go through blocks from the start, until that is switched off`, async ({ page }) => {
    await openMenu(page);
    await page.getByTestId('menu-play').click();
    await page.getByTestId(`mode-${mode}`).click();
    await expect(page.getByTestId('mode-setup')).toContainText('A hard drop goes through blocks');
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<boolean>(page, 'h.shell.session?.status === "running" && h.shell.session.engine.active !== null'), { timeout: 45_000 }).toBe(true);
    const lands = (): Promise<string[]> => hooks<string[]>(page, 'h.shell.session.engine.restingCells().map((c) => `${c.x},${c.y}`).sort()');

    const gap = await coverItsPlace(page);
    expect(await lands()).toEqual(gap);
    await page.screenshot({ path: `test-results/drop-through/${mode}.png` });
    await page.keyboard.press('Space');
    await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.stats.through')).toBe(1);
    const filled = await hooks<string[]>(page, '(({ board: b }) => Array.from(b.cells).map((id, i) => (id ? `${i % b.width},${Math.floor(i / b.width)}` : "")))(h.shell.session.engine)');
    for (const cell of gap) expect(filled).toContain(cell);

    await page.keyboard.press('Escape');
    await page.getByTestId('pause-settings').click();
    await turnTo(page.getByTestId('setting-gameplay-dropThrough'), 'Off');
    await page.getByTestId('settings-close').click();
    await page.getByTestId('pause-resume').click();
    await expect.poll(() => hooks<boolean>(page, 'h.shell.session.status === "running" && h.shell.session.engine.active !== null'), { timeout: 15_000 }).toBe(true);
    const other = await coverItsPlace(page);
    expect(await lands()).not.toEqual(other);
  });
}
