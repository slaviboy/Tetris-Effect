import { Object3D } from 'three/webgpu';
import { z, zVec3, type ComponentFactory } from '@prismfall/sdk';
import { HOURS, Palette, hourSchema } from './hours';
import { TIMETABLE } from './journey';
import { WEATHER, lineOf, releaseLine, tick } from './shared';

const share = (v: number) => z.number().min(0).max(1).default(v);

const schema = z.object({
  /** World units a second in quiet, ordinary and intense music. A coach window's calm is about 13. */
  slow: z.number().positive().default(TIMETABLE.slow),
  cruise: z.number().positive().default(TIMETABLE.cruise),
  fast: z.number().positive().default(TIMETABLE.fast),
  /** The most the speed changes in a second, and the seconds a change takes to begin. */
  accel: z.number().positive().default(TIMETABLE.accel),
  ease: z.number().positive().default(TIMETABLE.ease),
  /** Progress of the run at which the valley, the lake, the mountains, the gorge and the coast begin. */
  arrivals: z
    .array(z.number().min(0).max(1))
    .length(5)
    .refine((a) => a.every((v, i) => i === 0 || v > a[i - 1]!), 'the regions arrive in order')
    .default([...TIMETABLE.arrivals]),
  /** Seconds a region lasts without a run to measure the journey (menus, endless play). */
  regionSeconds: z.number().positive().default(TIMETABLE.regionSeconds),
  /** Seconds a run may stand at no progress before the train travels on by its own clock. */
  patience: z.number().min(0).default(TIMETABLE.patience),
  /** Where the journey stands when the world is shown without a game: 0 fields, 1 valley, 2 lake, 3 mountains, 4 gorge, 5 coast, and the way through each. */
  start: z.number().min(0).max(5.99).default(TIMETABLE.start),
  /** Least distance along the line between two regions' borders. */
  stretch: z.number().positive().default(TIMETABLE.stretch),
  /** Share of the speed left under reduced motion. */
  reduced: share(TIMETABLE.reduced),
  /** How hard it snows in each region (0..1). */
  snow: z.array(z.number().min(0).max(1)).length(6).default([...WEATHER.snow]),
  /** Seconds the sky stays clear after a tunnel. */
  clearFor: z.number().positive().default(WEATHER.clearFor),
  /** The moon in the sky, and the sun at its highest: degrees right of straight ahead, degrees up. Both stay out of the board's cone. */
  moon: z.tuple([z.number(), z.number()]).default([...WEATHER.moon]),
  sun: z.tuple([z.number(), z.number()]).default([...WEATHER.sun]),
  /** The direction moonlight falls from on the land. */
  light: zVec3.default([...WEATHER.light]),
  /** The manifest's own `grade.contrast`: with it the darkest colours below come out as they are written. */
  contrast: z.number().positive().default(WEATHER.contrast),
  /** The colours of the night and the morning, hour by hour, as they should look on screen. */
  hours: z.array(hourSchema).min(2).default([...HOURS]),
});
type Params = z.infer<typeof schema>;

/**
 * The timetable: speed, regions, weather and hours for every other layer. It draws nothing. Put it
 * first in the manifest, so that the layers after it are built for its moon and its sun.
 */
export const journeyLayer: ComponentFactory<Params> = {
  type: 'nightTrainJourney',
  version: 1,
  description: 'The clock of Night Train: how fast the train runs, which country follows which, the weather, and the colours of the hours.',
  schema,
  async create(ctx, p) {
    const line = await lineOf(ctx);
    line.journey.timetable = { slow: p.slow, cruise: p.cruise, fast: Math.max(p.fast, p.cruise), accel: p.accel, ease: p.ease, arrivals: p.arrivals, regionSeconds: p.regionSeconds, patience: p.patience, start: p.start, stretch: p.stretch, reduced: p.reduced };
    line.journey.speed = p.cruise * (line.journey.reduced ? p.reduced : 1);
    line.weather = { snow: p.snow, clearFor: p.clearFor, moon: p.moon, sun: p.sun, light: p.light, contrast: p.contrast };
    // The shaders hold on to the present colours' own vectors: a new palette fills the same ones.
    const palette = new Palette(p.hours);
    Object.assign(palette, { now: line.palette.now });
    palette.set(0);
    line.palette = palette;
    return {
      object: new Object3D(),
      // `pace` times the speed: bind it gently, the train takes seconds to follow.
      reactive: { pace: line.pace },
      update: (frame) => tick(line, frame),
      dispose: () => releaseLine(ctx, line),
    };
  },
};
