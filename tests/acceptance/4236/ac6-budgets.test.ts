import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { oneByOneTwin } from '../1921/helpers.ts';
import {
  AC, CUBE, DEPTH, FLOOR, REPO, TIMEOUT, audit, cubeInFloor, isObject, mergeBasePhysics, overlapFailures, physics, physicsBin, prebuild, show,
  type JsonObject,
} from './helpers.ts';

prebuild(['release']);
const ID = AC[6];
const BASE = '9e044608854e2199d9cc8b63655f411e19b06459';
const CALLS = 50;
const LAB_STEPS = 1200;
const RUNS = 5;
const BODIES = 800;

const dir = mkdtempSync(join(tmpdir(), 'deep-4236-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let baseBuilt = '';
function baseBin(): string {
  if (baseBuilt) return baseBuilt;
  const bin = join(dir, 'deep-physics-base');
  const error = mergeBasePhysics(BASE, bin);
  if (error !== '') throw Error(`BLOCKED: the merge base's release deep-physics doesn't build: ${error}`);
  baseBuilt = bin;
  return bin;
}

function wall(bin: string, calls: JsonObject[]): number {
  const at = performance.now();
  const run = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT / 4, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  const replies = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  expect([run.status, replies.length, replies.every((r) => r['kind'] === 'physics.audit')], `${bin} audits the world ${calls.length} times: ${show(replies[0])} ${(run.stderr ?? '').slice(-500)}`).toEqual([0, calls.length, true]);
  return ms;
}

async function judged(name: string, limit: number, run: () => number): Promise<string> {
  run();
  const loads: { start: number; end: number }[] = [];
  const runs = Array.from({ length: RUNS }, () => { const start = loadavg()[0]!; const x = run(); loads.push({ start, end: loadavg()[0]! }); return x; });
  const { judgeLimit, fingerprint } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { judgeLimit: (o: unknown) => { status: string; reason?: string }; fingerprint: () => unknown };
  const v = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads });
  const told = `${name}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(told);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
  return told;
}

function readsAtStepZero(): string[] {
  const [reply] = physics([audit(cubeInFloor(), 0)], { build: 'release' });
  const failures = Array.isArray(reply?.['failures']) ? reply['failures'].filter(isObject) : [];
  const f = failures.find((x) => x['rule'] === 'penetration');
  return overlapFailures(f, [CUBE, FLOOR], DEPTH, 0, 'what is timed: the release build\'s audit of the cube written 0.2 m into the floor, 0 steps');
}

describe(`${ID} the step-0 reading's time and the audit's time against the merge base, one reading each`, () => {
  it(`${ID} the reading at step 0 of the 800-body world of the step budget takes under 5 ms: this build's audit at step 0 over the merge base's, per call`, async () => {
    const pre = readsAtStepZero();
    expect(pre, pre.join('\n')).toEqual([]);
    const w = oneByOneTwin();
    const dynamic = Object.values(isObject(w['bodies']) ? w['bodies'] : {}).filter((b) => isObject(b) && b['kind'] === 'dynamic').length;
    expect(dynamic, 'the fixture: the step budget\'s world holds 800 dynamic bodies').toBe(BODIES);
    const calls = Array.from({ length: CALLS }, () => audit(w, 0));
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged('the step-0 reading, ms a call', 5, () => Math.max(0, (wall(mine, calls) - wall(base, calls)) / CALLS));
  }, 4 * TIMEOUT);

  it(`${ID} the audit of a 10 s lab takes within 2% of the merge base's`, async () => {
    const pre = readsAtStepZero();
    expect(pre, pre.join('\n')).toEqual([]);
    const calls = [audit(oneByOneTwin(), LAB_STEPS)];
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged('the 10 s lab\'s audit, this build over the merge base', 1.02, () => { const then = wall(base, calls); return wall(mine, calls) / then; });
  }, 4 * TIMEOUT);
});
