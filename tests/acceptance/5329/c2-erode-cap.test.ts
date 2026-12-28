import { describe, expect, it } from 'vitest';
import { RIDGES, json, plateItem, type Receipt } from '../969/helpers.ts';
import { C2, ERODE_OUTPUTS, STDOUT_CAP, TIMEOUT, openHostWith, planted, pngHeader, refusalOf, sha256, toolOfKind, totalBytes } from './helpers.ts';

const KIND = 'erode';
const SIDE = 4097;
const FROM = json(plateItem(RIDGES, [SIDE - 1, SIDE - 1], 1));
const PARAMS = {
  fluvial: { k: 1e-4, m: 0.5, uplift: 0.0005, dt: 1000, steps: 1 },
  thermal: { talus: 35, rate: 0.5, steps: 1 },
  droplets: { count: 10_000, seed: 5329, capacity: 4, erode: 0.3, deposit: 0.3, evaporate: 0.01, radius: 3 },
};

describe(`${C2} an erode job at its cap runs through the host`, () => {
  it(`${C2} an erode job of 4,097 × 4,097 samples runs through the host's runJobTool, which answers its six outputs whole, past 64 MiB, and a planted erode_answers_base64 fails it`, async () => {
    const h = await openHostWith(['asset-tools']);
    const tool = toolOfKind(h, KIND);
    const params = h.host.jobParams(KIND, PARAMS);
    const wrote = await h.host.runJobTool(tool, KIND, params, { from: FROM });
    expect(Object.keys(wrote).sort(), 'the host takes erode\'s six outputs').toEqual(ERODE_OUTPUTS);
    expect(totalBytes(wrote), 'the outputs are past the 64 MiB a stdout answer holds').toBeGreaterThan(STDOUT_CAP);
    const receipt = JSON.parse(Buffer.from(wrote['receipt']!).toString('utf8')) as Receipt;
    expect(receipt.size, 'the receipt names the cap, 4,097 × 4,097 samples').toEqual([SIDE, SIDE]);
    expect(receipt.stages.map((s) => s.stage), 'the three stages ran in order').toEqual(['fluvial', 'thermal', 'droplets']);
    expect(wrote['height.f64']!.length, 'height.f64 holds 4,097² f64 heights').toBe(SIDE * SIDE * 8);
    expect(sha256(wrote['height.f64']!), 'height.f64 is the heights the last stage left, by the receipt\'s hash').toBe(receipt.stages.at(-1)!.sha256);
    for (const name of ['height', 'flow', 'deposit']) expect(pngHeader(wrote[name]!), `${name} is a 4,097 × 4,097 16-bit greyscale PNG`).toEqual({ width: SIDE, height: SIDE, depth: 16, colour: 0 });
    const drainage = JSON.parse(Buffer.from(wrote['drainage']!).toString('utf8')) as { receiver: unknown[]; area: unknown[] };
    expect([drainage.receiver.length, drainage.area.length], 'drainage holds a receiver and an area for each of the 4,097² samples').toEqual([SIDE * SIDE, SIDE * SIDE]);

    const twin = await planted('erode_answers_base64', () => refusalOf(() => h.host.runJobTool(tool, KIND, params, { from: FROM })));
    expect(twin, 'an erode that answers its outputs in base64 on stdout fails the same job through the host').not.toBe('');
  }, TIMEOUT);
});
