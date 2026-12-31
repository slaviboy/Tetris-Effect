import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTouch } from '../hints';
import { useClassic } from '../menuStyle';
import { useNavAdjust } from '../navigation/useNavScope';
import { useLatest } from '../useLatest';
import { hoverFocus } from '../navigation/hoverFocus';

/** A primary menu entry: large display type, shows its description while focused. */
export function MenuItem(props: {
  label: string;
  description?: string;
  onSelect: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  badge?: string;
  testId?: string;
}): ReactNode {
  return (
    <button
      type="button"
      className="menu-item"
      data-focusable
      data-autofocus={props.autoFocus ? '' : undefined}
      data-testid={props.testId}
      disabled={props.disabled}
      onClick={props.onSelect}
      onMouseEnter={hoverFocus}
    >
      <span className="menu-item-label">{props.label}</span>
      {props.badge ? <span className="menu-item-badge">{props.badge}</span> : null}
      {props.description ? <span className="menu-item-desc">{props.description}</span> : null}
    </button>
  );
}

/** Vertical list with the spectral rail; the caret glides to the focused item. */
export function MenuList(props: { children: ReactNode; className?: string }): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const [caret, setCaret] = useState<{ top: number; height: number } | null>(null);

  const place = useCallback((target: HTMLElement | null) => {
    const list = ref.current;
    if (!list || !target || !list.contains(target)) return;
    const label = target.querySelector<HTMLElement>('.menu-item-label') ?? target;
    const lr = list.getBoundingClientRect();
    const r = label.getBoundingClientRect();
    setCaret({ top: r.top - lr.top + list.scrollTop, height: r.height });
  }, []);

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const onFocus = (e: FocusEvent): void => place(e.target as HTMLElement);
    list.addEventListener('focusin', onFocus);
    if (document.activeElement instanceof HTMLElement) place(document.activeElement);
    return () => list.removeEventListener('focusin', onFocus);
  }, [place]);

  return (
    <div className={`menu-list ${props.className ?? ''}`} ref={ref}>
      <div className="rail" aria-hidden>
        {caret ? <div className="rail-caret" style={{ transform: `translateY(${caret.top}px)`, height: caret.height }} /> : null}
      </div>
      {props.children}
    </div>
  );
}

/** Plain secondary button (row actions, dialogs). */
export function Button(props: {
  children: ReactNode;
  onClick: () => void;
  tone?: 'default' | 'primary' | 'danger';
  disabled?: boolean;
  autoFocus?: boolean;
  /** It leads out of the screen: whoever comes back begins somewhere else. */
  exit?: boolean;
  testId?: string;
  title?: string;
}): ReactNode {
  return (
    <button
      type="button"
      className={`btn btn-${props.tone ?? 'default'}`}
      data-focusable
      data-nav-exit={props.exit ? '' : undefined}
      data-autofocus={props.autoFocus ? '' : undefined}
      data-testid={props.testId}
      disabled={props.disabled}
      onClick={props.onClick}
      title={props.title}
      onMouseEnter={hoverFocus}
    >
      {props.children}
    </button>
  );
}

interface RowProps {
  label: string;
  description?: string;
  testId?: string;
}

function RowText(props: RowProps): ReactNode {
  return (
    <span className="setting-text">
      <span className="setting-label">{props.label}</span>
      {props.description ? <span className="setting-desc">{props.description}</span> : null}
    </span>
  );
}

/** A row that says how something stands, and leads to where it can be changed. */
export function ValueRow(props: RowProps & { value: string; onSelect: () => void }): ReactNode {
  return (
    <button type="button" className="setting-row value-row" data-focusable data-testid={props.testId} onClick={props.onSelect} onMouseEnter={hoverFocus}>
      <RowText {...props} />
      <span className="row-value">{props.value}</span>
    </button>
  );
}

/** On/off switch row. Confirm toggles; left/right also set it. */
export function ToggleRow(props: RowProps & { value: boolean; onChange: (v: boolean) => void }): ReactNode {
  const ref = useNavAdjust<HTMLButtonElement>((d) => props.onChange(d > 0));
  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={props.value}
      className="setting-row"
      data-focusable
      data-nav-adjust
      data-testid={props.testId}
      onClick={() => props.onChange(!props.value)}
      onMouseEnter={hoverFocus}
    >
      <RowText {...props} />
      <span className={`switch ${props.value ? 'on' : ''}`} aria-hidden>
        <span className="switch-knob" />
      </span>
    </button>
  );
}

/** Numeric slider row driven by left/right or the pointer. */
export function SliderRow(
  props: RowProps & {
    value: number;
    min: number;
    max: number;
    step: number;
    format?: (v: number) => string;
    onChange: (v: number) => void;
  },
): ReactNode {
  const { min, max, step, value, onChange } = props;
  const clamp = (v: number): number => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const ref = useNavAdjust<HTMLDivElement>((d) => onChange(clamp(value + d * step)));
  const trackRef = useRef<HTMLDivElement>(null);
  const pct = ((value - min) / (max - min)) * 100;
  const fromPointer = (clientX: number): void => {
    const r = trackRef.current?.getBoundingClientRect();
    if (!r) return;
    onChange(clamp(min + ((clientX - r.left) / r.width) * (max - min)));
  };
  return (
    <div
      ref={ref}
      className="setting-row"
      role="slider"
      tabIndex={0}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={props.label}
      data-focusable
      data-nav-adjust
      data-testid={props.testId}
      onMouseEnter={hoverFocus}
    >
      <RowText {...props} />
      <span className="slider">
        <span
          className="slider-track"
          ref={trackRef}
          // A finger that comes down here may only want to scroll the page: it takes hold when it goes sideways or is lifted again on the spot.
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            if (e.pointerType !== 'touch') fromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons & 1) fromPointer(e.clientX);
          }}
          onPointerUp={(e) => {
            if (e.pointerType === 'touch') fromPointer(e.clientX);
          }}
        >
          <span className="slider-fill" style={{ width: `${pct}%` }} />
          <span className="slider-thumb" style={{ left: `${pct}%` }} />
        </span>
        <span className="slider-value">{props.format ? props.format(value) : String(value)}</span>
      </span>
    </div>
  );
}

interface ChoiceProps<T extends string | number> extends RowProps {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}

/** Which option is chosen, and the ways to another one: so many further, round and round, or straight to it. */
function choiceOf<T extends string | number>(props: ChoiceProps<T>): { at: number; label: string; take: (i: number) => void; step: (by: number) => void } {
  const { options } = props;
  const at = Math.max(0, options.findIndex((o) => o.value === props.value));
  const take = (i: number): void => {
    const next = options[i];
    if (next) props.onChange(next.value);
  };
  return { at, label: options[at]?.label ?? '', take, step: (by) => take((at + by + options.length) % options.length) };
}

/** Choice row: cycles options with left/right or confirm. Fingers open the list of the phone or tablet itself. */
export function ChoiceRow<T extends string | number>(props: ChoiceProps<T>): ReactNode {
  return useTouch() ? <ChoiceList {...props} /> : <ChoiceStepper {...props} />;
}

function ChoiceList<T extends string | number>(props: ChoiceProps<T>): ReactNode {
  const { at, label, take, step } = choiceOf(props);
  return (
    <div className="setting-row" data-testid={props.testId}>
      <RowText {...props} />
      <span className="choice">
        <button type="button" className="choice-arrow" aria-label={`${props.label}: the one before`} onClick={() => step(-1)}>
          ‹
        </button>
        <span className="choice-value">
          {label}
          <select aria-label={props.label} value={at} onChange={(e) => take(Number(e.target.value))}>
            {props.options.map((o, i) => (
              <option key={o.value} value={i}>
                {o.label}
              </option>
            ))}
          </select>
        </span>
        <button type="button" className="choice-arrow" aria-label={`${props.label}: the next one`} onClick={() => step(1)}>
          ›
        </button>
      </span>
    </div>
  );
}

function ChoiceStepper<T extends string | number>(props: ChoiceProps<T>): ReactNode {
  const { label, step } = choiceOf(props);
  const ref = useNavAdjust<HTMLButtonElement>(step);
  return (
    <button
      ref={ref}
      type="button"
      className="setting-row"
      data-focusable
      data-nav-adjust
      data-testid={props.testId}
      onClick={() => step(1)}
      onMouseEnter={hoverFocus}
    >
      <RowText {...props} />
      <span className="choice">
        <span className="choice-arrow" aria-hidden onClick={(e) => { e.stopPropagation(); step(-1); }}>‹</span>
        <span className="choice-value">{label}</span>
        <span className="choice-arrow" aria-hidden onClick={(e) => { e.stopPropagation(); step(1); }}>›</span>
      </span>
    </button>
  );
}

/**
 * A row whose choices all stand beside each other: left and right move between them, a press takes the
 * next one, and the pointer picks. For few choices with short names; `ChoiceRow` holds the others, and
 * all of them in the classic menus.
 */
export function SegmentRow<T extends string>(props: ChoiceProps<T>): ReactNode {
  return useClassic() ? <ChoiceRow {...props} /> : <Segments {...props} />;
}

function Segments<T extends string>(props: ChoiceProps<T>): ReactNode {
  const at = Math.max(0, props.options.findIndex((o) => o.value === props.value));
  const take = (i: number): void => {
    const next = props.options[i];
    if (next && i !== at) props.onChange(next.value);
  };
  const ref = useNavAdjust<HTMLDivElement>((d) => take(Math.min(props.options.length - 1, Math.max(0, at + d))));
  return (
    <div
      ref={ref}
      className="segment-row"
      role="radiogroup"
      tabIndex={0}
      aria-label={props.label}
      data-focusable
      data-nav-adjust
      data-testid={props.testId}
      onClick={() => take((at + 1) % props.options.length)}
      onMouseEnter={hoverFocus}
    >
      <span className="segment-label">{props.label}</span>
      <span className="segments">
        {props.options.map((o, i) => (
          <span
            key={o.value}
            role="radio"
            aria-checked={i === at}
            className="segment"
            data-choice={o.value}
            onClick={(e) => {
              e.stopPropagation();
              take(i);
            }}
          >
            {o.label}
          </span>
        ))}
      </span>
      {props.description ? <span className="segment-desc">{props.description}</span> : null}
    </div>
  );
}

/** Horizontal tab strip; L/R (tabPrev/tabNext) handled by the parent scope. */
export function Tabs<T extends string>(props: { tabs: readonly { id: T; label: string }[]; value: T; onChange: (id: T) => void }): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  // On a small screen they stand in one line that is longer than the screen.
  useLayoutEffect(() => {
    ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [props.value]);
  return (
    <div className="tabs" role="tablist" ref={ref}>
      {props.tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === props.value}
          className={`tab ${t.id === props.value ? 'active' : ''}`}
          onClick={() => props.onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Keeps a value in sync with a setInterval-driven reader without React re-renders. */
export function useTicker(read: () => string, intervalMs: number): React.RefObject<HTMLSpanElement | null> {
  const ref = useRef<HTMLSpanElement>(null);
  const reader = useLatest(read);
  useEffect(() => {
    const id = setInterval(() => {
      if (ref.current) ref.current.textContent = reader.current();
    }, intervalMs);
    if (ref.current) ref.current.textContent = reader.current();
    return () => clearInterval(id);
  }, [intervalMs, reader]);
  return ref;
}
