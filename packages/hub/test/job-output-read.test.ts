import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openEvidenceStore, type EvidenceStore, type PutResult } from '@deepbuild/evidence';
import { afterAll, expect, it } from 'vitest';
import { jobStore } from '../src/job-store.js';
import { jobsOn } from './jobs-host.js';

const out = mkdtempSync(join(tmpdir(), 'deep-job-out-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const label = { kind: 'file', source: 'fixture', redaction: 'complete', license: { name: 'CC0-1.0', allows: [] } } as const;
const reversing = { seal: async (b: Uint8Array) => Uint8Array.from(b).reverse(), unseal: async (b: Uint8Array) => Uint8Array.from(b).reverse() };
const evidenceOf = (put: PutResult): Promise<Extract<PutResult, { status: 'stored' }>['evidence']> => (put.status === 'stored' ? Promise.resolve(put.evidence) : Promise.reject(Error(put.reason)));
let stores = 0;
const storeIn = (): Promise<EvidenceStore> => openEvidenceStore({ root: join(out, `evidence-${stores++}`), sealer: reversing });
const written = (name: string, text: string): string => { writeFileSync(join(out, name), text); return join(out, name); };

const tool = { tool: 'splits@1.0.0', plugin: 'test', build: 'b', descriptor: { tool: 'splits@1.0.0', params: {}, run: { dir: 'tool', entry: 'run.mjs' }, qualification: null } };
type Check = (spec: { outputs: Record<string, string>; job: { inputs: Record<string, unknown> } }) => string;
function splitting(files: Record<string, string>, check: Check): { host: object; removed: () => number } {
  let removed = 0;
  const host = {
    jobs: () => [{ kind: 'test.split', plugin: 'test', descriptor: { schema: { params: {}, inputs: {} }, outputs: { small: {}, big: {} }, key: [], output_checks: ['test.small'], qualification: { fixtures: [] } }, tools: [tool] }],
    jobParams: () => ({}),
    runJobTool: async (...given: unknown[]) => {
      (given[8] as (files: Record<string, string>, remove: () => void) => void)(files, () => { removed += 1; });
      return {};
    },
    runCheck: async (_kind: string, spec: Parameters<Check>[0]) => ({ outcome: check(spec), failures: [], readings: {} }),
  };
  return { host, removed: () => removed };
}
const SPLIT = { kind: 'test.split', tool: 'splits@1.0.0', params: null, inputs: [] };

function measuring(cloud: object, checks: string[] = []): { host: object; ran: Record<string, unknown>[]; checked: Record<string, unknown>[] } {
  const ran: Record<string, unknown>[] = [];
  const checked: Record<string, unknown>[] = [];
  const host = {
    jobs: () => [{ kind: 'test.measure', plugin: 'test', descriptor: { schema: { params: {}, inputs: { cloud } }, outputs: { measure: {} }, key: [], output_checks: checks, qualification: { fixtures: [] } }, tools: [{ ...tool, tool: 'measure@1.0.0', descriptor: { ...tool.descriptor, tool: 'measure@1.0.0' } }] }],
    jobParams: () => ({}),
    runJobTool: async (_tool: string, _kind: string, _params: object, inputs: Record<string, unknown>) => { ran.push(inputs); return { measure: new TextEncoder().encode('measured') }; },
    runCheck: async (_kind: string, spec: { job: { inputs: Record<string, unknown> } }) => { checked.push(spec.job.inputs); return { outcome: 'passed', failures: [], readings: {} }; },
  };
  return { host, ran, checked };
}
const measure = (...inputs: object[]): Record<string, unknown> => ({ kind: 'test.measure', tool: 'measure@1.0.0', params: null, inputs });

it('reads into memory only the output files its output checks read, stores each from its file and removes the folder after', async () => {
  const small = written('small', 'small bytes');
  const neverWritten = join(out, 'big');
  const seen: string[] = [];
  const { host, removed } = splitting({ small, big: neverWritten }, (spec) => { seen.push(Buffer.from(spec.outputs.small!, 'base64').toString('utf8')); return 'passed'; });
  const { jobs } = jobsOn(host, { has: async () => false, files: { keep: async (file) => `stored ${file}`, stored: async () => { throw Error('unused'); }, given: async () => { throw Error('unused'); } } });
  const done = await jobs.run(SPLIT, 'mcp:1');
  expect(done.status, JSON.stringify(done)).toBe('done');
  expect(seen).toEqual(['small bytes']);
  expect(Object.fromEntries(Object.entries(done.outputs as Record<string, { sha256: string }>).map(([n, o]) => [n, o.sha256]))).toEqual({ small: `stored ${small}`, big: `stored ${neverWritten}` });
  expect(removed()).toBe(1);
});

it('removes the folder and stores nothing when an output check fails', async () => {
  const store = await storeIn();
  const { host, removed } = splitting({ small: written('failing', 'fails its check'), big: written('failing-big', 'beside it') }, () => 'failed');
  const { jobs } = jobsOn(host, jobStore(store, evidenceOf));
  expect(await jobs.run(SPLIT, 'mcp:1')).toMatchObject({ status: 'failed', check: 'test.small' });
  expect(removed()).toBe(1);
  expect(await store.get(sha256('fails its check'))).toBeUndefined();
  expect(await store.get(sha256('beside it'))).toBeUndefined();
});

it('removes the folder when an output check throws', async () => {
  const { host, removed } = splitting({ small: written('throwing', 'its check throws'), big: written('throwing-big', 'beside it') }, () => { throw Error('the check broke'); });
  const { jobs } = jobsOn(host, jobStore(await storeIn(), evidenceOf));
  await expect(jobs.run(SPLIT, 'mcp:1')).rejects.toThrow('the check broke');
  expect(removed()).toBe(1);
});

it('stores no output file whose bytes changed after its output check read them', async () => {
  const store = await storeIn();
  const small = written('swapped', 'what the check read');
  const { host, removed } = splitting({ small, big: written('swapped-big', 'beside it') }, (spec) => { void spec.outputs.small; writeFileSync(small, 'what no check read'); return 'passed'; });
  const { jobs } = jobsOn(host, jobStore(store, evidenceOf));
  await expect(jobs.run(SPLIT, 'mcp:1')).rejects.toThrow(`file bytes do not match listed sha256 ${sha256('what the check read')}; nothing kept`);
  expect(await store.get(sha256('what no check read'))).toBeUndefined();
  expect(removed()).toBe(1);
});

it('gives a by-file input named by path to the tool as its stored file, through none of the hub\'s in-memory reads', async () => {
  const store = await storeIn();
  const inMemory: string[] = [];
  const { host, ran } = measuring({ by_file: true });
  const deps = jobStore(store, evidenceOf);
  const { jobs } = jobsOn(host, { ...deps, keep: (bytes, ...rest) => { inMemory.push(`keep ${Buffer.from(bytes).toString('utf8')}`); return deps.keep(bytes, ...rest); }, adopt: async () => { inMemory.push('adopt'); }, read: async () => { inMemory.push('read'); return new Uint8Array(); } });
  const done = await jobs.run(measure({ name: 'cloud', path: written('cloud.ply', 'a point cloud') }), 'mcp:1');
  expect(done.status, JSON.stringify(done)).toBe('done');
  expect(ran).toEqual([{ cloud: { file: await store.wholeFile(sha256('a point cloud')), sha256: sha256('a point cloud') } }]);
  expect(readFileSync(await store.wholeFile(sha256('a point cloud')), 'utf8')).toBe('a point cloud');
  expect(inMemory).toEqual(['keep measured']);
});

it('runs the output check of a kind with a by-file input, handing it no entry for that input', async () => {
  const { host, checked } = measuring({ by_file: true }, ['test.measured']);
  const { jobs } = jobsOn(host, jobStore(await storeIn(), evidenceOf));
  const done = await jobs.run(measure({ name: 'cloud', path: written('checked.ply', 'a checked cloud') }), 'mcp:1');
  expect(done.status, JSON.stringify(done)).toBe('done');
  expect(checked).toEqual([{}]);
});

it('gives a by-file input declared many as a list of stored files in the order given', async () => {
  const store = await storeIn();
  const { host, ran } = measuring({ by_file: true, many: true });
  const { jobs } = jobsOn(host, jobStore(store, evidenceOf));
  const held = await store.connect({ role: 'deepbuild', via: 'job' }).put({ ...label, bytes: Buffer.from('second, by hash') });
  const done = await jobs.run(measure({ name: 'cloud', path: written('first.ply', 'first, by path') }, { name: 'cloud', sha256: (await evidenceOf(held)).sha256 }), 'mcp:1');
  expect(done.status, JSON.stringify(done)).toBe('done');
  expect(ran).toEqual([{ cloud: [{ file: await store.wholeFile(sha256('first, by path')), sha256: sha256('first, by path') }, { file: await store.wholeFile(sha256('second, by hash')), sha256: sha256('second, by hash') }] }]);
  expect((done.receipt as { inputs: unknown }).inputs).toEqual({ cloud: [sha256('first, by path'), sha256('second, by hash')] });
});

it('refuses a by-file input named by a hash the store holds sealed, changed since it was stored, or not at all, and runs nothing', async () => {
  const store = await storeIn();
  const writer = store.connect({ role: 'deepbuild', via: 'job' });
  const sealed = (await evidenceOf(await writer.put({ ...label, bytes: Buffer.from('held out'), sealed: true }))).sha256;
  const changed = (await evidenceOf(await writer.put({ ...label, bytes: Buffer.from('as stored') }))).sha256;
  writeFileSync(await store.wholeFile(changed), 'edited in place');
  const absent = 'f'.repeat(64);
  const { host, ran } = measuring({ by_file: true });
  const { jobs } = jobsOn(host, jobStore(store, evidenceOf));
  const cases = { [sealed]: `evidence ${sealed} is fixture, kept sealed: no read returns its bytes`, [changed]: `evidence ${changed} is corrupt: its bytes no longer match its hash`, [absent]: `the evidence store holds no whole file ${absent}` };
  for (const [sha, why] of Object.entries(cases)) expect(await jobs.run(measure({ name: 'cloud', sha256: sha }), 'mcp:1'), why).toEqual({ status: 'refused', reason: `the input cloud: ${why}` });
  expect(ran).toEqual([]);
});

it('refuses a by-file input given by a relative path, as another job\'s output, or with a malformed sha256 beside its path, and runs nothing', async () => {
  const { host, ran } = measuring({ by_file: true });
  const { jobs } = jobsOn(host, jobStore(await storeIn(), evidenceOf));
  const byFile = 'the input cloud is given by file, by its SHA-256 in the evidence store or its absolute path';
  expect(await jobs.run(measure({ name: 'cloud', path: 'cloud.ply' }), 'mcp:1')).toEqual({ status: 'refused', reason: byFile });
  expect(await jobs.run(measure({ name: 'cloud', job: measure(), output: 'measure' }), 'mcp:1')).toEqual({ status: 'refused', reason: byFile });
  expect(await jobs.run(measure({ name: 'cloud', sha256: 'abc', path: written('beside.ply', 'beside a bad hash') }), 'mcp:1')).toEqual({ status: 'refused', reason: 'the input cloud names a file by its SHA-256, 64 hex digits' });
  expect(ran).toEqual([]);
});
