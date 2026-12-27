import { useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { StageInfo } from '../../stages/registry';

/** What the screens of picture cards have in common: the worlds and the modes. */

/** While the player runs along the cards the picture behind waits this long for them to stop. */
export const REST_MS = 90;

const ICONS = {
  star: <path fill="currentColor" d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z" />,
  play: <path fill="currentColor" d="M5 2.8v14.4L17 10z" />,
  note: <path fill="currentColor" d="M7 3.5l9-2v11.2a2.8 2.8 0 1 1-1.8-2.6V5.6L8.8 6.8v8.1A2.8 2.8 0 1 1 7 12.3z" />,
  clock: <path fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" d="M10 2.4a7.6 7.6 0 1 0 0 15.2a7.6 7.6 0 1 0 0-15.2M10 5.9V10l2.9 1.8" />,
  shuffle: (
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M2.4 5.6h2.9c1.7 0 2.8.7 3.7 2.1l2 3.2c.9 1.4 2 2.1 3.7 2.1h2.7M2.4 13h2.9c1.2 0 2.1-.4 2.9-1.2M12 6.8c.8-.8 1.6-1.2 2.7-1.2h2.7M15 3l2.6 2.6L15 8.2M15 10.4l2.6 2.6-2.6 2.6"
    />
  ),
} as const;

export function Icon(props: { name: keyof typeof ICONS }): ReactNode {
  return (
    <svg className="cards-icon" viewBox="0 0 20 20" aria-hidden>
      {ICONS[props.name]}
    </svg>
  );
}

/** The value once it has stood still for a while. */
export function useRested<T>(value: T, ms: number): T {
  const [rested, setRested] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setRested(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return rested;
}

/** Whether an element holds more than it shows, also after it or its content has changed. */
export function useOverflow(ref: RefObject<HTMLElement | null>, content: unknown): boolean {
  const [over, setOver] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const look = (): void => setOver(el.scrollHeight > el.clientHeight + 1);
    look();
    const observer = new ResizeObserver(look);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, content]);
  return over;
}

/** Keeps the tab that is chosen in view where not all of them have room. */
export function useTabInView(scope: RefObject<HTMLElement | null>, tab: string | undefined): void {
  useLayoutEffect(() => {
    scope.current?.querySelector('.cards-tab:is([aria-selected="true"], [aria-current="true"])')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, [scope, tab]);
}

/** Brings a card to the middle of its grid. */
export function bring(card: HTMLElement, behavior: ScrollBehavior): void {
  const grid = card.closest('.cards-grid');
  grid?.scrollTo({ top: card.offsetTop - (grid.clientHeight - card.offsetHeight) / 2, behavior });
}

/** The colours a world lends to the screen while it stands behind it. */
export const toneOf = (info: StageInfo | undefined): CSSProperties =>
  ({ '--accent': info?.manifest?.palette.accent ?? '#6e8bff', '--ground': info?.manifest?.palette.fog ?? '#120f2a' }) as CSSProperties;
