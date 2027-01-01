import { test, expect, autoplay, chooseMenus, hooks, openMenu, startAndPlay } from './fixtures';

/**
 * The modes whose blocks are not squares, in the real game. What their rules do is tested without a
 * browser (src/game/grid); here it is about what everything around a well takes its columns for.
 */
const SHAPES = [
  { mode: 'hexagons', grid: 'hexagon', columns: 11, perColumn: 1, world: 'moving-sands', name: 'Moving Sands' },
  { mode: 'triangles', grid: 'triangle', columns: 6, perColumn: 2, world: 'golden-steppe', name: 'Golden Steppe' },
] as const;

for (const { mode, grid, columns, perColumn, world, name } of SHAPES) {
  test(`${mode}: chosen under Play, steered with the mouse, and seen again in the replay`, async ({ page }) => {
    await openMenu(page);
    await page.evaluate(() => (window as unknown as { __GAME__: { updateSection: (s: string, v: object) => void } }).__GAME__.updateSection('gameplay', { mouseControl: true }));
    await page.getByTestId('menu-play').click();
    await page.getByTestId(`mode-${mode}`).click();

    // Every world has these blocks, and the one picked here is the one Marathon is played in as well.
    await page.getByTestId('setup-world').click();
    await page.getByTestId(`world-${world}`).click();
    await expect(page.getByTestId('setup-world')).toContainText(name);
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 45_000 }).toBe('running');
    expect(await hooks<string>(page, 'h.shell.session.engine.grid.kind')).toBe(grid);
    expect(await hooks<string>(page, 'h.shell.stageManager.activeId')).toBe(world);

    // A piece slides under the pointer, wall to wall, and a right click turns it by a sixth.
    const r = await hooks<{ x: number; y: number; w: number; h: number }>(page, 'h.shell.renderSystem.boardRect()');
    const y = r.y + r.h * 0.5;
    const across = (pick: 'min' | 'max'): Promise<number> => hooks<number>(page, `Math.${pick}(...h.shell.session.engine.activeCells().map((c) => Math.floor(c.x / ${perColumn})))`);
    await page.mouse.move(r.x + r.w * 0.04, y, { steps: 3 });
    await expect.poll(() => across('min')).toBe(0);
    await page.mouse.move(r.x + r.w * 0.96, y, { steps: 3 });
    await expect.poll(() => across('max')).toBe(columns - 1);
    await page.mouse.move(r.x + r.w * 0.5, y, { steps: 3 });
    const turn = await hooks<number>(page, 'h.shell.session.engine.active.rotation');
    await page.mouse.click(r.x + r.w * 0.5, y, { button: 'right' });
    await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.active.rotation')).toBe((turn + 1) % 6);

    // Rows clear, and the game that is saved ends as it did.
    await page.evaluate(() => (window as unknown as { __GAME__: { updateSection: (s: string, v: object) => void } }).__GAME__.updateSection('gameplay', { mouseControl: false }));
    for (let i = 0; i < 8 && (await hooks<number>(page, 'h.shell.session.engine.lines')) < 3; i++) await autoplay(page, 12);
    expect(await hooks<number>(page, 'h.shell.session.engine.lines')).toBeGreaterThanOrEqual(3);
    const end = await page.evaluate(() => {
      const { engine } = (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void; stats: { pieces: number }; lines: number; score: number } } } } }).__GAME__.shell.session;
      engine.complete();
      return { pieces: engine.stats.pieces, lines: engine.lines, score: engine.score };
    });
    await expect(page.getByTestId('results-replay')).toBeVisible();
    await page.getByTestId('results-replay').click();
    await expect.poll(() => hooks<number>(page, 'h.shell.replaySession?.positionMs ?? 0')).toBeGreaterThan(300);
    expect(await hooks<string>(page, 'h.shell.replaySession.engine.grid.kind')).toBe(grid);
    while ((await hooks<number>(page, 'h.shell.replaySession.durationMs - h.shell.replaySession.positionMs')) > 50) {
      await page.getByTestId('replay-forward').click();
    }
    expect(await hooks<object>(page, '(({ engine: e }) => ({ pieces: e.stats.pieces, lines: e.lines, score: e.score }))(h.shell.replaySession)')).toEqual(end);
    await page.getByTestId('replay-close').click();
    await page.getByTestId('results-menu').click();

    // The next game with squares has squares again, in a well of ten columns.
    await page.getByTestId('menu-play').click();
    await page.getByTestId('mode-marathon').click();
    await expect(page.getByTestId('setup-world')).toContainText(name);
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 45_000 }).toBe('running');
    expect(await hooks<string>(page, 'h.shell.session.engine.grid.kind')).toBe('square');
    await autoplay(page, 6);
    expect(await hooks<string>(page, 'h.shell.renderSystem.grid')).toBe('square');
  });
}

test('Triangles has easier pieces first and the long ones as a choice, and A turns a piece half round', async ({ page }) => {
  await openMenu(page);
  const begin = async (): Promise<void> => {
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<boolean>(page, 'h.shell.session?.status === "running" && h.shell.session.engine.active !== null'), { timeout: 45_000 }).toBe(true);
  };
  const rules = (): Promise<unknown> => hooks(page, '(({ pieceSet, boardWidth }) => [pieceSet ?? "first", boardWidth])(h.shell.session.engine.rules)');
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-triangles').click();
  const choice = page.getByTestId('setup-variant');
  await expect(choice).toContainText('Short pieces');
  await expect(page.getByTestId('mode-setup')).toContainText('there its ghost is filled');
  await page.screenshot({ path: 'test-results/shapes/setup-classic.png' });
  await begin();
  expect(await rules()).toEqual(['strips', 12]);
  // The key works although its setting, which is for the other modes, is off.
  expect(await hooks<boolean>(page, 'h.getSettings().gameplay.rotation180')).toBe(false);
  await page.keyboard.press('KeyA');
  await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.active.rotation')).toBe(3);
  await autoplay(page, 10);
  await page.screenshot({ path: 'test-results/shapes/triangles.png' });
  await page.keyboard.press('Escape');
  await page.getByTestId('pause-quit').click();

  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-triangles').click();
  // A row under the pointer takes the focus.
  await page.mouse.move(1500, 120);
  await choice.focus();
  await page.keyboard.press('ArrowRight');
  await expect(choice).toContainText('Long pieces');
  await begin();
  expect(await rules()).toEqual(['first', 16]);
  await page.keyboard.press('Escape');
  await page.getByTestId('pause-quit').click();
  await chooseMenus(page, 'new');
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-triangles').click();
  await expect(page.getByTestId('mode-preview')).toHaveAttribute('data-ready', '');
  await page.screenshot({ path: 'test-results/shapes/setup-new.png' });
});

test('a replay from the high scores has its blocks right after a fresh start, and leads back to them', async ({ page }) => {
  await openMenu(page);
  await startAndPlay(page, 'hexagons', 8);
  await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
  await expect(page.getByTestId('results-replay')).toBeVisible();

  // No game with such blocks was played since the page was loaded.
  await page.waitForTimeout(700);
  await page.reload();
  await page.getByTestId('boot-start').click();
  await page.getByTestId('menu-highscores').click();
  const scores = page.getByTestId('highscores-screen');
  await scores.getByRole('button', { name: 'Replay' }).first().click();
  await expect(page.getByTestId('replay-bar')).toContainText('Hexagons', { timeout: 45_000 });
  expect(await hooks<string>(page, 'h.shell.replaySession.engine.grid.kind')).toBe('hexagon');
  await expect.poll(() => hooks<string>(page, 'h.shell.renderSystem.grid')).toBe('hexagon');
  await page.getByTestId('replay-close').click();
  await expect(scores).toBeVisible();
});

test('the new menus show both with what they are made of', async ({ page }) => {
  await openMenu(page);
  await chooseMenus(page, 'new');
  await page.getByTestId('menu-play').click();
  for (const { mode } of SHAPES) {
    const card = page.getByTestId(`mode-${mode}`);
    // Hexagons have six corners and triangles three: an arc for each in the outline of every block.
    const outlines = await card.locator('.mode-emblem path').evaluateAll((all) => all.map((p) => (p.getAttribute('d') ?? '').split('A').length - 1));
    expect(outlines.length).toBeGreaterThan(8);
    expect(new Set(outlines)).toEqual(new Set([mode === 'hexagons' ? 6 : 3]));
    await card.click();
    await expect(page.getByTestId('mode-setup').locator('h1')).toHaveText(mode, { ignoreCase: true });
    await expect(page.getByTestId('mode-preview')).toHaveAttribute('data-ready', '');
    await expect(page.getByTestId('setup-world')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toBeVisible();
  }
});
