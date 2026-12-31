import { useSettings } from '../settings/store';

/**
 * Whether the menus are the classic ones: plain lists over the picture of the world (Settings,
 * Interface, Menu style). They are what a player gets; the ones with a card for every mode are a choice.
 */
export const useClassic = (): boolean => useSettings((s) => s.interface.menuStyle === 'classic');
