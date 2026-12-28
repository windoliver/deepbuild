import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { REPO, TIMEOUT, audit, mergeBasePhysics, show, world, type JsonObject } from '../4291/helpers.ts';

export { REPO, TIMEOUT, physicsBin, prebuild } from '../4291/helpers.ts';

export const AC = { 1: '#4777.3b79559d', 2: '#4777.235d5f09' } as const;
export const FAST = '64dbbd524';
export const SLOW = '4746e2084';
export const LIMIT = 1.02;
const PAIRS = 400;
const LAB_STEPS = 1200;
const RUNS = 5;

interface IdleMark { at: number; ticks: unknown }
export interface Judged { status: string; reason?: string; told: string; runs: number[] }
interface Benchmark {
  fingerprint(): unknown;
  idleMark(): IdleMark;
  idleSince(mark: IdleMark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: { start: number; end: number }[]; idle: (number | null)[] }): { status: string; reason?: string };
}

function git(...args: string[]): string {
  const run = spawnSync('git', args, { cwd: REPO, encoding: 'utf8' });
  if (run.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} fails: ${(run.stderr ?? '').trim()}`);
  return (run.stdout ?? '').trim();
}

export const commitOf = (rev: string): string => git('rev-parse', '--verify', `${rev}^{commit}`);
export const firstParentOf = (sha: string): string => commitOf(`${sha}^1`);
export const subjectOf = (sha: string): string => git('log', '-1', '--format=%h %s', sha);
export const mainBetween = (from: string, to: string): string[] => git('rev-list', '--first-parent', '--reverse', `${commitOf(from)}..${commitOf(to)}`).split('\n').filter((l) => l !== '');

const binDir = mkdtempSync(join(tmpdir(), 'deep-4777-'));
afterAll(() => rmSync(binDir, { recursive: true, force: true }));
const builtAt = new Map<string, string>();

export function physicsAt(rev: string): string {
  const sha = commitOf(rev);
  const known = builtAt.get(sha);
  if (known) return known;
  const bin = join(binDir, `deep-physics-${sha.slice(0, 12)}`);
  const error = mergeBasePhysics(sha, bin);
  if (error !== '') throw Error(`BLOCKED: the release deep-physics at ${sha.slice(0, 12)} doesn't build: ${error}`);
  builtAt.set(sha, bin);
  return bin;
}

export function labWorld(): JsonObject {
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
    gravity: [0, -9.81, 0],
    capacity: { bodies: 2 * PAIRS + 1, shapes: 2 * PAIRS + 1, joints: PAIRS, contacts: 16 * PAIRS, particles: 0 },
    shapes: { bar: { kind: 'box', half: [0.4, 0.05, 0.05] }, floor: { kind: 'box', half: [40, 0.1, 40] } },
    bodies,
    joints,
  });
}

const labLine = `${JSON.stringify(audit(labWorld(), LAB_STEPS))}\n`;

function labAuditMs(bin: string): number {
  const at = performance.now();
  const run = spawnSync(bin, [], { cwd: REPO, input: labLine, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT / 4, killSignal: 'SIGKILL' });
  const ms = performance.now() - at;
  const replies = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as JsonObject);
  expect([run.status, replies.length, replies[0]?.['kind']], `${bin} audits the 10 s lab: ${show(replies[0])} ${(run.stderr ?? '').slice(-500)}`).toEqual([0, 1, 'physics.audit']);
  return ms;
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');

export async function labRatio(name: string, numerator: string, denominator: string): Promise<Judged> {
  const { judgeLimit, fingerprint, idleMark, idleSince } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Benchmark;
  const once = (): number => { const then = labAuditMs(denominator); return labAuditMs(numerator) / then; };
  once();
  const loads: { start: number; end: number }[] = [];
  const idle: (number | null)[] = [];
  const runs = Array.from({ length: RUNS }, () => {
    const start = loadavg()[0]!;
    const mark = idleMark();
    const x = once();
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0]! });
    return x;
  });
  const v = judgeLimit({ limit: LIMIT, runs, fingerprint: fingerprint(), loads, idle });
  const told = `${name}: five runs ${runs.map((x) => x.toFixed(4)).join(', ')} against ${LIMIT}, cores idle over each ${coresShown(idle)}, 1-minute loads ${loads.map((l) => `${l.start.toFixed(1)}–${l.end.toFixed(1)}`).join(', ')}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
  console.log(told);
  return { ...v, told, runs };
}

export const medianOf = (runs: number[]): number => [...runs].sort((x, y) => x - y)[Math.floor(runs.length / 2)]!;

export function decided(r: Judged): 'PASS' | 'FAIL' {
  if (r.status === 'PASS' || r.status === 'FAIL') return r.status;
  throw Error(`${r.status}: ${r.told}; this is not a pass`);
}
