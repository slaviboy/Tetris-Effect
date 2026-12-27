import { useEffect, useRef, useState, type ReactNode } from 'react';
import { describeEvents } from '../../app/feedback';
import { colorNameOf, paletteFor } from '../../config/palette';
import type { Engine } from '../../game/core/engine';
import type { GameEvent } from '../../game/core/types';
import { gaugeText, objectiveText } from '../../game/mods/words';
import type { RuleConfig } from '../../game/rules/rules';
import { reducedMotion, useSettings } from '../../settings/store';
import { openDemo, type Demo, type DemoScript } from './demo';
import { WellPainter } from './WellPainter';

/** ms the show goes on after it began, before it begins again; and how long it fades between two of them. */
const SHOW_MS = 15_000;
const FADE_MS = 260;
/** Sharper than this is not worth painting. */
const MOST_PIXELS = 2;
/** ms a call-out stays under the well, and how often the standing text is read again. */
const CALL_MS = 1500;
const READ_MS = 250;

/** What stands under the well when nothing special happens: the task, or what comes next. */
function standing(engine: Engine, highContrast: boolean): string {
  const status = engine.mods?.status();
  if (!status) return '';
  if (status.objective) return objectiveText(status.objective.objective, (p) => colorNameOf(p, highContrast));
  if (status.chain) return status.chain.count > 1 ? `Combo ×${status.chain.count}` : '';
  const gauge = status.gauges.find((g) => g.warn) ?? status.gauges.find((g) => g.unit !== 'count') ?? status.gauges[0];
  if (!gauge || gauge.id === 'mirror') return '';
  const { label, value } = gaugeText(gauge);
  return `${label} ${value}`;
}

/**
 * A mode that plays itself: the real rules and the bot in a small well, from shortly before the
 * moment the mode is about, over and over. Under it stands what is going on, in words.
 */
export function ModePreview(props: { rules: RuleConfig; script: DemoScript; accent: string; label: string }): ReactNode {
  const { rules, script, accent } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const highContrast = useSettings((s) => s.accessibility.highContrast);
  // A still picture of the moment for whoever wants no movement in the menus.
  const still = useSettings((s) => !s.interface.menuAnimations || reducedMotion(s));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const painter = new WellPainter(paletteFor(highContrast), accent);
    let demo: Demo;
    let shown = 0;
    let told = -CALL_MS;
    let read = -READ_MS;

    const size = (): void => {
      const k = Math.min(MOST_PIXELS, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(el.clientWidth * k), Math.round(el.clientHeight * k)];
      if (el.width !== w) el.width = w;
      if (el.height !== h) el.height = h;
    };
    const open = (): void => {
      const start = openDemo(rules, script);
      demo = start.demo;
      painter.open(demo.engine, start.events);
      shown = 0;
      told = -CALL_MS;
      read = -READ_MS;
    };
    const say = (events: readonly GameEvent[]): void => {
      if (!caption.current) return;
      const call = describeEvents(events, demo.engine.mods?.has('comboWell')).find((c) => c.tone !== 'level' && c.tone !== 'combo');
      if (call) {
        told = shown;
        caption.current.textContent = call.title;
        caption.current.dataset.tone = call.tone;
      } else if (shown - told > CALL_MS && shown - read > READ_MS) {
        read = shown;
        caption.current.textContent = standing(demo.engine, highContrast);
        caption.current.dataset.tone = '';
      }
    };
    const play = (ms: number): void => {
      const events = demo.advance(ms);
      painter.handle(demo.engine, events);
      shown += ms;
      say(events);
    };

    size();
    open();
    if (still) {
      // The middle of the action: a moment before, then the moment.
      const lead = script.lead ?? 2400;
      for (let t = 0; t < lead + 60; t += 20) play(20);
      painter.paint(ctx, el.width, el.height, demo!.engine);
      setReady(true);
      return;
    }
    const observer = new ResizeObserver(size);
    observer.observe(el);
    let last = performance.now();
    let frame = requestAnimationFrame(function loop(now) {
      frame = requestAnimationFrame(loop);
      const dt = Math.min(50, Math.max(0, now - last));
      last = now;
      const over = demo.engine.isOver || shown > SHOW_MS;
      if (over && shown > SHOW_MS + FADE_MS) open();
      else if (demo.engine.isOver) shown = Math.max(shown + dt, SHOW_MS - 900);
      play(dt);
      painter.paint(ctx, el.width, el.height, demo.engine);
      el.style.opacity = String(Math.min(1, shown / FADE_MS, Math.max(0, (SHOW_MS + FADE_MS - shown) / FADE_MS)));
      setReady(true);
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [rules, script, accent, highContrast, still]);

  return (
    <figure className="mode-preview" data-testid="mode-preview" data-ready={ready ? '' : undefined}>
      <canvas ref={canvas} role="img" aria-label={props.label} />
      <p ref={caption} className="mode-preview-caption" aria-hidden />
    </figure>
  );
}
