import type { ReactNode } from 'react';
import { PAD_GAP, type ScreenLayout } from '../../app/screenLayout';
import type { TouchAction } from '../../input/touch/touchControl';

/** Line drawings on a grid of 24, like those of the power-ups. */
const TURN = <path d="M18.9 15.4A7.600 7.600 0 1 1 17.300 6.500L19.700 8.700M19.900 3.700v5.100h-5.100" />;
const HALF = <path d="M4.400 10.400A7.800 7.800 0 0 1 18.600 8M19.600 3.700v5h-5" />;
const ICONS: Readonly<Partial<Record<TouchAction, ReactNode>>> = {
  moveLeft: <path d="M15.200 4.800 8 12l7.200 7.200" />,
  moveRight: <path d="M8.800 4.800 16 12l-7.200 7.200" />,
  softDrop: <path d="M4.800 8.800 12 16l7.200-7.200" />,
  hardDrop: <path d="M12 3.200v11.600M6.800 9.900 12 15.100l5.200-5.200M4.800 20.400h14.400" />,
  rotateCW: TURN,
  rotateCCW: <g transform="matrix(-1 0 0 1 24 0)">{TURN}</g>,
  rotate180: (
    <>
      {HALF}
      <g transform="rotate(180 12 12)">{HALF}</g>
    </>
  ),
};

const LABELS: Readonly<Partial<Record<TouchAction, string>>> = {
  moveLeft: 'Move left',
  moveRight: 'Move right',
  softDrop: 'Soft drop',
  hardDrop: 'Hard drop',
  rotateCW: 'Turn right',
  rotateCCW: 'Turn left',
  rotate180: 'Turn over',
  hold: 'Hold',
};

function ThumbButton(props: { action: TouchAction; wide?: boolean }): ReactNode {
  const { action, wide } = props;
  return (
    // TouchControl does the rest: it finds the action in the attribute.
    <button type="button" className={`thumb-button ${wide ? 'is-wide' : ''}`} data-touch={action} tabIndex={-1} aria-label={LABELS[action]} data-testid={`touch-${action}`}>
      {ICONS[action] ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {ICONS[action]}
        </svg>
      ) : (
        LABELS[action]
      )}
    </button>
  );
}

/** Buttons for the thumbs in the lower corners: moving on one side, turning and dropping on the other. */
export function TouchPad(props: { pad: NonNullable<ScreenLayout['pad']>; mirrored: boolean; turned: boolean; halfTurns: boolean }): ReactNode {
  const { pad, mirrored, turned, halfTurns } = props;
  const size = { gap: PAD_GAP, gridTemplateColumns: `repeat(2, ${pad.width}px)`, gridAutoRows: `${pad.height}px` };
  return (
    <div className={`touch-pad ${mirrored ? 'is-mirrored' : ''} ${turned ? 'is-turned' : ''}`} data-testid="touch-pad">
      <div className="thumb-group" style={size}>
        <ThumbButton action="moveLeft" />
        <ThumbButton action="moveRight" />
        <ThumbButton action="softDrop" />
        <ThumbButton action="hold" />
      </div>
      <div className="thumb-group" style={size}>
        <ThumbButton action="rotateCCW" />
        <ThumbButton action="rotateCW" />
        {halfTurns ? <ThumbButton action="rotate180" /> : null}
        <ThumbButton action="hardDrop" wide={!halfTurns} />
      </div>
    </div>
  );
}
