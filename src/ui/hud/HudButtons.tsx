import type { ReactNode } from 'react';
import { shell } from '../../app/GameShell';
import { controlLabel } from '../../input/mappings/bindings';
import { useSettings } from '../../settings/store';

/** A round button over the game. It acts as it is pressed, like a key: a second finger on the glass is never clicked with. */
function HudButton(props: { name: 'pause' | 'mute'; label: string; hint?: string; on?: boolean; onPress: () => void; children: ReactNode }): ReactNode {
  const { name, label, hint, on, onPress, children } = props;
  return (
    <button
      type="button"
      className={`hud-button hud-${name}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onPress();
      }}
      onClick={(e) => {
        if (e.detail === 0) onPress();
      }}
      aria-label={label}
      aria-pressed={on}
      title={hint}
      data-testid={`hud-${name}`}
    >
      {children}
    </button>
  );
}

/** Pause, and beside it the sound: off at a press, and on again. */
export function HudButtons(): ReactNode {
  const silent = useSettings((s) => s.audio.muted || !s.audio.enabled);
  const key = useSettings((s) => s.keyboard.mute[0]);
  const does = silent ? 'Sound on' : 'Mute';
  return (
    <>
      <HudButton name="mute" label="Mute" hint={key ? `${does} (${controlLabel(key)})` : does} on={silent} onPress={() => shell.toggleMute()}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3.6 9.5h3.6l4.8-4v13l-4.8-4H3.6z" fill="currentColor" />
          {silent ? <path d="m15.8 9.4 5.2 5.2M21 9.4l-5.2 5.2" /> : <path d="M15.5 9.1a4.1 4.1 0 0 1 0 5.8M18.3 6.3a8.1 8.1 0 0 1 0 11.4" />}
        </svg>
      </HudButton>
      <HudButton name="pause" label="Pause" onPress={() => shell.togglePause()}>
        <span />
        <span />
      </HudButton>
    </>
  );
}
