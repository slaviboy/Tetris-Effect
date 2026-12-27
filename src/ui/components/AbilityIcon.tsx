import type { ReactNode } from 'react';
import type { AbilityId } from '../../game/mods/abilities';

/** Line drawings for the power-ups, on a grid of 24. */
const SHAPES: Readonly<Record<AbilityId, ReactNode>> = {
  slow: (
    <>
      <path d="M7 3.5h10M7 20.5h10" />
      <path d="M8 3.5c0 4.5 2.6 6 4 8.5 1.4-2.5 4-4 4-8.5M8 20.5c0-4.5 2.6-6 4-8.5 1.4 2.5 4 4 4 8.5" />
      <path d="M10 18.6h4" />
    </>
  ),
  freeze: <path d="M12 2.8v18.4M4 7.4l16 9.2M20 7.4 4 16.6M9.6 4.4 12 6.6l2.4-2.2M9.6 19.6 12 17.4l2.4 2.2M4.6 11l3.1-1-.7-3.2M19.4 13l-3.1 1 .7 3.2M7 17.2l.7-3.2-3.1-1M17 6.8l-.7 3.2 3.1 1" />,
  bomb: (
    <>
      <circle cx="10.6" cy="14.2" r="6.6" />
      <path d="M15.3 9.5 17 7.8M17 7.8c.9-2.6 2-3 3.4-3.3" />
      <path d="M7.4 13.4c.3-1.5 1.2-2.4 2.6-2.8" />
      <path d="M21.4 2.6v0M22 6.4v0M18.2 2.9v0" />
    </>
  ),
  lineCleaner: (
    <>
      <path d="M3.5 5h4v4h-4zM16.5 5h4v4h-4zM10 5h4v4h-4z" opacity="0.45" />
      <path d="M2.6 14.5h18.8M18.4 11.6l3 2.9-3 2.9M5.6 11.6l-3 2.9 3 2.9" />
      <path d="M6 20.4h12" opacity="0.45" />
    </>
  ),
  shuffle: <path d="M3 7h3.6c2 0 3.4 1.2 4.6 3l2 4c1.200 1.800 2.600 3 4.600 3H21M3 17h3.600c1.300 0 2.400-.5 3.300-1.400M13.900 8.400c.9-.9 2-1.400 3.300-1.400H21M18.200 4.200 21 7l-2.800 2.800M18.200 14.200 21 17l-2.800 2.800" />,
  gravity: (
    <>
      <path d="M12 17V3.600M7 8.400l5-4.800 5 4.800" />
      <path d="M4.500 20.400h15" opacity="0.55" />
      <path d="M5 13.400v3.600M19 13.400v3.600" opacity="0.55" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.800 19.500 5.400v6.200c0 4.600-3.200 8-7.500 9.600-4.300-1.600-7.500-5-7.500-9.600V5.400z" />
      <path d="m8.700 11.800 2.400 2.400 4.400-4.600" />
    </>
  ),
  double: (
    <>
      <path d="M3.600 8.400l6 7.200M9.600 8.400l-6 7.200" />
      <path d="M13.200 8.800c.3-2 1.600-3 3.500-3 2 0 3.400 1.200 3.400 3.100 0 3.200-6.700 5-6.900 9.300h7.200" />
    </>
  ),
  clearScreen: (
    <>
      <path d="M5 3.500v17h14v-17" />
      <path d="M12 6.200l1.200 3.600 3.600 1.200-3.600 1.200L12 15.800l-1.200-3.600L7.200 11l3.600-1.200z" />
    </>
  ),
};

export function AbilityIcon(props: { id: AbilityId; className?: string }): ReactNode {
  return (
    <svg className={`ability-icon ${props.className ?? ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {SHAPES[props.id]}
    </svg>
  );
}
