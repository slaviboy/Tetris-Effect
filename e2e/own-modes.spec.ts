import type { Page } from '@playwright/test';
import { test, expect, openNewMenu, hooks, autoplay, restPointer } from './fixtures';

interface Own {
  readonly id: string;
  readonly name: string;
  readonly stageId: string;
  readonly recipe: { readonly mods: { id: string; strength: number }[]; readonly lines: number; readonly goal: string; readonly width: number; readonly abilities: string[] };
}
const saved = (page: Page): Promise<Own[]> => hooks<Own[]>(page, 'h.getSettings().creator.modes');
const running = (page: Page): Promise<void> => expect.poll(() => hooks<string>(page, 'h.shell.session?.status'), { timeout: 40_000 }).toBe('running');

async function openMine(page: Page): Promise<void> {
  await page.getByTestId('menu-play').click();
  await page.getByTestId('category-mine').click();
  await restPointer(page);
}

test.describe('modes the player makes', () => {
  test('one is put together, saved, played to its end, replayed and deleted', async ({ page }) => {
    test.setTimeout(150_000);
    await openNewMenu(page);
    await openMine(page);
    await page.getByTestId('idea-0').click();
    await expect(page.getByTestId('mode-maker')).toBeVisible();
    await expect(page.getByTestId('maker-name')).toHaveAttribute('placeholder', 'Upside down + Jelly');

    // A press puts a modifier in, further ones make it stronger, and after the last it is out again.
    const bombs = page.getByTestId('mod-bombs');
    for (const strength of [0, 1, 2]) {
      await bombs.click();
      expect((await saved(page))[0]?.recipe.mods).toContainEqual({ id: 'bombs', strength });
    }
    await bombs.click();
    await expect(bombs).toHaveAttribute('aria-pressed', 'false');
    await bombs.click();
    await expect(page.getByTestId('maker-note')).toContainText('Bombs.');
    await expect(page.getByTestId('maker-name')).toHaveAttribute('placeholder', 'Upside down + Jelly + Bombs');

    // Ten lines, one power-up, another world: all of it is saved as it is chosen.
    await page.getByTestId('maker-tab-speed').click();
    await page.getByTestId('maker-lines').focus();
    for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('maker-lines')).toHaveAttribute('aria-valuenow', '10');
    await page.getByTestId('maker-tab-power').click();
    await page.getByTestId('loadout-shield').click();
    await page.getByTestId('maker-tab-look').click();
    await page.getByTestId('setup-world').click();
    await page.getByTestId('world-moving-sands').click();
    // Back on the page it was left from.
    await expect(page.getByTestId('maker-look')).toBeVisible();
    await expect(page.getByTestId('setup-world')).toContainText('Moving Sands');
    await page.getByTestId('maker-name').fill('Pudding mine');
    const own = (await saved(page))[0]!;
    expect(own).toMatchObject({ name: 'Pudding mine', stageId: 'moving-sands', recipe: { goal: 'lines', lines: 10, abilities: ['shield'] } });
    await page.keyboard.press('Escape');
    const card = page.getByTestId(`mode-own-${own.id}`);
    await expect(card).toBeFocused();
    await expect(card).toContainText('Pudding mine');

    // It is there after a reload, and plays by its rules.
    await page.waitForTimeout(700);
    await page.reload();
    await page.getByTestId('boot-start').click();
    await page.getByTestId('menu-play').click();
    await expect(card).toBeFocused();
    await page.getByTestId('modes-play').click();
    await running(page);
    expect(await hooks<unknown>(page, 'h.shell.session.engine.rules.mods')).toMatchObject({ list: [{ id: 'upsideDown' }, { id: 'jelly' }, { id: 'bombs', everyPieces: 6 }], abilities: ['shield'] });
    expect(await hooks<unknown>(page, 'h.shell.session.engine.rules.goal')).toEqual({ kind: 'lines', lines: 10 });
    expect(await hooks<boolean>(page, "h.shell.stageManager.isShown('moving-sands')")).toBe(true);
    await autoplay(page, 200);
    await expect(page.getByTestId('results-screen')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('results-screen')).toContainText('Pudding mine');
    await page.getByTestId('results-replay').click();
    await expect.poll(() => hooks<number>(page, 'h.shell.replaySession?.positionMs ?? 0')).toBeGreaterThan(300);
    await expect(page.getByTestId('replay-bar')).toContainText('Pudding mine');
    await page.getByTestId('replay-close').click();
    await page.getByTestId('results-menu').click();

    // It has a table of its own among the high scores.
    await page.getByTestId('menu-highscores').click();
    await page.getByTestId(`scores-custom:${own.id}`).click();
    await expect(page.locator('.scores-table h2')).toHaveText('Pudding mine');
    await expect(page.getByTestId('highscores-list').locator('li')).toHaveCount(1);
    await page.keyboard.press('Escape');

    // Deleting it asks first, and takes the scores along.
    await openMine(page);
    await card.click();
    const remove = page.getByTestId('maker-delete');
    await remove.click();
    await expect(remove).toContainText('Press again');
    await remove.click();
    await expect(page.getByTestId('mode-new')).toBeFocused();
    await expect(card).toHaveCount(0);
    expect(await saved(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.getByTestId('menu-highscores').click();
    await expect(page.getByTestId('highscores-screen')).toContainText('No runs yet');
  });

  test('with the keys alone, and one that stays empty is not kept', async ({ page }) => {
    await openNewMenu(page);
    await openMine(page);
    await expect(page.getByTestId('mode-new')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mod-upsideDown')).toBeFocused();
    expect(await saved(page)).toHaveLength(1);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('mode-new')).toBeFocused();
    expect(await saved(page)).toHaveLength(0);

    await page.keyboard.press('Enter');
    await expect(page.getByTestId('mod-upsideDown')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    // Two that can take turns: now there is a choice how many act at a time.
    await expect(page.getByTestId('maker-atonce')).toBeVisible();
    await page.keyboard.press('e');
    await expect(page.getByTestId('maker-width')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    const [own] = await saved(page);
    expect(own?.recipe.mods.map((m) => m.id)).toEqual(['mirror', 'gravityFlip']);
    expect(own?.recipe.width).toBe(8);
    // The arrow keys leave the name again, and letters stay in it: no Q or E turns the page.
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('maker-name')).toBeFocused();
    await page.keyboard.type('Quebec');
    await expect(page.getByTestId('maker-well')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByTestId('maker-width')).toBeFocused();
    expect((await saved(page))[0]?.name).toBe('Quebec');
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-testid^="mode-own-"]')).toBeFocused();
  });
});
