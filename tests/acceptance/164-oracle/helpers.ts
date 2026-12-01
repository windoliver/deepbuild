import { expect } from 'vitest';
import {
  FLICKS, HITS, RATE, dropWorld, encodeWav, filmOf, hitsOf, mixCall, mixOf, pcmOf, physicsBakeOf, putAsset, runMix, runPhysics, sampleAt,
  type Drop, type Hit, type JsonObject, type Mix, type Pcm, type V3,
} from '../164/helpers.ts';

export * from '../164/helpers.ts';

export const QUANTUM = 128;
export const PULSE_FRAMES = 512;
export const PULSE = 0.5;
export const impulse = (): Float32Array => { const x = new Float32Array(PULSE_FRAMES); x[0] = PULSE; return x; };
export interface Found { sample: number; left: number; right: number }
export function impulsesIn(pcm: Pcm): Found[] {
  const out: Found[] = [];
  const [left, right] = [pcm.channels[0]!, pcm.channels[1]!];
  for (let k = 0; k < left.length; k++) if (left[k] !== 0 || right[k] !== 0) out.push({ sample: pcm.first + k, left: left[k]!, right: right[k]! });
  return out;
}
export interface Heard { hits: Hit[]; offsets: number[]; mix: Mix; pcm: Pcm }
export interface Lab { drops: readonly Drop[]; spawn?: JsonObject; rate?: number; span?: number; floorHalf?: V3; floorAt?: V3 }
export function hearImpulses(show: string, physics: string, evidence: string, lab: Lab): Heard {
  const rate = lab.rate ?? 120;
  const span = lab.span ?? 2;
  const world = dropWorld(lab.drops, rate, lab.floorHalf, lab.floorAt);
  const [baked] = runPhysics(physics, [{ call: 'bake', world, steps: span * rate }]);
  const hits = hitsOf(physicsBakeOf(baked!, 'the lab\'s world, baked alone').rows, FLICKS / rate);
  expect(hits.length, 'the fixture: each ball lands once').toBe(lab.drops.length);
  const sound = putAsset(evidence, encodeWav(impulse()));
  const film = filmOf({
    span, world, bound: false, threeD: { position: [0, 0, 0], forward: [0, 0, -1] },
    spawn: { on: HITS, play: { src: { asset: sound }, in: 0, out: Math.round((PULSE_FRAMES * FLICKS) / RATE) }, cooldown: 0, max_voices: 32, ...(lab.spawn ?? {}) },
  });
  const [reply] = runMix(show, evidence, [mixCall(film, [{ from: 0, to: span * FLICKS, write: true }])]);
  const mix = mixOf(reply!, 1, 'the lab\'s impulses');
  return { hits, offsets: hits.map((h) => sampleAt(h.t)), mix, pcm: pcmOf(evidence, mix.segments[0]!, 'the lab\'s impulses') };
}
