import { describe, expect, it } from 'vitest';
import { SEC, installCall, installed, judged, mediaDoc, reply, runShow, useShow, writePack, type Json, type Load } from './helpers.ts';

const show = useShow();
const RUNS = 5;
const SECONDS = 10;

const pad: Json = {
  nodes: {
    a: { kind: 'osc', wave: 'saw', hz: 'hz' },
    b: { kind: 'osc', wave: 'saw', hz: 'hz2' },
    n: { kind: 'noise', color: 'pink' },
    sum: { kind: 'mix' },
    lp: { kind: 'biquad', type: 'lowpass', freq: 1200, q: 0.9 },
    env: { kind: 'env', attack: 0.01, decay: 0.2, sustain: 0.6, release: 0.3 },
    amp: { kind: 'gain', gain: 0 },
    echo: { kind: 'delay', time: 0.12, feedback: 0.3, mix: 0.3 },
  },
  edges: [['a', 'sum', 'a'], ['b', 'sum', 'b'], ['n', 'sum', 'n'], ['sum', 'lp', 'in'], ['lp', 'amp', 'in'], ['env', 'amp', 'gain'], ['amp', 'echo', 'in']],
  out: 'echo',
  params: { hz: { unit: 'Hz', range: [20, 2000], default: 110 }, hz2: { unit: 'Hz', range: [20, 2000], default: 110.5 } },
  cost: 40,
};

const engine: Json = {
  nodes: {
    osc: { kind: 'osc', wave: 'sine', hz: 'hz' },
    env: { kind: 'env', attack: 0.005, decay: 0.1, sustain: 0.5, release: 0.2 },
    amp: { kind: 'gain', gain: 0 },
  },
  edges: [['osc', 'amp', 'in'], ['env', 'amp', 'gain']],
  out: 'amp',
  params: { hz: { unit: 'Hz', range: [20, 2000], default: 60 } },
  cost: 8,
};

const SEEKS = Array.from({ length: SECONDS - 1 }, (_, k) => SECONDS - k);
const BEFORE = SEC / 20;

describe('#204.0458a4e3 budgets: 32 voices of an 8-node preset under 10% of one core at 48 kHz, a restore and render forward under 50 ms', () => {
  it('#204.0458a4e3 32 voices of an 8-node preset render 10 s at 48 kHz in under 10% of one core on the reference Mac (five runs after a warm-up)', async (ctx) => {
    const binary = show();
    const dir = writePack('pad', { 'pad@1': pad });
    const strips = { pad: { src: { synth: { preset: 'pad.pad@1', params: { hz: '80 + 20 * t', hz2: '80.5 + 20 * t' }, voices: 32, seed: 7 } }, start: 0, span: SECONDS * SEC } };
    const calls = [installCall('pad', dir), { call: 'media_mix', doc: mediaDoc('pad', strips, SECONDS), segments: [{ from: 0, to: SECONDS * SEC }] }];
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let round = 0; round <= RUNS; round++) {
      const ran = await runShow(binary, calls);
      installed(ran, 0, 'pad');
      const mix = reply(ran, 1).mix as Json | undefined;
      const synth = mix?.synths?.pad as Json | undefined;
      expect(mix?.segments?.[0]?.sha256, `the 10 s mix plays:\n${ran.output}`).toMatch(/^[0-9a-f]{64}$/);
      expect(synth?.voices, `the strip plays 32 voices of pad.pad@1: ${JSON.stringify(synth)}`).toBe(32);
      expect(synth?.preset, `the strip plays pad.pad@1: ${JSON.stringify(synth)}`).toBe('pad.pad@1');
      const renderMs = synth?.render_ms;
      expect(typeof renderMs === 'number' && Number.isFinite(renderMs) && renderMs > 0, `the synth reports its voices' render time over the 10 s: ${JSON.stringify(synth)}`).toBe(true);
      if (round === 0) continue;
      runs.push((100 * (renderMs as number)) / (SECONDS * 1000));
      loads.push(ran.load);
      idle.push(ran.idle);
    }
    await judged(ctx, 'the share of one core 32 voices of the 8-node preset take to render 10 s at 48 kHz, in percent', 10, runs, loads, idle, 'each run is one deep-show run: the pack installed, then 10 s mixed in one segment');
  }, 300_000); // deadline: six deep-show runs, each a pack check and 10 s of 32 voices

  it('#204.0458a4e3 a seek restores its checkpoint and renders forward to the seek\'s time in under 50 ms on the reference Mac (five runs of nine seeks after a warm-up)', async (ctx) => {
    const binary = show();
    const dir = writePack('seek', { 'engine@1': engine });
    const strips = { engine: { src: { synth: { preset: 'seek.engine@1', params: { hz: '60 + 30 * t' }, voices: 1, seed: 3 } }, start: 0, span: SECONDS * SEC } };
    const segments = [{ from: 0, to: SECONDS * SEC }, ...SEEKS.map((s) => ({ from: s * SEC - BEFORE, to: s * SEC }))];
    const calls = [installCall('seek', dir), { call: 'media_mix', doc: mediaDoc('seek', strips, SECONDS), segments }];
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    for (let round = 0; round <= RUNS; round++) {
      const ran = await runShow(binary, calls);
      installed(ran, 0, 'seek');
      const mix = reply(ran, 1).mix as Json | undefined;
      const played = (mix?.segments ?? []) as Json[];
      expect(played.length, `every segment plays:\n${ran.output}`).toBe(segments.length);
      const seekMs: number[] = [];
      for (const [k, segment] of played.slice(1).entries()) {
        const from = segments[k + 1]!.from;
        const sought = segment.seek?.engine as Json | undefined;
        expect(typeof sought?.restored === 'number' && Math.abs(from - sought.restored) <= 2 * SEC, `the seek to ${from / SEC} s restores a checkpoint of the synth strip within the last seconds, not a render from the start: ${JSON.stringify(segment.seek)}`).toBe(true);
        expect(typeof segment.seek_ms === 'number' && Number.isFinite(segment.seek_ms), `the seek to ${from / SEC} s reports seek_ms: ${JSON.stringify(segment).slice(0, 1000)}`).toBe(true);
        seekMs.push(segment.seek_ms as number);
      }
      if (round === 0) continue;
      runs.push(Math.max(...seekMs));
      loads.push(ran.load);
      idle.push(ran.idle);
    }
    await judged(ctx, 'the slowest of nine seeks, each 50 ms before a whole second, restoring and rendering forward, in ms', 50, runs, loads, idle, 'each run is one deep-show run: 10 s played, then nine seeks from 9.95 s down to 1.95 s, each played to the next whole second');
  }, 300_000); // deadline: six deep-show runs, each 10 s of one voice and nine seeks
});
