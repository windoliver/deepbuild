import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { counted, job, openHub, outputsOf, receiptOf, statusOf, toolsOf, type Hub } from '../3569/helpers.ts';
import { ALL_STAGES, AC, KIND, RIDGES, TIMEOUT, decodeGray16, erode, json, plateItem, show } from './helpers.ts';

const FROM = json(plateItem(RIDGES, [64, 64], 1));
const PARAMS = ALL_STAGES(5_000, { fluvial: 10, thermal: 5 });

describe(`${AC[5]} the heightmap's range and quantization, and the cache`, () => {
  it(`${AC[5]} the range is the eroded heights' minimum and maximum and every 16-bit sample lies within range ÷ 65,535 ÷ 2 of its f64 height`, async () => {
    const e = await erode(PARAMS, FROM);
    const [lo, hi] = e.receipt.range;
    expect([lo, hi], 'the range is the f64 heights\' minimum and maximum').toEqual([Math.min(...e.heights), Math.max(...e.heights)]);
    expect(hi, 'the eroded heights span a range').toBeGreaterThan(lo);
    const png = decodeGray16(e.ran.outputs['height']!, 'the heightmap');
    expect([png.width, png.height], 'the heightmap has one pixel a sample').toEqual([e.nx, e.ny]);
    const bound = (hi - lo) / 65535 / 2;
    const off: string[] = [];
    for (let i = 0; i < e.heights.length; i++) {
      const read = lo + (png.values[i]! / 65535) * (hi - lo);
      if (Math.abs(read - e.heights[i]!) > bound + 1e-12) off.push(`[${i % e.nx}, ${Math.floor(i / e.nx)}] reads ${read} m for ${e.heights[i]} m`);
    }
    expect(off.slice(0, 10), `every sample lies within ${bound} m of its f64 height`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} deep_job run twice on the same key is a cache hit that starts no solver`, async () => {
    const hub = await openHub();
    expect(typeof hub === 'string' ? hub : '', 'a hub with packages/jobs/asset-tools installed').toBe('');
    const w = (hub as Hub).w;
    const tools = await toolsOf(w, KIND);
    expect(typeof tools === 'string' ? tools : '', `deep_job lists the kind ${KIND}`).toBe('');
    const tool = String((tools as { tool?: string }[])[0]?.tool);
    const path = join(w.tmp, 'from.json');
    writeFileSync(path, FROM);
    const ask = { op: 'run', kind: KIND, tool, params: JSON.stringify(PARAMS), inputs: [{ name: 'from', path }] };
    const first = await counted(w, () => job(w, ask));
    expect(statusOf(first.outcome), `the first run is done: ${first.outcome.text.slice(0, 1500)}`).toBe('done');
    const again = await counted(w, () => job(w, ask));
    expect(statusOf(again.outcome), `the rerun is done: ${again.outcome.text.slice(0, 1500)}`).toBe('done');
    const [a, b] = [receiptOf(first.outcome), receiptOf(again.outcome)];
    expect([a['cache'], b['cache']], `the first run misses and the rerun hits: ${show(b)}`).toEqual(['miss', 'hit']);
    expect(b['key'], 'the rerun has the first run\'s key').toBe(a['key']);
    expect(outputsOf(again.outcome), 'the rerun answers the stored outputs').toEqual(outputsOf(first.outcome));
    expect(first.started, 'the first run starts the solver').toBeGreaterThan(0);
    expect(again.started, 'the cache hit starts no solver').toBe(0);
  }, TIMEOUT);
});
