import { paramsOf, type ModSpec } from '../config';
import type { Modifier } from '../modifier';
import type { ModRuntime } from '../runtime';

/** Modifiers that only turn switches the engine and the drawing know (see ModFlags). */
export function simple(_m: ModRuntime, spec: ModSpec): Modifier | null {
  switch (spec.id) {
    case 'hideNext':
      return { id: spec.id, flags: { hideNext: true } };
    case 'noHold':
      return { id: spec.id, flags: { noHold: true } };
    case 'noGhost':
      return { id: spec.id, flags: { noGhost: true } };
    case 'size':
      return { id: spec.id, flags: { size: paramsOf('size', spec).size } };
    case 'invisible':
      return { id: spec.id, flags: { fadeMs: paramsOf('invisible', spec).afterMs } };
    case 'darkness':
      return { id: spec.id, flags: { darkRadius: paramsOf('darkness', spec).radius } };
    case 'rotating':
      return { id: spec.id, flags: { turnMs: paramsOf('rotating', spec).turnMs } };
    case 'slippery':
      return { id: spec.id, flags: { slide: paramsOf('slippery', spec).cells } };
    case 'sticky':
      return { id: spec.id, flags: { clingMs: paramsOf('sticky', spec).clingMs, clumps: true } };
    case 'floating': {
      const { fall, lock } = paramsOf('floating', spec);
      return { id: spec.id, flags: { hover: true, fall, lock } };
    }
    case 'doubleTrouble':
      return { id: spec.id, flags: { twin: true } };
    case 'rush':
      return { id: spec.id, flags: { fall: paramsOf('rush', spec).percent } };
    case 'bonus':
      return { id: spec.id, flags: { score: paramsOf('bonus', spec).percent } };
    default:
      return null;
  }
}

/** Soft blocks: every cell of a piece sags into the gap below it; runny ones do so through the whole stack. */
export function jelly(m: ModRuntime, spec: ModSpec): Modifier {
  const { sag, runny } = paramsOf('jelly', spec);
  return {
    id: 'jelly',
    flags: { jelly: true, runny },
    placed: (_piece, cells) => {
      if (sag > 0) m.sag(cells, sag);
    },
  };
}
