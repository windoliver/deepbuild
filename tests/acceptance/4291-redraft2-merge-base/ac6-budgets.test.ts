import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, mergeBasePhysics, physicsBin, prebuild } from '../191/helpers.ts';
import { AC, audit, show, world, type JsonObject } from '../4291/helpers.ts';

prebuild(['release']);
const ID = AC[6];
const PAIRS = 400;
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

const dir = mkdtempSync(join(tmpdir(), 'deep-4291-redraft2-'));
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

function pairsWorld(gravity: boolean): JsonObject {
  const bodies: JsonObject = {};
  const joints: JsonObject = {};
  for (let i = 0; i < PAIRS; i++) {
    const [x, z] = [3 * (i % 20), 3 * Math.floor(i / 20)];
    bodies[`a${i}`] = { kind: 'dynamic', shapes: [{ shape: 'bar', contact_material: 'm' }], mass: 1, pose: { pos: [x, 0, z] } };
    bodies[`b${i}`] = { kind: 'dynamic', shapes: [{ shape: 'bar', contact_material: 'm' }], mass: 1, pose: { pos: [x + 1, 0, z] } };
    const hinge = i % 2 === 0;
    joints[`j${i}`] = {
      kind: hinge ? 'hinge' : 'slider', a: `a${i}`, b: `b${i}`, frame_a: { anchor: [0.5, 0, 0], axis: hinge ? [0, 0, 1] : [1, 0, 0] },
      frame_b: { anchor: [-0.5, 0, 0], axis: hinge ? [0, 0, 1] : [1, 0, 0] }, limits: hinge ? { min: -30, max: 30 } : { min: -0.1, max: 0.1 },
    };
  }
  bodies['floor'] = { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'm' }], pose: { pos: [30, -1.1, 30] } };
  return world({
    gravity: gravity ? [0, -9.81, 0] : [0, 0, 0],
    capacity: { bodies: 2 * PAIRS + 1, shapes: 2 * PAIRS + 1, joints: PAIRS, contacts: 16 * PAIRS, particles: 0 },
    shapes: { bar: { kind: 'box', half: [0.4, 0.05, 0.05] }, floor: { kind: 'box', half: [40, 0.1, 40] } },
    bodies,
    joints,
  });
}

function wall(bin: string, calls: JsonObject[]): number {
  const at = performance.now();
  const run = spawnSync(bin, [], { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT / 4, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  const replies = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  expect([run.status, replies.length, replies.every((r) => r['kind'] === 'physics.audit')], `${bin} audits the world ${calls.length} times: ${show(replies[0])} ${(run.stderr ?? '').slice(-500)}`).toEqual([0, calls.length, true]);
  return ms;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

async function judged(name: string, limit: number, run: () => number): Promise<string> {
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
  return told;
}

describe(`${ID} the step-0 reading's time and the audit's time against the merge base of HEAD and origin/main, one reading each, judged on each run's idle cores`, () => {
  it(`${ID} the reading at step 0 of a world of 800 bodies and 400 joints takes under 1 ms: this build's audit at step 0 over the merge base's, per call`, async () => {
    const w = pairsWorld(false);
    const calls = Array.from({ length: CALLS }, () => audit(w, 0));
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged(`the step-0 reading, ms a call over the merge base ${mergeBase().slice(0, 12)}`, 1, () => Math.max(0, (wall(mine, calls) - wall(base, calls)) / CALLS));
  }, 4 * TIMEOUT);

  it(`${ID} the audit of a 10 s lab takes within 2% of the merge base's`, async () => {
    const calls = [audit(pairsWorld(true), LAB_STEPS)];
    const [mine, base] = [physicsBin('release'), baseBin()];
    await judged(`the 10 s lab's audit, this build over the merge base ${mergeBase().slice(0, 12)}`, 1.02, () => { const then = wall(base, calls); return wall(mine, calls) / then; });
  }, 4 * TIMEOUT);
});
