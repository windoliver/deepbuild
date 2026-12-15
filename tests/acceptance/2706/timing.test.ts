import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, BASE_SHA, CONTACT, EVIDENCE, GPU_LEASE, REPO, RUNS, TIMED_SETTINGS, drive, inconclusive, judgeLimit, median, p95, requireMetal, sha256,
  underTheLease, useDir, useGpu, withoutGitVars, writeJson, type JsonObject, type JsonValue, type Run,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const HD: [number, number] = [1920, 1080];
const FRAMES = 40;
const WARM_FRAMES = 10;

function castleWithContact(out: string): string {
  const castle = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.json'), 'utf8')) as JsonObject;
  return writeJson(out, 'castle-contact', { ...castle, light_policy: { contact: CONTACT } });
}

function castleRun(bin: string, out: string, k: number): Run {
  const doc = castleWithContact(out);
  const castleLook = JSON.parse(readFileSync(join(REPO, 'packs', 'examples', 'castle.look.json'), 'utf8')) as JsonObject;
  const order = TIMED_SETTINGS.map((_, i) => TIMED_SETTINGS[(i + k) % TIMED_SETTINGS.length]!);
  const replies = drive(bin, out, order.map((s): JsonObject => ({
    call: 'view3d', doc, look: { ...castleLook, ao: s.ao }, size: HD, packs: [join(REPO, 'packs', 'composites-1.0.0')],
    frames: FRAMES, fps: 30, timings: true, capture: [],
  })));
  const run: Run = new Map();
  order.forEach((s, i) => {
    const what = `run ${k}, ${s.name}`;
    const reply = replies[i]!;
    expect((reply['profiler'] as JsonObject | undefined)?.['name'], `${what}: the passes are timed by wgpu-profiler's GPU timestamps, read after the frame`).toBe('wgpu-profiler');
    const frames = reply['frames'] as JsonValue[];
    expect(Array.isArray(frames) && frames.length === FRAMES, `${what}: every frame is reported`).toBe(true);
    const byPass = new Map<string, number[]>(s.passes.map((p) => [p, []]));
    frames.slice(WARM_FRAMES).forEach((f, j) => {
      const ms = (f as JsonObject)['passes_ms'] as JsonObject | undefined;
      for (const p of s.passes) {
        const v = ms?.[p];
        expect(typeof v === 'number' && Number.isFinite(v) && v > 0, `${what}, frame ${j + WARM_FRAMES}: passes_ms times ${p} (got ${JSON.stringify(v)}; passes_ms ${JSON.stringify(ms)?.slice(0, 600)})`).toBe(true);
        byPass.get(p)!.push(v as number);
      }
    });
    run.set(s.name, byPass);
  });
  return run;
}

describe(`${AC[4]} the contact shadow's measured cost`, () => {
  it(`${AC[4]} the prepass and the march with ao off, and the three passes with ao on at 8 samples, are timed on the castle at 1080p with a contact shadow on the sun, as p50 and p95 over five runs after warm-up, under the GPU lease`, async () => {
    requireMetal();
    const zero = Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
    const here = await judgeLimit(1, [0, 0, 0, 0, 0], zero);
    if (here['status'] !== 'PASS') inconclusive(`this machine can't judge a timing: ${String(here['reason'])}`);
    const got = underTheLease(GPU_LEASE, (k) => castleRun(gpu(), dir(), k));
    if (got.status !== 'READ') inconclusive(got.reason);
    const machine = await judgeLimit(1, [0, 0, 0, 0, 0], got.loads);
    if (machine['status'] !== 'PASS') inconclusive(`the runs can't be judged: ${String(machine['reason'])}`);
    const settings = TIMED_SETTINGS.map((s) => ({
      name: s.name, ao: s.ao,
      passes: Object.fromEntries(s.passes.map((p) => {
        const all = got.runs.flatMap((r) => r.get(s.name)!.get(p)!);
        return [p, { p50: median(all), p95: p95(all), frames: all.length, run_medians: got.runs.map((r) => median(r.get(s.name)!.get(p)!)) }];
      })),
    }));
    for (const s of settings) for (const [p, v] of Object.entries(s.passes)) console.log(`#2706 castle 1920 × 1080, contact shadow, ${s.name}: ${p} p50 ${v.p50.toFixed(3)} ms, p95 ${v.p95.toFixed(3)} ms`);
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8', env: withoutGitVars() }).stdout.trim();
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { fingerprint: () => JsonObject };
    const body = JSON.stringify({ issue: 2706, base: BASE_SHA, head, fingerprint: bench.fingerprint(), loads: got.loads, size: HD, contact: CONTACT, frames_per_setting: FRAMES - WARM_FRAMES, runs: RUNS, settings }, null, 2);
    mkdirSync(EVIDENCE, { recursive: true });
    const file = join(EVIDENCE, `timings-${sha256(body).slice(0, 12)}.json`);
    writeFileSync(file, `${body}\n`);
    console.log(`#2706 timings written to ${file}`);
  }, 7_200_000);
});
