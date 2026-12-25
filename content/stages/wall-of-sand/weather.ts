import { Group } from 'three/webgpu';
import { frameUniforms, z, type ComponentFactory } from '@prismfall/sdk';
import { WALL, airOf, releaseAir, tick } from './shared';
import { COURSE } from './storm';

const schema = z.object({
  /** Times the strength of the gust a clear sends over the land. */
  gust: z.number().min(0).default(1),
  /** Times the light a QUAD wakes in the wall. */
  storm: z.number().min(0).default(1),
  /** How loud the wind and the thunder in the wall are. */
  sound: z.number().min(0).max(1).default(0.8),
  thunder: z.number().min(0).max(1).default(0.5),
});
type Params = z.infer<typeof schema>;

/** Seconds between two rolls of thunder at least. */
const PAUSE = 4.5;

/**
 * What the storm does and how it sounds. It draws nothing: it sends the gusts of the clears over the
 * land, wakes the lightning in the wall for a QUAD, keeps the wind sounding, and lets the thunder come
 * after the light, the later the further the wall still is.
 */
export const weatherLayer: ComponentFactory<Params> = {
  type: 'sandstormWeather',
  version: 1,
  description: 'The storm itself: wind, gusts after clears, lightning for a QUAD, and the sounds of all of it.',
  schema,
  create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    let rolled = -99;
    let second: number | null = null;
    const comfort = () => ({ events: frameUniforms.worldEvents.value, still: frameUniforms.flashLimit.value < 0.99 });
    return {
      object: new Group(),
      reactive: air.pull,
      update(frame) {
        tick(ctx, air, frame);
        const now = u.time.value;
        if (second !== null && now >= second) {
          second = null;
          air.gusts.send(now, 0.95 * p.gust);
        }
        const near = Math.min(1, Math.max(0, 1 - u.front.value / COURSE.front[0]![1]));
        const gust = Math.min(1, air.gusts.at(now, 0.5));
        ctx.sounds.weather?.({
          rain: 0,
          wind: Math.min(1.15, 0.1 + 0.55 * u.wind.value ** 1.4 + 0.45 * u.dust.value) * p.sound * frame.presence,
          gust: gust * 0.75 * p.sound * frame.presence,
          surfaces: {},
        });
        for (const g of air.born) {
          if (frame.presence < 0.5 || now - rolled < PAUSE || g.strength < 0.25) continue;
          rolled = now;
          const a = (g.az * Math.PI) / 180;
          const away = Math.max(60, u.front.value);
          // Heard from the horizon it is a long low roll, a little nearer with the wall.
          ctx.sounds.storm?.({
            kind: 'thunder',
            x: Math.sin(a) * away,
            y: g.up * WALL,
            z: -Math.cos(a) * away,
            distance: 6500 - 3800 * near,
            energy: Math.min(1, p.thunder * g.strength * (0.55 + 0.45 * near) * frameUniforms.worldEvents.value),
            delay: 0.7 + 2.6 * (1 - near),
            channel: 'cloud',
          });
        }
      },
      onGameEvent(e) {
        if (e.kind !== 'clear') return;
        const { events, still } = comfort();
        const now = u.time.value;
        const lines = e.perfectClear ? 4 : Math.min(4, Math.max(1, e.lines));
        air.gusts.send(now, (0.42 + 0.2 * lines) * p.gust * Math.max(0.4, events));
        if (lines < 4) return;
        second = now + 1.7;
        if (events <= 0.2) return;
        air.glows.storm(now, p.storm, { events, still });
        air.surgeAge = 0;
        air.surgeSize = Math.min(1, events) * (air.reduced ? 0.6 : 1);
      },
      onCall(call) {
        const events = frameUniforms.worldEvents.value;
        if (events <= 0) return;
        const now = u.time.value;
        if (call.action === 'pass') air.gusts.send(now, 0.7 * p.gust * call.strength * events);
        else if (call.action === 'burst') air.glows.storm(now, 0.6 * p.storm * call.strength, comfort());
        // To look at one moment of the storm: it is put there at once (`at` 0..1, see COURSE).
        else if (call.action === 'show' && typeof call.params.at === 'number') air.storm.at = Math.min(1, Math.max(0, call.params.at));
      },
      dispose() {
        releaseAir(ctx);
      },
    };
  },
};
