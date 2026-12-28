import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { REPO, blocked } from '../191/helpers.ts';
import { run } from '../5985/engine/helpers.ts';
import { HASHED, STEPS, type Obj } from './cars.ts';

export { REPO, TIMEOUT, blocked, caught, none, prebuild } from '../191/helpers.ts';
export * from './cars.ts';

export const AC = { 1: 'AC1 #6269.a9975739', 2: 'AC2 #6269.7e307fa8', 3: 'AC3 #6269.3ccdcce5', 4: 'AC4 #6269.3d25c24d' } as const;
export const BASE = 'be0e43ff02caa783400528e5e793cc969ce5746e';
export const BASE_RUNNER = 'packages/jobs/game/check/game.wasm';
export const WHOLE_MASS = 'spring_on_whole_mass';

export function ask(calls: Obj[], planted?: typeof WHOLE_MASS): Obj[] {
  const answered = run(calls as never, planted as never);
  expect(answered.problem, 'deep-physics answers every call').toBe('');
  const replies = answered.replies as Obj[];
  replies.forEach((r, i) => expect(r['ok'], `${String(calls[i]!['call'])} is answered: ${JSON.stringify(r).slice(0, 1500)}`).toBe(true));
  return replies;
}

const folders: string[] = [];
afterAll(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });
export function tempFolder(tag: string): string {
  const folder = mkdtempSync(join(tmpdir(), `deep-6269-${tag}-`));
  folders.push(folder);
  return folder;
}

export function committed(commit: string, path: string): Buffer {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const r = spawnSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd: REPO, env, maxBuffer: 2 ** 28 });
  return r.status === 0 ? r.stdout : blocked(`git holds no ${path} of ${commit}. Unblock: git fetch origin ${commit}`);
}

interface Runner { memory: WebAssembly.Memory; deep_physics_alloc(n: number): number; deep_physics_call(at: number, n: number): bigint; deep_physics_free(at: number, n: number): void }
export function askBase(call: Obj): Obj {
  const module = new WebAssembly.Module(new Uint8Array(committed(BASE, BASE_RUNNER)));
  const runner = new WebAssembly.Instance(module, {}).exports as unknown as Runner;
  const text = Buffer.from(JSON.stringify(call));
  const at = runner.deep_physics_alloc(text.length);
  new Uint8Array(runner.memory.buffer, at, text.length).set(text);
  const answer = runner.deep_physics_call(at, text.length);
  const [from, size] = [Number(answer >> 32n), Number(answer & 0xffffffffn)];
  const reply = JSON.parse(Buffer.from(new Uint8Array(runner.memory.buffer, from, size)).toString('utf8')) as Obj;
  expect(reply['ok'], `the base's runner answers: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  return reply;
}

interface Kept { steps: number; worlds: Record<string, { sha256: string; at: Record<string, string> }> }
const kept = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'base-hashes.json'), 'utf8')) as Kept;
export function hashFaults(name: string, hashes: string[]): string[] {
  const want = kept.worlds[name]!;
  if (hashes.length !== STEPS + 1 || kept.steps !== STEPS) return [`${name}: ${hashes.length} step hashes, not ${STEPS + 1}`];
  const later = hashes.slice(1);
  if (createHash('sha256').update(later.join('\n')).digest('hex') === want.sha256) return [];
  const first = Object.entries(want.at).find(([step, hash]) => hashes[Number(step)] !== hash);
  return [first ? `${name}: step ${first[0]} hashes ${String(hashes[Number(first[0])])}, not the base's ${first[1]}` : `${name}: a step between the named ones doesn't hash as the base's`];
}
export const hashedCars = Object.keys(HASHED);
