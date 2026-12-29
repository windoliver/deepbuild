import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openAsks } from '@deepbuild/asks';
import { openEvidenceStore, type Evidence, type PutResult } from '@deepbuild/evidence';
import { openExtensionHost, openTrust, packageDigest } from '@deepbuild/extension-host';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { jobStore } from '../src/job-store.js';
import { Jobs } from '../src/jobs.js';

const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-job-stored-')));
const home = join(dir, 'hub');
const evidence = join(home, 'evidence');
const stored = (sha: string): string => join(evidence, sha.slice(0, 2), sha.slice(2));
const closing: { close(): Promise<unknown> }[] = [];
const heldInMemory: number[] = [];
let jobs: Jobs;
let host: Awaited<ReturnType<typeof openExtensionHost>>;
const loading = new Map<string, Promise<void>>();

const MEASURE = `import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const text = Buffer.concat(chunks).toString('utf8');
const { params, inputs } = JSON.parse(text);
const bytes = readFileSync(inputs.cloud.file);
let beside = null;
if (params.beside) try { readFileSync(params.beside); beside = 'read'; } catch (e) { beside = e.code; }
let append = null;
if (params.append) try { appendFileSync(inputs.cloud.file, 'more'); append = 'written'; } catch (e) { append = e.code; }
const measure = { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), given: Object.keys(inputs.cloud).sort(), named: inputs.cloud.sha256, stdin_over_4k: text.length > 4096, beside, append };
process.stdout.write(JSON.stringify({ outputs: { measure: Buffer.from(JSON.stringify(measure)).toString('base64') } }));
`;
const measured = (bytes: Uint8Array | string, beside: string | null = null): string => JSON.stringify({ bytes: Buffer.from(bytes).length, sha256: sha256(bytes), given: ['file', 'sha256'], named: sha256(bytes), stdin_over_4k: false, beside, append: null });
const MEASURE_KIND = `export default async function (deep) {
  const params = { type: 'object', properties: { beside: { type: 'string' }, append: { type: 'boolean' } }, additionalProperties: false };
  await deep.registerJob('test.measure', {
    schema: { params, inputs: { cloud: { by_file: true } } }, outputs: { measure: {} }, key: ['tool', 'params', 'inputs'], output_checks: [],
    qualification: { fixtures: [{ name: 'abc', params: {}, inputs: { cloud: 'abc' }, expect: { measure: ${JSON.stringify(measured('abc'))} } }] },
  });
  await deep.registerJobTool('test.measure', { tool: 'measure@1.0.0', params, run: { dir: 'tool', entry: 'run.mjs' }, qualification: {} });
}
`;
const PARTS = `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, out } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const files = [];
for (let n = 0; n < params.parts; n++) {
  writeFileSync(join(out, 'part.' + n), (n + '\\n').padEnd(params.bytes, 'x'));
  files.push('part.' + n);
}
if (params.fail) process.exit(1);
process.stdout.write(JSON.stringify({ files }));
`;
const part = (n: number, bytes: number): string => `${n}\n`.padEnd(bytes, 'x');
const PARTS_KIND = `export default async function (deep) {
  const params = { type: 'object', properties: { parts: { type: 'integer' }, bytes: { type: 'integer' }, fail: { type: 'boolean' } }, required: ['parts', 'bytes'], additionalProperties: false };
  await deep.registerJob('test.parts', {
    schema: { params, inputs: {} }, outputs: { 'part.*': {} }, key: ['tool', 'params', 'inputs'], output_checks: [],
    qualification: { fixtures: [{ name: 'one', params: { parts: 1, bytes: 4 }, inputs: {}, expect: { 'part.0': ${JSON.stringify(part(0, 4))} } }] },
  });
  await deep.registerJobTool('test.parts', { tool: 'parts@1.0.0', params, run: { dir: 'tool', entry: 'run.mjs' }, qualification: {} });
  await deep.registerJobTool('test.parts', { tool: 'capped@1.0.0', params, run: { dir: 'tool', entry: 'run.mjs' }, qualification: {}, out_mb: 1 });
}
`;
const JOIN = `import { readFileSync } from 'node:fs';
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { inputs } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const joined = Buffer.concat(inputs.clouds.map((c) => readFileSync(c.file)));
process.stdout.write(JSON.stringify({ outputs: { joined: joined.toString('base64') } }));
`;
const JOIN_KIND = `export default async function (deep) {
  const params = { type: 'object', properties: {}, additionalProperties: false };
  await deep.registerJob('test.join', {
    schema: { params, inputs: { clouds: { by_file: true, many: true } } }, outputs: { joined: {} }, key: ['tool', 'params', 'inputs'], output_checks: [],
    qualification: { fixtures: [{ name: 'ab', params: {}, inputs: { clouds: ['a', 'b'] }, expect: { joined: 'ab' } }] },
  });
  await deep.registerJobTool('test.join', { tool: 'join@1.0.0', params, run: { dir: 'tool', entry: 'run.mjs' }, qualification: {} });
}
`;

function packageOf(id: string, kind: string, tools: readonly string[], index: string, tool: string): string {
  const from = join(dir, id);
  mkdirSync(join(from, 'tool'), { recursive: true });
  writeFileSync(join(from, 'index.ts'), index);
  writeFileSync(join(from, 'tool', 'run.mjs'), tool);
  const manifest = { id: `test/${id}`, version: '1.0.0', jobs: [kind], job_tools: tools.map((t) => ({ kind, tool: t })), requires: { preview: ['deep.registerJob', 'deep.registerJobTool'] } };
  writeFileSync(join(from, 'deepbuild.json'), JSON.stringify(manifest));
  writeFileSync(join(from, 'deepbuild.json'), JSON.stringify({ ...manifest, digest: packageDigest(from) }));
  return from;
}

beforeAll(async () => {
  mkdirSync(home);
  const now = Date.now;
  const store = await openEvidenceStore({ root: evidence, now });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now, evidence: store });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  host = await openExtensionHost({ record, supervisor, trust: await openTrust({ record, now }), home, release: [], now });
  closing.push(host, supervisor, record);
  await host.ready();
  const evidenceOf = async (put: PutResult): Promise<Evidence> => { if (put.status !== 'stored') throw Error(put.reason); return put.evidence; };
  const deps = jobStore(store, evidenceOf);
  jobs = new Jobs({
    root: home, now, triple: 'test', host: () => host, ...deps,
    keep: (bytes, source, license) => { heldInMemory.push(bytes.length); return deps.keep(bytes, source, license); },
    send: async () => { throw Error('nothing is sent'); }, raise: async () => 'ask:none',
    row: () => {}, reserve: async () => { throw Error('nothing is reserved'); }, charge: async () => {}, approve: async () => undefined,
  });
}, 300_000);

const PACKAGES = {
  measure: ['test.measure', ['measure@1.0.0'], MEASURE_KIND, MEASURE],
  parts: ['test.parts', ['parts@1.0.0', 'capped@1.0.0'], PARTS_KIND, PARTS],
  join: ['test.join', ['join@1.0.0'], JOIN_KIND, JOIN],
} as const;
const left = (): string[][] => ['out', 'held'].map((f) => readdirSync(join(home, 'jobs', f)));
function loaded(id: keyof typeof PACKAGES): Promise<void> {
  const load = async (): Promise<void> => {
    const [kind, tools, index, tool] = PACKAGES[id];
    const from = packageOf(id, kind, tools, index, tool);
    const installed = await host.install({ from, builtBy: null, grant: {} });
    expect((await host.check(installed)).reasons).toEqual([]);
    const status = await host.load(installed);
    expect(status.status, JSON.stringify(status).split(dir).join('<tmp>')).toBe('loaded');
  };
  if (!loading.has(id)) loading.set(id, load());
  return loading.get(id)!;
}

afterAll(async () => {
  for (const c of closing) await c.close().catch(() => undefined);
  rmSync(dir, { recursive: true, force: true });
}, 120_000);

it('gives a tool an input its kind declares by_file as the stored file, never its bytes, and the receipt names that file by its hash', async () => {
  await loaded('measure');
  const cloud = Buffer.alloc(3 * 1024 * 1024);
  for (let i = 0; i < cloud.length; i++) cloud[i] = (i * 31) % 251;
  const path = join(dir, 'cloud.ply');
  writeFileSync(path, cloud);
  const done = await jobs.run({ kind: 'test.measure', tool: 'measure@1.0.0', params: null, inputs: [{ name: 'cloud', path }] }, 'mcp:1');
  expect(done.status, JSON.stringify(done).split(dir).join('<tmp>')).toBe('done');
  const measure = (done.outputs as Record<string, { sha256: string }>).measure!.sha256;
  expect(readFileSync(stored(measure), 'utf8')).toBe(measured(cloud));
  expect((done.receipt as { inputs: unknown }).inputs).toEqual({ cloud: sha256(cloud) });
  expect(sha256(readFileSync(stored(sha256(cloud))))).toBe(sha256(cloud));
  const again = await jobs.run({ kind: 'test.measure', tool: 'measure@1.0.0', params: null, inputs: [{ name: 'cloud', sha256: sha256(cloud) }] }, 'mcp:1');
  expect(again.receipt).toMatchObject({ cache: 'hit', key: (done.receipt as { key: string }).key });
}, 120_000);

it('lets the tool read the one stored file it was given and no other file of the evidence store', async () => {
  await loaded('measure');
  const path = join(dir, 'given.ply');
  writeFileSync(path, 'the file the tool is given');
  const beside = stored(sha256(readFileSync(join(dir, 'cloud.ply'))));
  expect(existsSync(beside)).toBe(true);
  const done = await jobs.run({ kind: 'test.measure', tool: 'measure@1.0.0', params: JSON.stringify({ beside }), inputs: [{ name: 'cloud', path }] }, 'mcp:1');
  expect(done.status, JSON.stringify(done).split(dir).join('<tmp>')).toBe('done');
  const answer = JSON.parse(readFileSync(stored((done.outputs as Record<string, { sha256: string }>).measure!.sha256), 'utf8')) as { bytes: number; beside: string };
  expect(answer.bytes).toBe(26);
  expect(answer.beside).toMatch(/^(EPERM|EACCES)$/);
}, 120_000);

it('stores 300 files a tool leaves in its out folder under their hashes without holding them in memory, and removes the folder after', async () => {
  await loaded('parts');
  heldInMemory.length = 0;
  const done = await jobs.run({ kind: 'test.parts', tool: 'parts@1.0.0', params: JSON.stringify({ parts: 300, bytes: 64 }), inputs: [] }, 'mcp:1');
  expect(done.status, JSON.stringify(done).slice(0, 600)).toBe('done');
  const outputs = done.outputs as Record<string, { sha256: string }>;
  expect(Object.keys(outputs).sort()).toEqual(Array.from({ length: 300 }, (_, n) => `part.${n}`).sort());
  for (let n = 0; n < 300; n++) {
    expect(outputs[`part.${n}`]!.sha256).toBe(sha256(part(n, 64)));
    expect(readFileSync(stored(sha256(part(n, 64))), 'utf8')).toBe(part(n, 64));
  }
  expect(heldInMemory).toEqual([]);
  expect(left()).toEqual([[], []]);
}, 120_000);

it('fails a tool that leaves more in its out folder than the out_mb it declares, keeps nothing and removes the folder', async () => {
  await loaded('parts');
  const done = await jobs.run({ kind: 'test.parts', tool: 'capped@1.0.0', params: JSON.stringify({ parts: 2, bytes: 1024 * 1024 }), inputs: [] }, 'mcp:1');
  expect(done).toMatchObject({ status: 'failed', reason: 'capped@1.0.0 failed: capped@1.0.0 wrote more than 1048576 bytes of files; nothing was kept' });
  expect(existsSync(stored(sha256(part(0, 1024 * 1024))))).toBe(false);
  expect(left()).toEqual([[], []]);
}, 120_000);

it('keeps nothing of a tool that fails after leaving files in its out folder, and removes the folder', async () => {
  await loaded('parts');
  const done = await jobs.run({ kind: 'test.parts', tool: 'parts@1.0.0', params: JSON.stringify({ parts: 2, bytes: 48, fail: true }), inputs: [] }, 'mcp:1');
  expect(done).toMatchObject({ status: 'failed', reason: 'parts@1.0.0 failed: parts@1.0.0 exited 1; nothing was kept' });
  expect(existsSync(stored(sha256(part(0, 48))))).toBe(false);
  expect(left()).toEqual([[], []]);
}, 120_000);

it('gives the tool no way to write the stored file it was given', async () => {
  await loaded('measure');
  const path = join(dir, 'kept.ply');
  writeFileSync(path, 'the tool may only read this');
  const done = await jobs.run({ kind: 'test.measure', tool: 'measure@1.0.0', params: JSON.stringify({ append: true }), inputs: [{ name: 'cloud', path }] }, 'mcp:1');
  expect(done.status, JSON.stringify(done).split(dir).join('<tmp>')).toBe('done');
  const answer = JSON.parse(readFileSync(stored((done.outputs as Record<string, { sha256: string }>).measure!.sha256), 'utf8')) as { append: string };
  expect(answer.append).toMatch(/^(EPERM|EACCES|EROFS)$/);
  expect(readFileSync(stored(sha256('the tool may only read this')), 'utf8')).toBe('the tool may only read this');
}, 120_000);

it('gives a tool each file of a by-file input declared many, in order, to read', async () => {
  await loaded('join');
  const paths = ['first cloud, ', 'second cloud'].map((text, n) => { writeFileSync(join(dir, `many.${n}.ply`), text); return join(dir, `many.${n}.ply`); });
  const done = await jobs.run({ kind: 'test.join', tool: 'join@1.0.0', params: null, inputs: paths.map((path) => ({ name: 'clouds', path })) }, 'mcp:1');
  expect(done.status, JSON.stringify(done).split(dir).join('<tmp>')).toBe('done');
  expect(readFileSync(stored((done.outputs as Record<string, { sha256: string }>).joined!.sha256), 'utf8')).toBe('first cloud, second cloud');
  expect((done.receipt as { inputs: unknown }).inputs).toEqual({ clouds: [sha256('first cloud, '), sha256('second cloud')] });
}, 120_000);
