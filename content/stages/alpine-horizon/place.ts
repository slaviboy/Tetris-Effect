import type { ReliefFacts } from '@prismfall/sdk';
import facts from './textures/relief.json';

/** Where the level is: what the terrain tool has written down about it (scripts/build-relief.ts), the viewer's eye, the lake. */
export const FACTS = facts as ReliefFacts;
/** The viewer's eye, and the height of the lake (a unit is a metre). */
export const EYE = { x: 0, y: 1.5, z: 31 } as const;
export const LAKE = EYE.y - (FACTS.eye - FACTS.water!);
