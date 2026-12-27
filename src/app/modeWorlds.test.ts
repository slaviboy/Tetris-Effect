import { describe, expect, it } from 'vitest';
import { homeOf, pickWorld, worldFor } from './modeWorlds';

const all = (): boolean => true;

describe('the world a mode is played in', () => {
  it('is the one a mode is at home in, until the player picks another for it', () => {
    expect(worldFor({ worlds: {}, stageId: 'moving-sands' }, 'jelly', all)).toBe(homeOf('jelly'));
    expect(worldFor({ worlds: { jelly: 'the-abyss' }, stageId: 'moving-sands' }, 'jelly', all)).toBe('the-abyss');
  });

  it('is the world chosen for play in general for modes without a home', () => {
    expect(homeOf('marathon')).toBeNull();
    expect(worldFor({ worlds: {}, stageId: 'moving-sands' }, 'marathon', all)).toBe('moving-sands');
  });

  it('passes over worlds that are not there any more', () => {
    const there = (id: string): boolean => id !== 'gone' && id !== homeOf('jelly');
    expect(worldFor({ worlds: { jelly: 'gone' }, stageId: 'moving-sands' }, 'jelly', there)).toBe('moving-sands');
  });

  it('a pick stays with its mode, and picking the home again forgets it', () => {
    const setup = { worlds: { bomb: 'the-abyss' }, stageId: 'moving-sands' };
    expect(pickWorld(setup, 'jelly', 'night-train')).toEqual({ worlds: { bomb: 'the-abyss', jelly: 'night-train' } });
    expect(pickWorld({ ...setup, worlds: { bomb: 'the-abyss', jelly: 'night-train' } }, 'jelly', homeOf('jelly')!)).toEqual({ worlds: { bomb: 'the-abyss' } });
    // The old modes go on sharing one choice.
    expect(pickWorld(setup, 'marathon', 'night-train')).toEqual({ stageId: 'night-train' });
  });
});
