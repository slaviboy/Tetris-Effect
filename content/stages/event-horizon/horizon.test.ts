import { describe, expect, it } from 'vitest';
import { CLUMP_SLOTS } from './clumps';
import { horizonDisc } from './disc';
import { horizonDust } from './dust';
import { SHADOW } from './optics';
import { horizonRocks } from './rocks';
import { horizonSky } from './sky';
import manifest from './stage.json';
import { horizonStar, tideSpec } from './star';
import { layTide } from './tide';
import { shadowDegrees } from './view';

/*
 * What the layers of this world must agree on. Each has its own parameters, so nothing else would
 * notice when one of them is changed alone.
 */
const { layers } = manifest.environment;
const params = (id: string): unknown => layers.find((l) => l.id === id)?.params;
const sky = horizonSky.schema.parse(params('sky'));
const disc = horizonDisc.schema.parse(params('disc'));
const star = horizonStar.schema.parse(params('star'));
const comet = horizonStar.schema.parse(params('comet'));
const rocks = horizonRocks.schema.parse(params('rocks'));
const dust = horizonDust.schema.parse(params('dust'));

describe('the layers of the world', () => {
  it('agree on where the hole stands and how it leans', () => {
    for (const [name, l] of Object.entries({ sky, star, comet, rocks, dust })) expect(l.hole, name).toEqual(disc.hole);
  });

  it('leave every tuned number to the code; only the comet, a star of its own kind, has some', () => {
    for (const l of layers) expect(Object.keys(l.params).length > 0, l.id).toBe(l.id === 'comet');
  });

  it('let the torn star become gas of the disc it falls into', () => {
    expect([star.period, comet.period]).toEqual([disc.period, disc.period]);
    expect(star.colors).toEqual(disc.colors);
    // The disc glows from the star while its gas is on the way in: after its nearest point, before it is lost in the disc.
    const { lead } = layTide(tideSpec(star));
    expect(disc.feast.delay).toBeGreaterThan(lead);
    expect(disc.feast.delay + disc.feast.rise).toBeLessThan(lead + star.joins + 1);
  });

  it('leave a wide black shadow behind the board, with no star in it', () => {
    expect(shadowDegrees(sky.hole)).toBeGreaterThan(18);
    expect(sky.ring).toBeGreaterThan(SHADOW);
  });

  it('keep to the dots one world may have at High detail', () => {
    const dots = sky.stars + sky.band + sky.galaxy + disc.count + disc.ring.count + CLUMP_SLOTS * disc.clump.grains + star.count + comet.count + rocks.count + dust.count;
    expect(dots).toBeLessThanOrEqual(160_000);
  });
});
