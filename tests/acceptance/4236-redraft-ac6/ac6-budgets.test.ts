import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, mergeBasePhysics, physicsBin, prebuild, show, type JsonObject } from '../191/helpers.ts';
import { DROP_WORLD, dropScene } from '../1921/helpers.ts';

prebuild(['release']);
const ID = '#4236.776c991d';
const STEP_ZERO_CALLS = 50;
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

const dir = mkdtempSync(join(tmpdir(), 'deep-4236-ac6-'));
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

const auditOfDrop = (steps: number): JsonObject => ({ call: 'audit', scene: dropScene(), world: DROP_WORLD, steps });

function wall(bin: string, calls: JsonObject[]): number {
  const input = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  const at = performance.now();
  const run = spawnSync(bin, [], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT / 4, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  const replies = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  const audited = replies.every((r) => r['ok'] === true && r['kind'] === 'physics.audit');
  expect([run.status, replies.length, audited], `${bin} audits the 800-body world ${calls.length} times: ${show(replies[0])} ${(run.stderr ?? '').slice(-500)}`).toEqual([0, calls.length, true]);
  return ms;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(name: string, limit: number, run: (k: number) => number): Promise<void> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  run(RUNS);
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  const runs = Array.from({ length: RUNS }, (_, k) => {
    const start = loadavg()[0]!;
    const mark = idleMark();
    const x = run(k);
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

function inTurn(k: number, mine: () => number, base: () => number): { mine: number; base: number } {
  if (k % 2 === 0) { const m = mine(); return { mine: m, base: base() }; }
  const b = base();
  return { mine: mine(), base: b };
}

describe(`${ID} the step-0 reading's time on the 800-body world and the 10 s lab's audit time against the merge base, judged on the reference Mac by scripts/benchmark.mjs judgeLimit`, () => {
  it(`${ID} the reading at step 0 of the 800-body world of the step budget (#2011) takes under 5 ms: an audit of 0 steps here over the merge base's, per call`, async () => {
    const calls = Array.from({ length: STEP_ZERO_CALLS }, () => auditOfDrop(0));
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged(`the step-0 reading of the 800-body world, ms a call over the merge base ${mergeBase().slice(0, 12)}`, 5, (k) => {
      const t = inTurn(k, () => wall(mine, calls), () => wall(base, calls));
      return Math.max(0, (t.mine - t.base) / STEP_ZERO_CALLS);
    });
  }, 4 * TIMEOUT);

  it(`${ID} the audit's time for a 10 s lab, the 800-body world audited over 1,200 steps at 120 Hz, is within 2% of the merge base's`, async () => {
    const calls = [auditOfDrop(LAB_STEPS)];
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged(`the 10 s lab's audit, this build over the merge base ${mergeBase().slice(0, 12)}`, 1.02, (k) => {
      const t = inTurn(k, () => wall(mine, calls), () => wall(base, calls));
      return t.mine / t.base;
    });
  }, 4 * TIMEOUT);
});
