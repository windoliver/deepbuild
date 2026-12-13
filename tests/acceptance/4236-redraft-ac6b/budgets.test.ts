import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, mergeBasePhysics, physicsBin, prebuild, show, type JsonObject } from '../191/helpers.ts';
import { oneByOneTwin } from '../1921/helpers.ts';

prebuild(['release']);
const ID = '#4236.776c991d';
const STEP0_LIMIT_MS = 5;
const LAB_LIMIT_RATIO = 1.02;
const CALLS = 50;
const LAB_STEPS = 1200;
const RUNS = 5;

interface IdleMark { at: number; ticks: unknown }
interface Judged { status: string; reason?: string }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): Judged;
}

const dir = mkdtempSync(join(tmpdir(), 'deep-4236-ac6b-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let mergeBaseRead = '';
function mergeBase(): string {
  if (mergeBaseRead) return mergeBaseRead;
  const run = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  const sha = (run.stdout ?? '').trim();
  if (run.status !== 0 || !/^[0-9a-f]{40}$/.test(sha)) throw Error(`BLOCKED: no merge base to compare with (git merge-base HEAD origin/main): ${(run.stderr ?? '').trim()}`);
  console.log(`the merge base: ${sha} (git merge-base HEAD origin/main)`);
  mergeBaseRead = sha;
  return sha;
}

let baseBuilt = '';
function baseBin(): string {
  if (baseBuilt) return baseBuilt;
  const bin = join(dir, 'deep-physics-base');
  const error = mergeBasePhysics(mergeBase(), bin);
  if (error !== '') throw Error(`BLOCKED: the merge base's release deep-physics doesn't build: ${error}`);
  baseBuilt = bin;
  return bin;
}

const auditCall = (steps: number): JsonObject => ({ call: 'audit', world: oneByOneTwin(), steps });

function wall(bin: string, calls: JsonObject[]): number {
  const input = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  const at = performance.now();
  const run = spawnSync(bin, [], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT / 4, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  const replies = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  expect([run.status, replies.length, replies.every((r) => r['kind'] === 'physics.audit')], `${bin} audits the 800-body world ${calls.length} times: ${show(replies[0])} ${(run.stderr ?? '').slice(-500)}`).toEqual([0, calls.length, true]);
  return ms;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(name: string, limit: number, run: () => number): Promise<void> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  run();
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  const runs = Array.from({ length: RUNS }, () => {
    const start = loadavg()[0]!;
    const mark = idleMark();
    const x = run();
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
    return x;
  });
  const v = judgeLimit({ limit, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${name}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${limit}, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(told);
  expect(v.status, told).not.toBe('FAIL');
  if (v.status !== 'PASS') throw Error(`INCONCLUSIVE: ${told}; this is not a pass`);
}

describe(`${ID} the step-0 reading of the step budget's 800-body world and the 10 s lab's audit, against the merge base of HEAD and origin/main, judged on each run's idle cores`, () => {
  it(`${ID} the reading at step 0 of the 800-body world takes under 5 ms: this build's audit at step 0 over the merge base's, per call`, async () => {
    const calls = Array.from({ length: CALLS }, () => auditCall(0));
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged(`the step-0 reading of the 800-body world, ms a call over the merge base ${mergeBase().slice(0, 12)}`, STEP0_LIMIT_MS, () => {
      const then = wall(base, calls);
      return Math.max(0, (wall(mine, calls) - then) / CALLS);
    });
  }, 4 * TIMEOUT);

  it(`${ID} the audit of a 10 s lab, the 800-body world over 1,200 steps at 120 Hz, takes within 2% of the merge base's`, async () => {
    const calls = [auditCall(LAB_STEPS)];
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged(`the 10 s lab's audit, this build over the merge base ${mergeBase().slice(0, 12)}`, LAB_LIMIT_RATIO, () => {
      const then = wall(base, calls);
      return wall(mine, calls) / then;
    });
  }, 4 * TIMEOUT);
});
