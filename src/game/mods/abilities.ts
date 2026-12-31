import type { GoneCell } from '../core/types';
import { MARK } from './config';
import type { AbilitySlot, Clear, ModFlags, ModStatus } from './modifier';
import type { ModRuntime } from './runtime';

/** The power-ups a player can take along. Clears fill one bar of energy, and each use empties some of it. */
export const ABILITY_IDS = ['slow', 'freeze', 'bomb', 'lineCleaner', 'shuffle', 'gravity', 'shield', 'double', 'clearScreen'] as const;
export type AbilityId = (typeof ABILITY_IDS)[number];

export interface AbilityDefinition {
  /** Energy it takes, out of ENERGY_MAX. */
  readonly cost: number;
  /** From one use to the next, ms. */
  readonly cooldownMs: number;
  /** How long it acts, ms; 0: at once. */
  readonly ms: number;
  readonly flags?: ModFlags;
}

export const ENERGY_MAX = 100;
export const ENERGY_START = 30;
export const ABILITY_SLOTS = 3;
/** What goes along until a player chooses. */
export const DEFAULT_LOADOUT: readonly AbilityId[] = ['slow', 'bomb', 'lineCleaner'];

export const ABILITIES: Readonly<Record<AbilityId, AbilityDefinition>> = {
  slow: { cost: 25, cooldownMs: 20_000, ms: 9000, flags: { fall: 30, lock: 220 } },
  freeze: { cost: 35, cooldownMs: 30_000, ms: 5000, flags: { frozen: true } },
  bomb: { cost: 35, cooldownMs: 18_000, ms: 0 },
  lineCleaner: { cost: 30, cooldownMs: 18_000, ms: 0 },
  shuffle: { cost: 15, cooldownMs: 10_000, ms: 0 },
  gravity: { cost: 25, cooldownMs: 20_000, ms: 4000, flags: { rising: true } },
  shield: { cost: 30, cooldownMs: 32_000, ms: 20_000, flags: { shield: true } },
  double: { cost: 40, cooldownMs: 40_000, ms: 20_000, flags: { score: 200 } },
  clearScreen: { cost: 100, cooldownMs: 90_000, ms: 0 },
};

/** Energy for the lines of one clear (index: lines). */
const CHARGE = [0, 4, 10, 17, 28] as const;

interface Slot {
  readonly id: AbilityId;
  cooldown: number;
  acting: number;
}

/** Energy, cooldowns and effects of the power-ups in one game. */
export class Abilities {
  private energy = ENERGY_START;
  private readonly slots: Slot[];

  constructor(
    private readonly mods: ModRuntime,
    loadout: readonly AbilityId[],
  ) {
    this.slots = [...new Set(loadout)].slice(0, ABILITY_SLOTS).map((id) => ({ id, cooldown: 0, acting: 0 }));
  }

  isActing(id: AbilityId): boolean {
    return this.slots.some((s) => s.id === id && s.acting > 0);
  }

  /** What the abilities in use switch on. */
  *flags(): Iterable<ModFlags> {
    for (const s of this.slots) {
      const flags = ABILITIES[s.id].flags;
      if (s.acting > 0 && flags) yield flags;
    }
  }

  charge(clear: Pick<Clear, 'lines' | 'spin' | 'perfect'>): void {
    const lines = Math.min(4, clear.lines);
    const combo = Math.min(5, Math.max(0, this.mods.engine.combo));
    this.add((CHARGE[lines] ?? 0) + combo + (clear.spin === 'none' ? 0 : 8) + (clear.perfect ? 30 : 0));
  }

  private add(points: number): void {
    const before = this.energy;
    this.energy = Math.min(ENERGY_MAX, this.energy + points);
    // Told once, at the moment it can be used again.
    for (const s of this.slots) {
      const { cost } = ABILITIES[s.id];
      if (s.cooldown === 0 && before < cost && this.energy >= cost) this.tell(s.id, 'ready');
    }
  }

  tick(): void {
    for (const s of this.slots) {
      if (s.cooldown > 0 && --s.cooldown === 0 && this.energy >= ABILITIES[s.id].cost) this.tell(s.id, 'ready');
      if (s.acting > 0 && --s.acting === 0) {
        this.mods.refresh();
        this.tell(s.id, 'ended');
      }
    }
  }

  use(index: number): void {
    const s = this.slots[index];
    if (!s) return;
    const def = ABILITIES[s.id];
    if (s.cooldown > 0 || this.energy < def.cost || !this.act(s.id)) {
      this.tell(s.id, 'denied');
      return;
    }
    this.energy -= def.cost;
    s.cooldown = def.cooldownMs;
    s.acting = def.ms;
    if (def.ms > 0) this.mods.refresh();
    this.tell(s.id, 'used');
  }

  /** The part of an ability that happens at once. False: there is nothing for it to do now. */
  private act(id: AbilityId): boolean {
    const { mods } = this;
    const { engine, board } = mods;
    switch (id) {
      case 'bomb': {
        // The falling piece turns into a bomb; the piece itself comes back after it.
        const p = engine.active;
        if (!p || p.size === 'single' || p.slide !== undefined) return false;
        const type = p.type;
        const cell = engine.activeCells().reduce((a, c) => (c.y < a.y ? c : a));
        if (!mods.control.reshape(p, { type, size: 'single', rotation: 0, x: cell.x, y: cell.y, mark: { cell: 0, id: MARK.bombBig } })) return false;
        engine.queue.putBack(type);
        return true;
      }
      case 'lineCleaner': {
        const y = this.targetRow();
        if (y === null) return false;
        const cells = Array.from({ length: board.width / mods.unit }, (_, column) => mods.blockAt(column * mods.unit, y)).flat();
        const gone = mods.remove(cells, 'ability', true);
        this.salvage(gone);
        return true;
      }
      case 'shuffle':
        engine.queue.shuffle(6, mods.rng);
        return true;
      case 'clearScreen': {
        if (board.stackHeight() === 0) return false;
        // Also what sticks out over the top edge: that is when it is needed most.
        this.salvage(mods.remove(mods.filled(board.height), 'ability', false));
        return true;
      }
      default:
        return true;
    }
  }

  /** Blocks an ability took out count for modes that wait for them to go. */
  private salvage(gone: readonly GoneCell[]): void {
    this.mods.finish({ rows: [], lines: 0, spin: 'none', chain: 0, piece: null, gone, perfect: false });
  }

  /** The row the line cleaner takes: the lowest one the falling piece would come to rest in or on. */
  targetRow(): number | null {
    const { engine, board } = this.mods;
    const top = board.stackHeight();
    if (top === 0) return null;
    const resting = engine.restingCells();
    if (resting.length === 0) return top - 1;
    const y = Math.min(...resting.map((c) => c.y));
    if (!board.isRowEmpty(y)) return y;
    // It rests on a flat top: the row under it, or the highest one when it would reach the floor.
    return y > 0 && !board.isRowEmpty(y - 1) ? y - 1 : top - 1;
  }

  private tell(id: AbilityId, state: 'used' | 'ended' | 'denied' | 'ready'): void {
    this.mods.control.emit({ type: 'ability', tick: this.mods.tickNow, id, state });
  }

  status(): NonNullable<ModStatus['energy']> {
    const slots: AbilitySlot[] = this.slots.map((s) => {
      const def = ABILITIES[s.id];
      return { id: s.id, cost: def.cost, cooldown: s.cooldown, cooldownMs: def.cooldownMs, acting: s.acting, actingMs: def.ms, ready: s.cooldown === 0 && this.energy >= def.cost };
    });
    return { value: this.energy, max: ENERGY_MAX, slots };
  }

  *state(): Iterable<number> {
    yield this.energy;
    for (const s of this.slots) yield s.cooldown * 100_000 + s.acting;
  }
}
