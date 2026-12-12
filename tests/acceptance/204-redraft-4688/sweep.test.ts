import { expect, it } from 'vitest';
import { installCall, installed, judged, runShow, useShow, writePack, type Json, type Load } from './helpers.ts';

const show = useShow();
const RUNS = 5;
const PRESETS = 50;

function preset(k: number): Json {
  return {
    nodes: {
      a: { kind: 'osc', wave: 'saw', hz: 'hz' },
      b: { kind: 'osc', wave: k % 2 ? 'triangle' : 'sine', hz: 'hz' },
      sum: { kind: 'mix' },
      half: { kind: 'gain', gain: 0.25 },
      lp: { kind: 'biquad', type: 'lowpass', freq: 'cutoff', q: 'q' },
      env: { kind: 'env', attack: 0.005 + 0.0002 * k, decay: 0.2, sustain: 0.6, release: 0.3 },
      amp: { kind: 'gain', gain: 'level' },
      echo: { kind: 'delay', time: 0.12, feedback: 0.3, mix: 0.3 },
    },
    edges: [['a', 'sum', 'a'], ['b', 'sum', 'b'], ['sum', 'half', 'in'], ['half', 'lp', 'in'], ['lp', 'amp', 'in'], ['env', 'amp', 'gain'], ['amp', 'echo', 'in']],
    out: 'echo',
    params: {
      hz: { unit: 'Hz', range: [20, 2000], default: 100 + 7 * k },
      cutoff: { unit: 'Hz', range: [200, 8000], default: 1200 },
      q: { unit: 'ratio', range: [0.5, 1], default: 0.7 },
      level: { unit: 'gain', range: [0, 1], default: 0.5 },
    },
    cost: 24,
  };
}

it('#204.fe8c5ca9 the pack check\'s sweep of a pack of 50 presets with 4 params each finishes in under 10 s on the reference Mac (five runs after a warm-up)', async (ctx) => {
  const binary = show();
  const presets = Object.fromEntries(Array.from({ length: PRESETS }, (_, k) => [`p${String(k).padStart(2, '0')}@1`, preset(k)]));
  expect(Object.keys(presets).length).toBe(PRESETS);
  for (const p of Object.values(presets)) expect(Object.keys((p as Json).params).length).toBe(4);
  const dir = writePack('sweep', presets);
  const runs: number[] = [];
  const loads: Load[] = [];
  const idle: (number | null)[] = [];
  for (let round = 0; round <= RUNS; round++) {
    const ran = await runShow(binary, [installCall('sweep', dir)]);
    const r = installed(ran, 0, 'sweep');
    expect(typeof r.check_ms === 'number' && Number.isFinite(r.check_ms) && r.check_ms > 0, `install_pack reports the pack check's time, check_ms: ${JSON.stringify(r).slice(0, 1000)}`).toBe(true);
    if (round === 0) continue;
    runs.push(r.check_ms as number);
    loads.push(ran.load);
    idle.push(ran.idle);
  }
  await judged(ctx, 'the pack check of 50 presets with 4 params each, its sweep included, in ms', 10_000, runs, loads, idle, 'each run is one fresh deep-show run installing the pack, so the check and its sweep run once in it');
}, 300_000); // deadline: six deep-show runs, each one pack check of 50 presets
