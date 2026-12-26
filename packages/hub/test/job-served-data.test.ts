import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Jobs } from '../src/jobs.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

const profileKind = (sha256: string, required: string[]) => ({
  kind: 'test.map', plugin: 'maps', tools: [],
  descriptor: { schema: { params: {}, inputs: {} }, outputs: {}, key: [], output_checks: [], qualification: { fixtures: [] }, data: { 'profile.humanoid': { path: 'humanoid.json', sha256, value: { required } } } },
});

function jobsReadingServedProfile(installed: { kinds: unknown[] }, seen: unknown[]) {
  const root = mkdtempSync(join(tmpdir(), 'job-served-data-'));
  dirs.push(root);
  const tool = { tool: 'animator@1.0.0', plugin: 'anim', build: 'b', descriptor: { tool: 'animator@1.0.0', params: {}, run: { dir: 'tool', entry: 'animate.mjs' }, qualification: null } };
  const animate = {
    kind: 'test.animate', plugin: 'anim', tools: [tool],
    descriptor: { schema: { params: {}, inputs: {} }, outputs: { clip: {} }, key: [], output_checks: ['clip.profile'], qualification: { fixtures: [] }, data: { 'profile.humanoid': { kind: 'test.map', name: 'profile.humanoid' } } },
  };
  const host = {
    jobs: () => [animate, ...installed.kinds],
    jobParams: (_: string, p: Record<string, unknown>) => p,
    runJobTool: async () => ({ clip: new TextEncoder().encode('clip') }),
    runCheck: async (_: string, spec: { job: { data?: unknown } }) => {
      seen.push(spec.job.data);
      return { outcome: 'passed', failures: [], readings: {} };
    },
  };
  return new Jobs({
    root, now: Date.now, triple: 'arm64-darwin', host: () => host as never, keep: async (b: Uint8Array) => Buffer.from(b).toString('utf8'), has: async () => true,
    licenseOf: async () => undefined, read: async () => new Uint8Array(), adopt: async () => {}, send: async () => { throw Error('nothing is sent'); }, raise: async () => 'ask:none',
    row: () => {}, reserve: async () => { throw Error('nothing is reserved'); }, charge: async () => {}, approve: async () => undefined,
  });
}

const animate = (jobs: Jobs) => jobs.run({ kind: 'test.animate', tool: 'animator@1.0.0', params: JSON.stringify({}), inputs: [] }, 'mcp:1');
const receiptOf = (reply: Record<string, unknown>) => reply['receipt'] as { key: string; cache: string; data?: Record<string, string> };

it('a kind that names another kind\'s data gets that kind\'s file in its output checks and its hash in its key, and a changed file misses the cache', async () => {
  const installed = { kinds: [profileKind('a'.repeat(64), ['hips'])] };
  const seen: unknown[] = [];
  const jobs = jobsReadingServedProfile(installed, seen);
  const first = await animate(jobs);
  expect(first['status'], JSON.stringify(first)).toBe('done');
  expect(receiptOf(first).data).toEqual({ 'profile.humanoid': 'a'.repeat(64) });
  expect(seen).toEqual([{ 'profile.humanoid': { required: ['hips'] } }]);
  installed.kinds = [profileKind('b'.repeat(64), ['hips', 'neck'])];
  const second = await animate(jobs);
  expect(second['status'], JSON.stringify(second)).toBe('done');
  expect(receiptOf(second).cache).toBe('miss');
  expect(receiptOf(second).key).not.toBe(receiptOf(first).key);
  expect(seen).toEqual([{ 'profile.humanoid': { required: ['hips'] } }, { 'profile.humanoid': { required: ['hips', 'neck'] } }]);
});

it('a job whose kind names data no installed package serves is refused before its tool runs, naming the kind and the data', async () => {
  const seen: unknown[] = [];
  const reply = await animate(jobsReadingServedProfile({ kinds: [] }, seen));
  expect(reply).toMatchObject({ status: 'refused' });
  expect(String(reply['reason'])).toContain("test.animate reads the job kind test.map's data profile.humanoid");
  expect(seen).toEqual([]);
});
