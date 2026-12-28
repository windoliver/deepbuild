import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPO, inconclusive, requireMetal, shown, timedFiles, useDir, writeJson, type JsonObject, type JsonValue } from '../1634/helpers.ts';
import { fence } from '../3257/chains.ts';
import { writeMap } from '../3257/helpers.ts';
import { AC7, FRAMES, HERE, TIMEOUT, buildBase, buildThis, idsAtFrameZero, quietEnv, timedCall, useBuilds } from './helpers.ts';

const builds = useBuilds();
const dir = useDir();
const FILE = 'tests/acceptance/3395-redraft-a/ac7-budget.test.ts';
const SCENES = ['mask', 'plain'] as const;
const LIMITS = { mask: 1.1, plain: 1.05 } as const;

interface Bench {
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
  fingerprint: () => JsonObject;
  judgeLimit: (o: unknown) => JsonObject;
}
interface Readings { ratios: number[][]; sides: JsonValue; idle: (number | null)[]; loads: { start: number; end: number }[]; fingerprint: JsonValue; bad: string | null }

const bench = async (): Promise<Bench> => (await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href)) as Bench;

function timedRuns(plan: string): Readings {
  const argv = [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', '60', '--', process.execPath, join(HERE, 'measure.ts'), plan];
  const r = spawnSync(process.execPath, argv, { cwd: REPO, env: quietEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 2 * TIMEOUT, killSignal: 'SIGKILL' });
  const stdout = r.stdout ?? '';
  if (/^INCONCLUSIVE no grant/m.test(stdout)) inconclusive(`no timed grant within 60 minutes, so nothing was timed: ${stdout.slice(0, 600)}`);
  const last = stdout.trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `measure.ts ran under a timed grant (exit ${String(r.status)}): ${stdout.slice(-1500)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  const readings = JSON.parse(last!) as Readings;
  expect(readings.bad, `every timed run drew ${FRAMES} frames of each scene, each frame with its GPU time`).toBeNull();
  return readings;
}

describe(`${AC7} what the spread costs`, () => {
  it(`${AC7} 1,000 mask cards at 1080p take under 1.1 times the merge base's GPU time at p95, and the cards with no mask map no longer, on the reference Mac`, async () => {
    expect(timedFiles(), `scripts/lanes.mjs lists ${FILE} in timed, the local preflight's perf step`).toContain(FILE);
    requireMetal();
    const out = dir();
    const map = writeMap(out, 'fence', fence());
    expect(idsAtFrameZero(builds.now(), out, map), 'what is timed holds the spread: the 1,000 mask cards\' IDs at frame 0 are not the merge base\'s')
      .not.toBe(idsAtFrameZero(builds.base(), out, map));

    const b = await bench();
    const machine = b.fingerprint();
    if (!b.references.some((m) => m.model === machine['model'] && m.chip === machine['chip'] && m.memoryBytes === machine['memoryBytes'])) {
      inconclusive(`the budget is judged on ${b.references.map((m) => m.name).join(' or ')}, and this is ${shown(machine)}; nothing was timed`);
    }
    const now = buildThis('release');
    expect(now.error, 'this checkout\'s release deep-gpu builds').toBe('');
    const base = buildBase('release');
    expect(base.error, 'the merge base\'s release deep-gpu builds').toBe('');
    const plan = writeJson(out, 'plan', { now: now.bin, base: base.bin, out, frames: FRAMES, calls: SCENES.map((s) => timedCall(out, `cards-${s}`, map, s)) });
    const readings = timedRuns(plan);
    const verdicts = SCENES.map((s, i) => [s, b.judgeLimit({ limit: LIMITS[s], runs: readings.ratios[i], fingerprint: readings.fingerprint, loads: readings.loads, idle: readings.idle })] as const);
    console.log(`${AC7}: p95 GPU ms per run, this checkout against the merge base, mask then plain: ${shown(readings.sides)}; idle cores ${shown(readings.idle)}`);
    for (const [s, v] of verdicts) console.log(`${AC7}: the ${s} cards, times the merge base's p95 (limit ${LIMITS[s]}): ${shown(v['runs'] ?? null)} ${String(v['status'])}${v['reason'] ? `: ${String(v['reason'])}` : ''}`);
    expect(verdicts.filter(([, v]) => v['status'] === 'FAIL').map(([s, v]) => `the ${s} cards: ${shown(v)}`), 'no budget fails').toEqual([]);
    const open = verdicts.filter(([, v]) => v['status'] !== 'PASS');
    if (open.length) inconclusive(open.map(([s, v]) => `the ${s} cards: ${String(v['status'])} ${String(v['reason'] ?? '')}`).join('; '));
  }, 6 * TIMEOUT);
});
