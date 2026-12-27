import type { Engine } from '../../game/core/engine';
import type { ActivePiece } from '../../game/core/types';

/** Seconds a piece takes to rise back when it has been steered over something it rests on. */
const BACK = 0.09;

/**
 * A floating piece goes down smoothly instead of by whole rows. The engine moves it from cell to
 * cell and knows how far it is on its way to the next one: it is drawn there. What can be done with
 * it is decided by its cells alone. The well of the game and the small ones in the menus share this.
 */
export class Glide {
  private piece: ActivePiece | null = null;
  private y = 0;

  /** How far from its cells the piece is drawn, in cells: 0 is where they are, -1 one row further down. */
  update(engine: Pick<Engine, 'active' | 'companion' | 'fallProgress'>, floats: boolean, dt: number): number {
    const p = engine.active;
    // Two pieces share one offset, and they are never equally far.
    if (!p || !floats || engine.companion) {
      this.piece = null;
      return 0;
    }
    const to = p.y - engine.fallProgress;
    if (this.piece !== p || to <= this.y) this.y = to;
    else this.y = Math.max(p.y - 1, to + (this.y - to) * Math.exp(-dt / BACK));
    this.piece = p;
    return this.y - p.y;
  }
}
