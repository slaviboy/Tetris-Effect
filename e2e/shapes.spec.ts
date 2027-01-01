import { test, expect, autoplay, chooseMenus, hooks, openMenu, restPointer, startAndPlay } from './fixtures';

/**
 * The modes whose blocks are not squares, in the real game. What their rules do is tested without a
 * browser (src/game/grid); here it is about what everything around a well takes its columns for.
 */
const SHAPES = [
  { mode: 'hexagons', grid: 'hexagon', columns: 11, world: 'moving-sands', name: 'Moving Sands' },
  { mode: 'triangles', grid: 'triangle', columns: 8, world: 'golden-steppe', name: 'Golden Steppe' },
] as const;

for (const { mode, grid, columns, world, name } of SHAPES) {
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
    const across = (pick: 'min' | 'max'): Promise<number> => hooks<number>(page, `Math.${pick}(...h.shell.session.engine.activeCells().map((c) => c.x))`);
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
  const rules = (): Promise<unknown> => hooks(page, '(({ pieceSet, boardWidth, visibleRows }) => [pieceSet, boardWidth, visibleRows])(h.shell.session.engine.rules)');
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-triangles').click();
  const choice = page.getByTestId('setup-variant');
  await expect(choice).toContainText('Short pieces');
  await expect(page.getByTestId('mode-setup')).toContainText('there its ghost is filled');
  await page.screenshot({ path: 'test-results/shapes/setup-classic.png' });
  await begin();
  expect(await rules()).toEqual(['short', 8, 28]);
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
  expect(await rules()).toEqual(['long', 8, 28]);
  await page.keyboard.press('Escape');
  await page.getByTestId('pause-quit').click();
  await chooseMenus(page, 'new');
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-triangles').click();
  await expect(page.getByTestId('mode-preview')).toHaveAttribute('data-ready', '');
  await page.screenshot({ path: 'test-results/shapes/setup-new.png' });
});

test('one row of triangles clears by itself, and the floor folds over under what stood on it', async ({ page }) => {
  await openMenu(page);
  await page.getByTestId('menu-play').click();
  await page.getByTestId('mode-triangles').click();
  await page.getByTestId('setup-start').click();
  await expect.poll(() => hooks<boolean>(page, 'h.shell.session?.status === "running" && h.shell.session.engine.active !== null'), { timeout: 45_000 }).toBe(true);
  await restPointer(page);
  // A piece reaches the floor only where that points its way: in every other column.
  const reachesTheFloor = (): Promise<boolean> => hooks<boolean>(page, 'h.shell.session.engine.restingCells().some((c) => c.y === 0)');
  if (!(await reachesTheFloor())) await page.keyboard.press('ArrowRight');
  await expect.poll(reachesTheFloor).toBe(true);
  // <><><><> but for the place of the piece in the air, and one block on top of it.
  const count = await page.evaluate(() => {
    interface Engine { board: { width: number; cells: Uint8Array; clear(): void; set(x: number, y: number, id: number): void }; active: object; snapshot(): object; restore(s: object): void; restingCells(): { x: number; y: number }[] }
    const { engine } = (window as unknown as { __GAME__: { shell: { session: { engine: Engine } } } }).__GAME__.shell.session;
    const { board, active } = engine;
    board.clear();
    const put = (): void => engine.restore({ ...engine.snapshot(), cells: board.cells.slice(), active });
    put();
    const rest = engine.restingCells();
    for (let x = 0; x < board.width; x++) if (!rest.some((c) => c.x === x && c.y === 0)) board.set(x, 0, 1 + (x % 7));
    board.set(0, 1, 5);
    put();
    return Array.from(board.cells).filter((id) => id !== 0).length;
  });
  /** Where one of the blocks at rest is drawn: they are counted along the rows, from the floor up. */
  const drawn = (i: number): Promise<{ x: number; y: number }> => hooks(page, `((a) => ({ x: a[${i * 16 + 12}], y: a[${i * 16 + 13}] }))(h.shell.renderSystem.board.settled.mesh.instanceMatrix.array)`);
  await expect.poll(() => hooks<number>(page, 'h.shell.renderSystem.board.settled.mesh.count')).toBe(count);
  const above = await drawn(count - 1);
  await page.screenshot({ path: 'test-results/shapes/one-row.png' });
  await page.keyboard.press('Space');
  await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.lines')).toBe(1);
  await expect.poll(() => hooks<number>(page, 'h.shell.session.engine.board.fold')).toBe(1);
  await page.waitForTimeout(700);
  // It stands half a cell lower in its place, and so points where it did.
  expect(await hooks<number>(page, 'h.shell.session.engine.board.get(0, 0)')).toBe(5);
  const now = await drawn(0);
  expect(now.x).toBeCloseTo(above.x, 5);
  expect(above.y - now.y).toBeCloseTo(0.7, 1);
  await page.screenshot({ path: 'test-results/shapes/one-row-gone.png' });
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

test('a game of Triangles from its first day keeps its score, and says that it cannot be shown any more', async ({ page }) => {
  await openMenu(page);
  await startAndPlay(page, 'triangles', 6);
  await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
  await expect(page.getByTestId('results-replay')).toBeVisible();
  // The same game as it was stored when a row was twice as high.
  interface Run { readonly key: string; readonly replayId: string | null }
  await expect.poll(() => page.evaluate(async () => {
    interface Shell { highScores: { all(): Promise<Run[]>; add(run: object, ranking: string): Promise<unknown> }; replays: { load(id: string): Promise<{ rules: object } | null>; save(id: string, replay: object, pinned: boolean): Promise<void> } }
    const { highScores, replays } = (window as unknown as { __GAME__: { shell: Shell } }).__GAME__.shell;
    const run = (await highScores.all()).find((r) => r.key.startsWith('triangles:'));
    const replay = run?.replayId ? await replays.load(run.replayId) : null;
    if (!replay) return false;
    await replays.save('first-day', { ...replay, variantId: 'standard', rules: { ...replay.rules, pieceSet: undefined, boardWidth: 16, visibleRows: 14, spawnRow: 14 } }, true);
    await highScores.add({ ...run, id: 'first-day', key: 'triangles:standard', replayId: 'first-day', date: new Date(Date.now() + 1000).toISOString() }, 'score');
    return true;
  })).toBe(true);
  await page.getByTestId('results-menu').click();
  await page.getByTestId('menu-highscores').click();
  await expect(page.getByTestId('highscores-table')).toContainText('Triangles: Rules until');
  await page.screenshot({ path: 'test-results/shapes/first-day.png' });
  await page.getByTestId('highscores-list').getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText('This game was played by earlier rules of Triangles.')).toBeVisible();
  await expect(page.getByTestId('highscores-screen')).toBeVisible();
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
