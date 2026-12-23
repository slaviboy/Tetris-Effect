import { Group } from 'three/webgpu';
import { floatUniform, frameUniforms, type ComponentFactory } from '@prismfall/sdk';
import { directorSchema, gustAt, MonsoonDirector, type DirectorParams, type Gust } from './director';
import { stepValley, tellValley, valley } from './valley';

/** How much of a gust is heard: as long as it crosses in front of the viewer. */
const passing = (g: Gust, time: number): number => gustAt(g, 0, -40, time);

/**
 * The weather and the work of the season: the director that thins the rain as the run goes on, has
 * the fields planted, sends the water down the steps after a clear and has the lanterns lit after a
 * QUAD. It draws nothing; the other layers read what it decides.
 */
export const monsoonWeather: ComponentFactory<DirectorParams> = {
  type: 'monsoonWeather',
  version: 1,
  description: 'The director of the valley: rain, wind, planting, and the answers to landings, clears and QUADs.',
  schema: directorSchema,
  create(ctx, p) {
    const v = valley(ctx);
    v.director = new MonsoonDirector(p);
    const mood = { rain: floatUniform(1), wind: floatUniform(1), open: floatUniform(1) };
    let now = frameUniforms.time.value;
    return {
      object: new Group(),
      // What the living profile and the music's sections make of the weather: multipliers.
      reactive: mood,
      update(frame) {
        now = frame.time;
        stepValley(v, frame, { rain: mood.rain.value, wind: mood.wind.value, open: mood.open.value });
        const rain = v.u.rain.value;
        ctx.sounds.weather?.({ rain: Math.min(1, rain * 0.62) * frame.presence, wind: Math.min(1, v.u.wind.value * 0.35) * frame.presence, gust: Math.min(1, frame.game.clearWave * 0.3 + passing(v.director.gust, now) * 0.5), surfaces: { water: 0.9, foliage: 0.5, rock: 0.05, wood: 0 } });
      },
      onGameEvent(e) {
        tellValley(v, e, now);
      },
      onCall(call) {
        const events = frameUniforms.worldEvents.value;
        if (events <= 0) return;
        const num = (name: string, or: number): number => (typeof call.params[name] === 'number' ? call.params[name] : or);
        // A gust crosses the valley.
        if (call.action === 'pass') v.director.blow(now, p.wind.gust * call.strength * events);
        // Water runs over the banks down to the rank `to` of the stair (0 its foot, 1 its top).
        else if (call.action === 'show') v.director.overflow(now, num('to', 0.5), num('strength', 0.4) * call.strength * events);
        // `share` of the lanterns are set out for `seconds`; without a share, all of them, as after a QUAD.
        else if (call.action === 'burst' && num('share', 1) < 1) v.director.watch(now, num('share', 0.2) * events, num('seconds', 12));
        else if (call.action === 'burst') v.director.light(now, events);
      },
      dispose: () => undefined,
    };
  },
};
