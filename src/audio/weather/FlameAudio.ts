import type { AudioEngine } from '../engine/AudioEngine';
import { MAX_ROARS, type WorldRoar } from '../worldSounds';
import { renderStormJob, type StormRenderJob, type StormWorkerRequest, type StormWorkerResponse } from './stormJobs';
import StormWorker from './stormRender.worker.ts?worker';
import type { StereoBuffer } from './stormSynth';

/** Seconds of the loop every flame plays, each at a pace of its own. */
const LOOP_SECONDS = 4.3;

interface Voice {
  readonly filter: BiquadFilterNode;
  readonly gain: GainNode;
  readonly pan: StereoPannerNode;
  last: number;
}

/**
 * The flames of a world (`WorldSounds.roar`): one voice per id, on the ambience bus. All of them play the
 * same loop of roaring noise (roarSynth.ts), which is made once, off the main thread, when the first flame
 * is lit; a low-pass opens with the brightness. A voice follows its flame closely and falls silent by
 * itself when the calls stop.
 */
export class FlameAudio {
  private readonly voices = new Map<string, Voice>();
  private loop: AudioBuffer | null = null;
  private making = false;

  constructor(private readonly engine: AudioEngine) {}

  set(d: WorldRoar): void {
    const ctx = this.engine.ctx;
    if (!ctx || !this.engine.ready) return;
    if (!this.loop) {
      if (!this.making) void this.make(ctx);
      return;
    }
    const now = ctx.currentTime;
    let v = this.voices.get(d.id);
    if (v ? now - v.last < 0.05 : d.level <= 0.001 || this.voices.size >= MAX_ROARS) return;
    if (!v) this.voices.set(d.id, (v = this.voice(ctx, this.loop, now)));
    v.last = now;
    v.filter.frequency.setTargetAtTime(420 + Math.max(0, Math.min(1, d.brightness)) * 4200, now, 0.1);
    v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, d.pan)), now, 0.1);
    const g = v.gain.gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now);
    else g.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, d.level)), now, 0.06);
    // Falls silent on its own if no update follows.
    v.gain.gain.setTargetAtTime(0, now + 0.3, 0.25);
  }

  private voice(ctx: AudioContext, loop: AudioBuffer, now: number): Voice {
    const source = ctx.createBufferSource();
    source.buffer = loop;
    source.loop = true;
    source.playbackRate.value = 0.88 + 0.09 * this.voices.size;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    filter.frequency.value = 600;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = ctx.createStereoPanner();
    source.connect(filter).connect(gain).connect(pan).connect(this.engine.ambience);
    source.start(now, (this.voices.size * 0.97) % LOOP_SECONDS);
    return { filter, gain, pan, last: now };
  }

  private async make(ctx: AudioContext): Promise<void> {
    this.making = true;
    try {
      const made = await render({ kind: 'roar', seconds: LOOP_SECONDS, seed: 1, sampleRate: ctx.sampleRate });
      if (this.engine.ctx !== ctx) return;
      const loop = ctx.createBuffer(2, made.left.length, made.sampleRate);
      loop.copyToChannel(made.left as Float32Array<ArrayBuffer>, 0);
      loop.copyToChannel(made.right as Float32Array<ArrayBuffer>, 1);
      this.loop = loop;
    } catch (err) {
      console.warn('[audio] flames unavailable', err);
    } finally {
      this.making = false;
    }
  }
}

/** One job in a worker of its own, which goes again when it is done; without workers, here. */
function render(job: StormRenderJob): Promise<StereoBuffer> {
  if (typeof Worker === 'undefined') return Promise.resolve(renderStormJob(job));
  return new Promise((resolve, reject) => {
    const worker = new StormWorker();
    worker.onmessage = (e: MessageEvent<StormWorkerResponse>) => {
      worker.terminate();
      if ('error' in e.data) reject(new Error(e.data.error));
      else resolve(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(renderStormJob(job));
    };
    worker.postMessage({ id: 1, job } satisfies StormWorkerRequest);
  });
}
