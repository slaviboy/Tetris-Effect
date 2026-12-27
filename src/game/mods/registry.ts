import type { ModSpec } from './config';
import type { Modifier } from './modifier';
import type { ModRuntime } from './runtime';
import { bombs } from './modifiers/bombs';
import { comboWell } from './modifiers/comboWell';
import { chainReaction, garbage, quake, unstable } from './modifiers/ground';
import { infection } from './modifiers/infection';
import { mystery } from './modifiers/mystery';
import { objectives } from './modifiers/objectives';
import { gravityFlip, mirror, upsideDown } from './modifiers/orientation';
import { perfectClear } from './modifiers/perfectClear';
import { randomizer, reverseQueue } from './modifiers/pieces';
import { jelly, simple } from './modifiers/simple';
import { targets } from './modifiers/targets';
import { clock, clockBlocks, speedBurst, speedUp } from './modifiers/time';

type Make = (m: ModRuntime, spec: ModSpec) => Modifier;

/** Every modifier with more to it than a switch. A new one needs its numbers in `config.ts` and a line here. */
const MAKERS: Partial<Record<ModSpec['id'], Make>> = {
  jelly, upsideDown, mirror, gravityFlip, mystery, bombs, infection, targets, comboWell, clock, clockBlocks, garbage, speedUp,
  quake, speedBurst, randomizer, reverseQueue, chainReaction, unstable, perfectClear, objectives,
};

export function createModifier(spec: ModSpec, runtime: ModRuntime): Modifier {
  const made = MAKERS[spec.id]?.(runtime, spec) ?? simple(runtime, spec);
  if (!made) throw new Error(`No modifier ${spec.id}`);
  return made;
}
