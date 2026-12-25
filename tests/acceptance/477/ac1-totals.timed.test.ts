import { describe, it } from 'vitest';
import { TIMEOUT, obj, requireMetal, shown, useDir, useGpu } from '../476/helpers.ts';
import { SUSTAINED_SECONDS, playEnvelope } from './envelope.ts';
import { AC, everyStatusPasses } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();

describe(`${AC[1]} the combined envelope's totals with ray-traced light on`, () => {
  it(`${AC[1]} on the reference Mac the scene holds the showpiece class's frame time at p95 and its GPU memory over five sustained runs`, () => {
    requireMetal();
    const { scene } = playEnvelope(gpu(), dir(), SUSTAINED_SECONDS, 60);
    const totals = ['frame_time', 'gpu_memory'].map((k) => [k, obj(scene[k], `the every-pass scene: ${k}`)] as const);
    console.log(`${AC[1]}: ${totals.map(([k, row]) => `${k} ${shown(row)}`).join('\n')}`);
    everyStatusPasses(Object.fromEntries(totals.map(([k, row]) => [k, String(row['verdict'])])));
  }, TIMEOUT);
});
