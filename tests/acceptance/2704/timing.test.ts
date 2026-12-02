import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, AO_DEFAULTS, GPU_LEASE, KEPT_FRAMES, REPO, ROUNDS, SETTINGS, SIDES, TIMEOUT, bench, compare, drawn, git, inconclusive, judgeLimit, load, mainBin, median, none, requireReferenceGpu, roundProblems,
  settingName, sha256, slowerProblems, takeGpuLease, tilde, useGpuBin, useOut,
  type JsonObject, type JsonValue, type Side, type Timed,
} from './helpers.ts';

const gpu = useGpuBin();
const out = useOut();
const OCCLUSION = 'scene3d.ao';
const HD: [number, number] = [1920, 1080];
const FRAMES = 40;
const WARM_FRAMES = FRAMES - KEPT_FRAMES;
const NAMES = SETTINGS.map(settingName);
const EVIDENCE = join(REPO, 'docs', 'evidence', '2704');
const LEASE_AS_WRITTEN = '~/.cache/deepbuild-gpu/lease';

type Reading = Omit<Timed, 'round' | 'side' | 'order'>;
type Collected = { status: 'INCONCLUSIVE'; reason: string } | { status: 'READ'; runs: Timed[]; loads: { start: number; end: number }[] };

function collect(leaseFile: string, time: (side: Side, round: number) => Reading): Collected {
  const lease = takeGpuLease(leaseFile);
  if (!lease.ok) return { status: 'INCONCLUSIVE', reason: tilde(lease.reason) };
  try {
    for (const side of SIDES) time(side, 0);
    const runs: Timed[] = []; const loads: { start: number; end: number }[] = [];
    for (let round = 1; round <= ROUNDS; round++) {
      const start = load();
      for (const side of round % 2 === 1 ? SIDES : [...SIDES].reverse()) runs.push({ round, side, order: runs.length + 1, ...time(side, round) });
      loads.push({ start, end: load() });
      if (!lease.ours()) return { status: 'INCONCLUSIVE', reason: `the machine's GPU lease (${tilde(leaseFile)}) was taken by another job during round ${round}` };
    }
    return { status: 'READ', runs, loads };
  } finally { lease.release(); }
}

function castle(bin: string, dir: string, round: number): Reading {
  const doc = join(REPO, 'packs', 'examples', 'castle.json');
  const look = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
  const order = SETTINGS.map((_, i) => SETTINGS[(i + round) % SETTINGS.length]!);
  const calls = order.map((s): JsonObject => ({
    call: 'view3d', doc, look: { ...look, ao: { ...AO_DEFAULTS, samples: s.samples, resolution: s.resolution } }, size: HD,
    packs: [join(REPO, 'packs', 'composites-1.0.0')], frames: FRAMES, fps: 30, timings: true, capture: [],
  }));
  const replies = drawn(bin, dir, calls);
  const p50: Record<string, number> = {}; const frames: Record<string, number> = {};
  order.forEach((s, i) => {
    const what = `round ${round}, ${settingName(s)}`;
    const reply = replies[i]!;
    expect((reply['profiler'] as JsonObject | undefined)?.['name'], `${what}: the pass is timed by wgpu-profiler's GPU timestamps, read after the frame`).toBe('wgpu-profiler');
    const all = reply['frames'] as JsonValue[];
    expect(Array.isArray(all) && all.length === FRAMES, `${what}: every frame is reported`).toBe(true);
    const kept = all.slice(WARM_FRAMES).map((f, j) => {
      const ms = ((f as JsonObject)['passes_ms'] as JsonObject | undefined)?.[OCCLUSION];
      expect(typeof ms === 'number' && Number.isFinite(ms) && ms > 0, `${what}, frame ${j + WARM_FRAMES}: passes_ms times ${OCCLUSION} (got ${JSON.stringify(ms)})`).toBe(true);
      return ms as number;
    });
    p50[settingName(s)] = median(kept);
    frames[settingName(s)] = kept.length;
  });
  return { calls: sha256(JSON.stringify(calls)), p50, frames };
}

describe(`${AC[5]} the occlusion pass costs no more than on the merge base`, () => {
  it(`${AC[5]} on #2516's timing lane, in rounds that alternate with the merge base within one run, the occlusion pass's median p50 on the castle at 1080p is no higher than the highest of the merge base's five rounds, at each of the four settings`, async () => {
    await requireReferenceGpu();
    const idle = Array.from({ length: ROUNDS }, () => ({ start: 0, end: 0 }));
    const here = await judgeLimit(1, [0, 0, 0, 0, 0], idle);
    if (here['status'] !== 'PASS') inconclusive(`this machine can't judge a timing: ${String(here['reason'])}`);
    const main = await mainBin();
    const bins: Record<Side, string> = { 'merge base': main.bin, change: gpu.bin() };
    const got = collect(GPU_LEASE, (side, round) => castle(bins[side], out(), round));
    if (got.status !== 'READ') inconclusive(got.reason);
    none(roundProblems(got.runs, NAMES), 'the merge base and the change drew and timed the same calls in five rounds that alternate');
    const compared = compare(got.runs, NAMES);
    for (const c of compared) console.log(`#2704 castle 1920 × 1080, ${c.setting}: ${OCCLUSION} p50 by round, the change ${c.change.map((v) => v.toFixed(3)).join(', ')} ms (median ${c.median.toFixed(3)}); the merge base ${c.base.map((v) => v.toFixed(3)).join(', ')} ms (highest ${c.highest.toFixed(3)})`);
    const body = JSON.stringify({
      issue: 2704, merge_base: main.commit, head: git(['rev-parse', 'HEAD']).stdout.trim(), fingerprint: (await bench()).fingerprint(), loads: got.loads, size: HD, pass: OCCLUSION,
      frames_per_setting: KEPT_FRAMES, rounds: ROUNDS, lease: LEASE_AS_WRITTEN, runs: got.runs, settings: compared,
    }, null, 2);
    mkdirSync(EVIDENCE, { recursive: true });
    const file = `timings-${sha256(body).slice(0, 12)}.json`;
    writeFileSync(join(EVIDENCE, file), `${body}\n`);
    console.log(`#2704 the rounds are written to docs/evidence/2704/${file}, loads ${got.loads.map((l) => `${l.start.toFixed(1)}→${l.end.toFixed(1)}`).join(', ')}`);
    const machine = await judgeLimit(1, [0, 0, 0, 0, 0], got.loads);
    if (machine['status'] !== 'PASS') inconclusive(`the rounds were read and written to docs/evidence/2704/${file} with their loads, and can't be judged: ${String(machine['reason'])}`);
    none(slowerProblems(compared), 'at each of the four settings the occlusion pass\'s median p50 is no higher than the highest of the merge base\'s five rounds');
  }, 2 * TIMEOUT);

  it(`${AC[5]} the lane times the merge base and the change in five rounds that alternate, after one round it throws away`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-2704-rounds-'));
    try {
      const asked: string[] = [];
      const got = collect(join(dir, 'lease'), (side, round) => {
        asked.push(`${round} ${side}`);
        return { calls: `round ${round}`, p50: Object.fromEntries(NAMES.map((s) => [s, 1 + asked.length / 100])), frames: Object.fromEntries(NAMES.map((s) => [s, KEPT_FRAMES])) };
      });
      expect(asked, 'one round thrown away, then five, the side that goes first swapping each round').toEqual(['0 merge base', '0 change', '1 merge base', '1 change', '2 change', '2 merge base', '3 merge base', '3 change', '4 change', '4 merge base', '5 merge base', '5 change']);
      expect(got.status, 'with the lease free the rounds are read').toBe('READ');
      const runs = (got as { runs: Timed[] }).runs;
      expect(runs.length, 'ten timed runs are kept').toBe(2 * ROUNDS);
      expect(roundProblems(runs, NAMES), 'the round judge passes them').toEqual([]);
      expect(roundProblems([...runs].sort((a, b) => SIDES.indexOf(b.side) - SIDES.indexOf(a.side)).map((r, i) => ({ ...r, order: i + 1 })), NAMES).length, 'and fails the same runs timed with every merge-base round after the change\'s').toBeGreaterThan(0);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it(`${AC[5]} a run timed while another GPU job holds a lease reads INCONCLUSIVE, never a number`, () => {
    const dir = mkdtempSync(join(tmpdir(), 'deep-2704-lease-'));
    const holder = spawn(process.execPath, ['-e', 'setInterval(() => {}, 600000)'], { stdio: 'ignore' });
    try {
      expect(holder.pid, 'the holder started').toBeDefined();
      const file = join(dir, 'lease');
      writeFileSync(file, String(holder.pid));
      let timed = 0;
      const got = collect(file, () => { timed++; return { calls: 'none', p50: { [NAMES[0]!]: 1.5 }, frames: { [NAMES[0]!]: KEPT_FRAMES } }; });
      expect(got.status, 'the run reads INCONCLUSIVE').toBe('INCONCLUSIVE');
      expect(timed, 'nothing is drawn or timed while the lease is held').toBe(0);
      expect(JSON.stringify(got), 'it reports no reading').not.toMatch(/runs|p50|\d+\.\d+/);
      expect((got as { reason: string }).reason, 'it names the holder').toContain(String(holder.pid));
      expect(readFileSync(file, 'utf8'), 'the holder\'s lease is left as it was').toBe(String(holder.pid));
    } finally {
      holder.kill('SIGTERM');
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
