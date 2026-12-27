import { useApp } from '../app/stores';
import { useSettings } from '../settings/store';
import { controlLabel, MENU_KEYS, MENU_PAD } from '../input/mappings/bindings';

/** Whether the player uses fingers: then nothing on the screen speaks of keys, and every way out has a button. */
export const useTouch = (): boolean => useApp((s) => s.device) === 'touch';

/** Labels for confirm/back on the device the player is currently using. */
export function useConfirmBackLabels(): { confirm: string; back: string } {
  const device = useApp((s) => s.device);
  const family = useApp((s) => s.padFamily);
  const keyboard = useSettings((s) => s.keyboard);
  const gamepad = useSettings((s) => s.gamepad);
  const swap = useSettings((s) => s.controller.swapConfirmBack);
  if (device === 'gamepad') {
    const confirm = (swap ? gamepad.back : gamepad.confirm)[0] ?? 'button:0';
    const back = (swap ? gamepad.confirm : gamepad.back)[0] ?? 'button:1';
    return { confirm: controlLabel(confirm, family), back: controlLabel(back, family) };
  }
  return { confirm: controlLabel(keyboard.confirm[0] ?? 'Enter'), back: controlLabel(keyboard.back[0] ?? 'Escape') };
}

/** Labels for the two controls that turn to the tab before and to the one after. */
export function useTabLabels(): { prev: string; next: string } {
  const pad = useApp((s) => s.device) === 'gamepad';
  const family = useApp((s) => s.padFamily);
  const controls = pad ? MENU_PAD : MENU_KEYS;
  return { prev: controlLabel(controls.tabPrev[0] ?? '', family), next: controlLabel(controls.tabNext[0] ?? '', family) };
}

/** What the three power-ups are on, for the device the player is currently using. */
export function useAbilityKeys(): readonly string[] {
  const pad = useApp((s) => s.device) === 'gamepad';
  const family = useApp((s) => s.padFamily);
  const bindings = useSettings((s) => (pad ? s.gamepad : s.keyboard));
  return (['ability1', 'ability2', 'ability3'] as const).map((action) => {
    const control = bindings[action][0];
    return control ? controlLabel(control, family) : '';
  });
}
