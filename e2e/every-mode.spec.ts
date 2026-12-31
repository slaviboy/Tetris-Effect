import { buildModeRules, MODE_CATEGORIES, MODES } from '../src/game/modes/modes';
import { test, expect, openMenu, hooks } from './fixtures';

/**
 * Every mode of the list in the real game: from its entry in the menus, in the world it is at
 * home in, with the keys to its end and into the statistics. A picture of each, with everything
 * around the well, is left in test-results/modes/. What the rules of a mode do is tested without a
 * browser (src/game); here it is about the way there and back. Voyage has tests of its own.
 */
const PIECES = 26;
/** So many hard drops in the middle fill any well that can be filled. */
const DROPS = 48;

for (const mode of MODES.filter((m) => m.id !== 'voyage')) {
  test(`${mode.name}: from the menu to its result`, async ({ page }) => {
    await openMenu(page);
    await page.getByTestId('menu-play').click();
    const entry = page.getByTestId(`mode-${mode.id}`);
    await expect(page.getByTestId('mode-more')).toBeVisible();
    if ((await entry.count()) === 0) {
      await page.getByTestId('mode-more').click();
      await page.getByRole('tab', { name: MODE_CATEGORIES.find((c) => c.id === mode.category)?.name ?? '', exact: true }).click();
    }
    await entry.click();
    await expect(page.getByTestId('mode-setup').locator('h1, h2').first()).toHaveText(mode.name);
    await page.getByTestId('setup-start').click();
    await expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 60_000 }).toBe('running');

    expect(await hooks<string>(page, 'h.shell.session.mode.id')).toBe(mode.id);
    const rules = buildModeRules(mode.id, mode.defaultVariant);
    expect(await hooks<string[]>(page, '(h.shell.session.engine.rules.mods?.list ?? []).map((m) => m.id)')).toEqual((rules.mods?.list ?? []).map((m) => m.id));
    if (mode.look.stage) expect(await hooks<string>(page, 'h.shell.session.config.stageId')).toBe(mode.look.stage);

    // The built-in player at the keys: it gets somewhere, and what the mode has to say is there.
    await page.evaluate(async (pieces) => {
      const { shell } = (window as unknown as { __GAME__: { shell: { session: { engine: { isOver: boolean; stats: { pieces: number } } }; aiStep(): boolean } } }).__GAME__;
      const { engine } = shell.session;
      for (let i = 0; i < pieces * 6 && engine.stats.pieces < pieces && !engine.isOver; i++) {
        shell.aiStep();
        await new Promise((r) => setTimeout(r, 90));
      }
    }, PIECES);
    expect(await hooks<number>(page, 'h.shell.session.engine.stats.pieces')).toBeGreaterThan(5);
    await expect(page.getByTestId('hud')).toBeVisible();
    const says = await hooks<number>(page, '(() => { const s = h.shell.session.engine.mods?.status(); return s ? Number(Boolean(s.objective || s.chain || s.lives || s.gauges.some((g) => g.id !== "mirror") || s.acting.length > 0)) : 0; })()');
    if (says) await expect(page.getByTestId('mod-panel')).toBeVisible();
    await page.screenshot({ path: `test-results/modes/${mode.id}.png` });

    // To its end: over the top, or for a mode that ends otherwise, by its goal.
    const over = (): Promise<boolean> => hooks<boolean>(page, 'h.shell.session.engine.isOver');
    for (let i = 0; i < DROPS && !(await over()); i++) {
      await page.keyboard.press('Space');
      await page.waitForTimeout(30);
    }
    if (rules.topOut === 'clearBoard') {
      expect(await over(), 'nothing ends it but the player').toBe(false);
      await page.keyboard.press('Escape');
      await page.getByTestId('pause-quit').click();
      await expect(page.getByTestId('main-menu')).toBeVisible();
      return;
    }
    if (!(await over())) await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
    await expect(page.getByTestId('results-screen')).toBeVisible();
    await expect(page.getByTestId('results-screen')).toContainText(mode.name);
    await expect(page.getByTestId('results-headline')).not.toBeEmpty();
    await expect.poll(() => hooks<number | undefined>(page, `h.progressStore.getState().progress.modes['${mode.id}']?.sum.games`)).toBe(1);
    await page.getByTestId('results-menu').click();
    await expect(page.getByTestId('main-menu')).toBeVisible();
  });
}
