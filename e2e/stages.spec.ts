import { test, expect, openMenu, showLiveWorlds, hooks, autoplay, canvasStats, letGoOfWorlds, askedFor, PARTS, partOf } from './fixtures';

/** Every discovered stage loads, renders and plays without console errors. */
for (const part of PARTS) test(`every stage loads, renders and plays (part ${part} of ${PARTS.length})`, { tag: '@worlds' }, async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1080 });
  await openMenu(page, '?');
  const ids = partOf(askedFor(await hooks<string[]>(page, 'h.shell.stageManager.stages().map((s) => s.id)')), part);
  test.skip(ids.length === 0, 'no world is asked for in this part');
  // Every run begins at night and only its progress brings the light up; this test is about the
  // worlds themselves, so it looks at each in full light.
  await page.evaluate(() => {
    (window as unknown as { __GAME__: { shell: { previewProgress: number | null } } }).__GAME__.shell.previewProgress = 1;
  });
  // About ten seconds a world, plus headroom for a busy GPU (23 worlds took 3.5 to 4 minutes).
  test.setTimeout(60_000 + ids.length * 15_000);
  for (const id of ids) {
    await page.evaluate((stageId) => {
      const h = (window as unknown as { __GAME__: { shell: { startGame(o: unknown): void } } }).__GAME__;
      h.shell.startGame({ modeId: 'zen', variantId: 'still', stageId });
    }, id);
    await expect.poll(() => hooks<string>(page, 'h.shell.stageManager.activeId'), { timeout: 60_000 }).toBe(id);
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 20_000 }).toBe('running');
    // A layer that could not be built is only a warning in the game: the world stands there without it.
    expect(await hooks<string[]>(page, 'h.shell.renderSystem.environments.current.warnings'), id).toEqual([]);
    await autoplay(page, 30);
    await page.waitForTimeout(2600);
    await page.screenshot({ path: `test-results/screens/stage-${id}.png` });
    const stats = await canvasStats(page);
    expect(stats.stdDev, id).toBeGreaterThan(10);
    await page.evaluate(() => (window as unknown as { __GAME__: { shell: { quitToMenu(): void } } }).__GAME__.shell.quitToMenu());
    await letGoOfWorlds(page);
  }
});

test('stages wire their reactivity profiles with layer scopes', async ({ page }) => {
  await openMenu(page);
  await showLiveWorlds(page);
  // Bindings from each manifest (its own, and shared profiles scoped to layers); the world's
  // living.json music reactions (SDK 1.7) come on top, one binding each (they name one layer).
  const expected: Record<string, number> = { 'luminous-tide': 10, 'celestial-drift': 11, 'ember-foundry': 0, 'moving-sands': 10, 'dead-acre': 10 };
  for (const [id, count] of Object.entries(expected)) {
    await page.evaluate((stage) => (window as unknown as { __GAME__: { shell: { stageManager: { show(i: string, o: unknown): Promise<boolean> } } } }).__GAME__.shell.stageManager.show(stage, { transition: 0 }), id);
    await expect.poll(() => hooks<string | undefined>(page, 'h.shell.renderSystem.environments.current?.manifest.id'), { timeout: 20_000 }).toBe(id);
    const living = await hooks<number>(page, 'h.shell.renderSystem.environments.current.living.music.length');
    expect(await hooks<number>(page, 'h.shell.renderSystem.environments.current.reactivity.size'), id).toBe(count + living);
  }
});
