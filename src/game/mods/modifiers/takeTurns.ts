import type { ModId, ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';
import { shuffled } from './wells';

/** Modifiers that are the point of a mode: they never pause. */
const STEADY: ReadonlySet<ModId> = new Set(['clock', 'clockBlocks', 'speedUp', 'objectives', 'comboWell', 'perfectClear', 'targets', 'infection', 'mystery']);

/** One modifier hands over to the next this often, ms. */
const TURN_MS = 18_000;

/** For modes of one's own: only so many of the modifiers act at a time, and they take turns. */
export class TakeTurns {
  readonly steady: readonly ModSpec[];
  private readonly others: readonly ModSpec[];
  private bag: ModSpec[] = [];
  private left = TURN_MS;
  private acting: { readonly spec: ModSpec; readonly mod: Modifier }[] = [];

  constructor(
    private readonly mods: ModRuntime,
    list: readonly ModSpec[],
    private readonly atOnce: number,
  ) {
    this.steady = list.filter((s) => STEADY.has(s.id));
    this.others = list.filter((s) => !STEADY.has(s.id));
  }

  begin(): void {
    for (let i = 0; i < Math.min(this.atOnce, this.others.length); i++) this.next();
  }

  tick(): void {
    // Nothing to hand over when all of them fit.
    if (this.others.length <= this.atOnce) return;
    if (--this.left > 0) return;
    this.left = TURN_MS;
    const oldest = this.acting.shift();
    if (oldest) this.mods.stop(oldest.mod);
    this.next();
  }

  private next(): void {
    const free = (s: ModSpec): boolean => !this.acting.some((a) => a.spec.id === s.id);
    if (!this.bag.some(free)) this.bag = shuffled(this.mods.rng, this.others);
    const at = this.bag.findIndex(free);
    const spec = at >= 0 ? this.bag.splice(at, 1)[0] : undefined;
    if (spec) this.acting.push({ spec, mod: this.mods.run(spec, -1, true) });
  }
}
