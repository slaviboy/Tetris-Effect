/** Points to the next level: a little more for each, up to a size that stays. */
const FIRST = 500;
const MORE = 100;
const MOST = 3000;

export const levelSize = (level: number): number => Math.min(MOST, FIRST + MORE * (level - 1));

export interface PlayerLevel {
  readonly level: number;
  /** Points within the level, and how many it takes. */
  readonly into: number;
  readonly size: number;
}

/** The level for so many points. Everybody begins at 1, and there is no last one. */
export function levelAt(xp: number): PlayerLevel {
  let level = 1;
  let into = Math.max(0, Math.floor(xp));
  while (into >= levelSize(level)) {
    into -= levelSize(level);
    level++;
    // From here on every level is as big as the next: no need to go through them one by one.
    if (levelSize(level) === MOST && into >= MOST) {
      const more = Math.floor(into / MOST);
      level += more;
      into -= more * MOST;
    }
  }
  return { level, into, size: levelSize(level) };
}

/** All the points up to the beginning of a level. */
export function xpFor(level: number): number {
  let xp = 0;
  for (let l = 1; l < level; l++) xp += levelSize(l);
  return xp;
}
