import { describe, expect, it } from 'vitest';
import { AC, MAP_CASES, buildTool, transcodeFailures, useTemp } from '../4380/helpers.ts';
import { PLANTED_MAPS_TOOL } from './helpers.ts';

const temp = useTemp();

describe(`${AC[2]} the pure-Rust KTX2 transcoder`, () => {
  it(`${AC[2]} planted twins: a transcoder that drops mip levels and one that swaps a normal map's channels each fail the chain check, naming what is wrong (redraft 5297)`, () => {
    const bin = buildTool(PLANTED_MAPS_TOOL);
    const drops = transcodeFailures(bin, MAP_CASES, temp(), { DEEP_CODECS_PLANT: 'transcoder_drops_mips' });
    console.log(`${AC[2]} planted transcoder_drops_mips, built with env-plants: ${JSON.stringify(drops.failures)}`);
    const swaps = transcodeFailures(bin, MAP_CASES.filter((c) => c.role === 'normal'), temp(), { DEEP_CODECS_PLANT: 'transcoder_swaps_normal_channels' });
    console.log(`${AC[2]} planted transcoder_swaps_normal_channels, built with env-plants: ${JSON.stringify(swaps.failures)}`);
    expect(drops.failures.join('\n'), 'the planted transcoder_drops_mips fails, naming a dropped mip level').toMatch(/dropped mip level/);
    expect(swaps.failures.join('\n'), 'the planted transcoder_swaps_normal_channels fails a normal map under 40 dB').toMatch(/normal → .*under 40 dB/);
  }, 1_800_000);
});
