import { describe, expect, it } from 'vitest';
import {
  ID, LOOK, SIZE, type JsonObject, type Judged, benchmark, fiveRuns, framesOf, judge, median, num, onMetal, runGpu, settle, useOut, useReleaseGpu,
} from './helpers.ts';

const gpu = useReleaseGpu();
const out = useOut();
const ITEMS = 16;
const FRAMES = 300;
const LIMIT = 0.15;

const PAINTS: Record<'glow' | 'bevel' | 'satin' | 'drop', JsonObject> = {
  glow: { glow: { where: 'outer', role: 'glow', size: 10, opacity: 1, mode: 'normal' } },
  bevel: { bevel: { shape: 'inner', size: 5, light: { angle: 135, altitude: 30 }, highlight: { role: 'light', opacity: 0.75 }, shadow: { role: 'dark', opacity: 0.75 } } },
  satin: { satin: { role: 'satin', offset: 6, size: 8, angle: 19, opacity: 0.8, mode: 'normal' } },
  drop: { drop: { offset: [7, 5], role: 'drop' } },
};
type Side = 'bare' | keyof typeof PAINTS;
const TIMED: Side[] = ['bare', 'glow', 'bevel', 'satin'];

function film(side: Side): JsonObject {
  const items: JsonObject = {
    backdrop: { id: 'backdrop', kind: 'rect@1', layer: 'main', name: 'backdrop', order: 'a0', params: { box: [0, 0, SIZE[0], SIZE[1]], paint: { fill: { role: 'paper' } } } },
  };
  const channels: JsonObject = {};
  for (let k = 0; k < ITEMS; k++) {
    const id = `w${k}`;
    const paint: JsonObject = { fill: { role: 'title' }, ...(side === 'bare' ? {} : PAINTS[side]) };
    items[id] = { id, kind: 'text@1', layer: 'main', name: id, order: `b${String(k).padStart(2, '0')}`, params: { text: 'Paint', font: 'body', size: 60, box: { w: 400, h: 120 }, paint }, at: { pos: [60 + 460 * (k % 4), 80 + 240 * Math.floor(k / 4), 0] } };
    channels[`grow-${id}`] = { target: `items/${id}/params/size`, type: 'f32', keys: { k0: { t: '0s', value: 60, interp: 'linear' }, k1: { t: '10s', value: 72, interp: 'linear' } } };
  }
  return {
    format: 1, id: `paints-${side}`, profile: 'figure', title: `#468 paints: ${side}`, description: `Sixteen growing words at 1080p, ${side === 'bare' ? 'with no paint beside their fill' : `each with a ${side}`}.`,
    size: [...SIZE], budget: { class: 'showpiece' }, transport: { span: '10s' }, layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } }, items, channels,
  };
}
const call = (side: Side, frames: number, hash: boolean): JsonObject => ({ call: 'film2d', doc: film(side), look: LOOK, frames, fps: 30, hash });

describe(`${ID} a drop, a glow, a bevel and satin at 1080p`, () => {
  it(`${ID} a drop adds one fill, and a glow, a bevel or satin adds under 0.15 ms of GPU per item at 1080p, in five runs judged by the cores each run left idle`, async (ctx) => {
    onMetal(ctx);
    const bin = gpu();
    const sides = [...TIMED, 'drop' as const];
    const runs = await fiveRuns((warm) => {
      const replies = runGpu(ctx, bin, out(), sides.map((s) => call(s, s === 'drop' ? 30 : FRAMES, warm)));
      const frames = Object.fromEntries(sides.map((s, i) => [s, framesOf(replies[i]!, `the ${s} film`)])) as Record<Side, JsonObject[]>;
      for (const s of TIMED) expect(frames[s].length, `the ${s} film draws ${FRAMES} frames`).toBe(FRAMES);
      if (warm) {
        for (const s of ['glow', 'bevel', 'satin'] as const) expect(frames[s][0]!['pixel_hash'], `the ${s} film draws pixels the bare film doesn't, so the run times its paint`).not.toBe(frames.bare[0]!['pixel_hash']);
      }
      const fills = frames.drop.map((f, k) => num(f['fills'], `the drop film's frame ${k} fills`) - num(frames.bare[k]!['fills'], `the bare film's frame ${k} fills`));
      const gpuMs = (s: Side): number => median(frames[s].map((f, k) => num(f['gpu_ms'], `the ${s} film's frame ${k} gpu_ms`)));
      const bare = gpuMs('bare');
      return { fills, glow: Math.max(0, (gpuMs('glow') - bare) / ITEMS), bevel: Math.max(0, (gpuMs('bevel') - bare) / ITEMS), satin: Math.max(0, (gpuMs('satin') - bare) / ITEMS) };
    });
    for (const [i, r] of runs.entries()) expect(r.value.fills, `run ${i + 1}: each of the ${ITEMS} drops adds one fill, in every frame`).toEqual(r.value.fills.map(() => ITEMS));
    const { fingerprint } = await benchmark();
    const machine = fingerprint();
    const loads = runs.map((r) => r.load);
    const idle = runs.map((r) => r.idle);
    const judged: Judged[] = [];
    for (const paint of ['glow', 'bevel', 'satin'] as const) judged.push(await judge(`a ${paint}'s added GPU ms per item a frame at 1080p`, LIMIT, runs.map((r) => r.value[paint]), machine, loads, idle));
    await settle(ctx, machine, judged);
  });
});
