import { PIECE_TYPES, type PieceType } from '../pieces/pieces';
import { Rng } from './rng';

export type RandomizerConfig =
  | { readonly kind: 'bag7' }
  /** The same with a bag of its own, which may hold a piece more than once. */
  | { readonly kind: 'bag'; readonly pieces: readonly PieceType[] }
  | { readonly kind: 'random' }
  /** Practice drill: random choice among a fixed subset of tetrominoes. */
  | { readonly kind: 'drill'; readonly pieces: readonly PieceType[] };

/** Infinite deterministic piece stream with a look-ahead queue. */
export class PieceQueue {
  private readonly rng: Rng;
  private readonly config: RandomizerConfig;
  private readonly items: PieceType[] = [];
  /** How many of the next pieces were given by a puzzle; null: none, the stream has no end. */
  private given: number | null = null;
  private static readonly MIN_LOOKAHEAD = 14;

  constructor(seed: number, config: RandomizerConfig = { kind: 'bag7' }) {
    this.rng = new Rng(seed);
    this.config = config;
    this.refill();
  }

  private refill(): void {
    while (this.items.length < PieceQueue.MIN_LOOKAHEAD) {
      switch (this.config.kind) {
        case 'bag7':
        case 'bag': {
          const bag = this.config.kind === 'bag7' || this.config.pieces.length === 0 ? [...PIECE_TYPES] : [...this.config.pieces];
          for (let i = bag.length - 1; i > 0; i--) {
            const j = this.rng.nextInt(i + 1);
            [bag[i], bag[j]] = [bag[j] as PieceType, bag[i] as PieceType];
          }
          this.items.push(...bag);
          break;
        }
        case 'random':
          this.items.push(PIECE_TYPES[this.rng.nextInt(PIECE_TYPES.length)] as PieceType);
          break;
        case 'drill': {
          const pool = this.config.pieces.length > 0 ? this.config.pieces : PIECE_TYPES;
          this.items.push(pool[this.rng.nextInt(pool.length)] as PieceType);
          break;
        }
      }
    }
  }

  next(): PieceType {
    const piece = this.items.shift() as PieceType;
    if (this.given !== null && this.given > 0) this.given--;
    this.refill();
    return piece;
  }

  /** The upcoming `count` pieces without consuming them. */
  peek(count: number): readonly PieceType[] {
    return this.items.slice(0, this.given === null ? count : Math.min(count, this.given));
  }

  /** The next `count` pieces come in the opposite order. */
  reverse(count: number): void {
    this.items.splice(0, count, ...this.items.slice(0, count).reverse());
  }

  /** The next `count` pieces come in a new order, and another one than now comes first. */
  shuffle(count: number, rng: Rng): void {
    const first = this.items[0];
    const head = this.items.slice(0, count);
    for (let i = head.length - 1; i > 0; i--) {
      const j = rng.nextInt(i + 1);
      [head[i], head[j]] = [head[j] as PieceType, head[i] as PieceType];
    }
    const other = head.findIndex((p) => p !== first);
    if (head[0] === first && other > 0) [head[0], head[other]] = [head[other] as PieceType, head[0] as PieceType];
    this.items.splice(0, count, ...head);
  }

  /** Puts a piece back in front of all others. */
  putBack(piece: PieceType): void {
    this.items.unshift(piece);
    if (this.given !== null) this.given++;
  }

  /** Puzzles: exactly these pieces come next, and no others are shown behind them. */
  give(pieces: readonly PieceType[]): void {
    this.items.splice(0, this.given ?? 0, ...pieces);
    this.given = pieces.length;
  }

  /** Pieces of a puzzle that are still to come; null outside puzzles. */
  get left(): number | null {
    return this.given;
  }

  snapshot(): { items: PieceType[]; rng: [number, number, number, number] } {
    return { items: [...this.items], rng: this.rng.getState() };
  }

  restore(snap: { items: readonly PieceType[]; rng: readonly [number, number, number, number] }): void {
    this.items.length = 0;
    this.items.push(...snap.items);
    this.rng.setState(snap.rng);
  }
}
