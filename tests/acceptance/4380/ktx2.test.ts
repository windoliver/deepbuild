import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, MAPS_TOOL, MAP_CASES, MAP_SIZE, buildTool, fixtureKtx2, loadReading, rgbaChainBytes, runTool, transcodeFailures, useTemp,
} from './helpers.ts';

const temp = useTemp();
const SPEED_SIZE = 1024;
const SPEED_RUNS = 7;

describe(`${AC[2]} the pure-Rust KTX2 transcoder`, () => {
  it(`${AC[2]} UASTC and ETC1S maps transcode to full BC7, BC5, BC4 and ASTC 4x4 mip chains at PSNR >= 40 dB per level against the C++ reference transcoder's decode, and ASTC 4x4 cuts the map's bytes by at least half against RGBA8`, () => {
    const bin = buildTool(MAPS_TOOL);
    const out = temp();
    const run = transcodeFailures(bin, MAP_CASES, out);
    for (const r of run.readings) console.log(`${AC[2]}: ${r}`);
    const rgba = runTool(bin, ['ready', 'color', 'none', fixtureKtx2('uastc', 'color'), join(out, 'rgba8.texels')]);
    const astc = runTool(bin, ['ready', 'color', 'astc', fixtureKtx2('uastc', 'color'), join(out, 'astc.texels')]);
    const rgbaBytes = readFileSync(join(out, 'rgba8.texels')).length;
    const astcBytes = readFileSync(join(out, 'astc.texels')).length;
    const cut = 1 - astcBytes / rgbaBytes;
    console.log(`${AC[2]}: a ${MAP_SIZE} px color map holds ${rgbaBytes} B as ${String(rgba['format'])} and ${astcBytes} B as ${String(astc['format'])}: a ${(cut * 100).toFixed(1)}% cut`);
    const failures = [...run.failures];
    if (rgbaBytes !== rgbaChainBytes(MAP_SIZE, MAP_SIZE)) failures.push(`the RGBA8 chain holds ${rgbaBytes} B, not ${rgbaChainBytes(MAP_SIZE, MAP_SIZE)}`);
    if (!(cut >= 0.5)) failures.push(`ASTC 4x4 cuts the map's bytes by ${(cut * 100).toFixed(1)}% against RGBA8, under 50%`);
    expect(failures, 'every chain is whole, within 40 dB of the reference, and ASTC halves the bytes').toEqual([]);
  }, 1_800_000);

  it(`${AC[2]} the transcoder runs at least 1.5x the C++ reference transcoder's speed, p50 over ${SPEED_RUNS} runs of ${SPEED_SIZE} px maps`, () => {
    const bin = buildTool(MAPS_TOOL);
    let ours = 0;
    let reference = 0;
    for (const c of MAP_CASES) {
      const r = runTool(bin, ['speed', c.codec, c.role, c.blocks, String(SPEED_SIZE), String(SPEED_RUNS)]);
      const [o, t] = [Number(r['ours_p50_s']), Number(r['reference_p50_s'])];
      console.log(`${AC[2]}: ${c.codec} ${c.role} ${c.blocks}: ours ${(o * 1000).toFixed(2)} ms, the reference ${(t * 1000).toFixed(2)} ms (${(t / o).toFixed(2)}x)`);
      ours += o;
      reference += t;
    }
    const speedup = reference / ours;
    console.log(`${AC[2]}: over every case, ${speedup.toFixed(2)}x the reference's speed; ${loadReading()}`);
    expect(speedup, `the transcoder's p50 speed over the reference's (${loadReading()})`).toBeGreaterThanOrEqual(1.5);
  }, 1_800_000);

  it(`${AC[2]} planted twins: a transcoder that drops mip levels and one that swaps a normal map's channels each fail the chain check, naming what is wrong`, () => {
    const bin = buildTool(MAPS_TOOL);
    const drops = transcodeFailures(bin, MAP_CASES, temp(), { DEEP_CODECS_PLANT: 'transcoder_drops_mips' });
    console.log(`${AC[2]} planted transcoder_drops_mips: ${JSON.stringify(drops.failures)}`);
    const swaps = transcodeFailures(bin, MAP_CASES.filter((c) => c.role === 'normal'), temp(), { DEEP_CODECS_PLANT: 'transcoder_swaps_normal_channels' });
    console.log(`${AC[2]} planted transcoder_swaps_normal_channels: ${JSON.stringify(swaps.failures)}`);
    expect(drops.failures.join('\n'), 'the planted transcoder_drops_mips fails, naming a dropped mip level').toMatch(/dropped mip level/);
    expect(swaps.failures.join('\n'), 'the planted transcoder_swaps_normal_channels fails a normal map under 40 dB').toMatch(/normal → .*under 40 dB/);
  }, 1_800_000);
});
