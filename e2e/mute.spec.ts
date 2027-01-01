import type { Page } from '@playwright/test';
import { test, expect, autoplay, hooks, openMenu, startAndPlay } from './fixtures';

/** How much of its sound the game lets out: its last fader, which takes a moment to get somewhere. */
const loudness = (page: Page): Promise<number> => hooks<number>(page, 'h.shell.audio.engine.masterFader.gain.value');
const muted = (page: Page): Promise<boolean> => hooks<boolean>(page, 'h.getSettings().audio.muted');
const pieces = (page: Page): Promise<number> => hooks<number>(page, 'h.shell.session.engine.stats.pieces');
const set = (page: Page, section: string, values: object): Promise<void> =>
  page.evaluate(([s, v]) => (window as unknown as { __GAME__: { updateSection(s: string, v: object): void } }).__GAME__.updateSection(s as string, v as object), [section, values] as const);

test.describe('muting the game', () => {
  test('the speaker beside Pause and the M key turn the sound off and on, also in the pause menu', async ({ page }) => {
    await openMenu(page);
    // The key works where the speaker shows what it did, and a menu has none.
    await page.keyboard.press('KeyM');
    expect(await muted(page)).toBe(false);

    await startAndPlay(page, 'marathon', 2);
    const speaker = page.getByTestId('hud-mute');
    await expect(speaker).toHaveAttribute('aria-pressed', 'false');
    await expect(speaker).toHaveAttribute('title', 'Mute (M)');
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.1);

    await speaker.click();
    await expect(speaker).toHaveAttribute('aria-pressed', 'true');
    await expect(speaker).toHaveAttribute('title', 'Sound on (M)');
    await expect.poll(() => loudness(page)).toBeLessThan(0.001);
    // The game went on, and the space bar drops a piece: it does not press what was clicked last.
    expect(await hooks<string>(page, 'h.shell.session.status')).toBe('running');
    const before = await pieces(page);
    await page.keyboard.press('Space');
    await expect.poll(() => pieces(page)).toBe(before + 1);
    expect(await muted(page)).toBe(true);

    await page.keyboard.press('KeyM');
    await expect(speaker).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.1);

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('pause-menu')).toBeVisible();
    await page.keyboard.press('KeyM');
    await expect(speaker).toHaveAttribute('aria-pressed', 'true');
    await speaker.click();
    await expect(speaker).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('pause-menu'), 'still paused').toBeVisible();
    await page.getByTestId('pause-resume').click();

    // To someone who plays with the mouse a click on it is no click on the well.
    await set(page, 'gameplay', { mouseControl: true });
    await expect.poll(() => hooks<string>(page, 'h.shell.session.status')).toBe('running');
    const now = await pieces(page);
    await speaker.click();
    expect(await muted(page)).toBe(true);
    await page.waitForTimeout(300);
    expect(await pieces(page)).toBe(now);

    // It stays as it was left: the next game begins without a sound, and says so.
    await page.waitForTimeout(700);
    await page.reload();
    await page.getByTestId('boot-start').click();
    await startAndPlay(page, 'marathon', 1);
    await expect(speaker).toHaveAttribute('aria-pressed', 'true');
    expect(await loudness(page)).toBeLessThan(0.001);
  });

  test('it brings back sound that was turned off in the settings, and works in a replay', async ({ page }) => {
    await openMenu(page);
    await set(page, 'audio', { enabled: false });
    await page.waitForTimeout(700);
    await page.reload();
    await page.getByTestId('boot-start').click();
    await startAndPlay(page, 'marathon', 6);
    expect(await hooks<boolean>(page, 'h.shell.audio.engine.ctx === null'), 'there has been no sound at all').toBe(true);
    const speaker = page.getByTestId('hud-mute');
    await expect(speaker).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('KeyM');
    await expect(speaker).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => hooks<string>(page, 'h.shell.audio.engine.ctx.state')).toBe('running');
    await expect.poll(() => loudness(page)).toBeGreaterThan(0.1);

    await autoplay(page, 30);
    await page.evaluate(() => (window as unknown as { __GAME__: { shell: { session: { engine: { complete(): void } } } } }).__GAME__.shell.session.engine.complete());
    await page.getByTestId('results-replay').click();
    await expect(page.getByTestId('replay-bar')).toBeVisible();
    await page.keyboard.press('KeyM');
    await expect(speaker).toHaveAttribute('aria-pressed', 'true');
    await speaker.click();
    await expect(speaker).toHaveAttribute('aria-pressed', 'false');
  });
});
