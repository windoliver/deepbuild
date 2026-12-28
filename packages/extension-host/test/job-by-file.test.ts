import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { kindOf, toolOf } from '../src/job-kinds.js';
import { JobTools } from '../src/jobs.js';

const folder = mkdtempSync(join(tmpdir(), 'job-by-file-'));
mkdirSync(join(folder, 'tool'));
writeFileSync(join(folder, 'tool', 'run.mjs'), '');
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const PARAMS = { type: 'object', properties: {}, additionalProperties: false };
const kind = (cloud: unknown) => ({
  schema: { params: PARAMS, inputs: { cloud } }, outputs: { out: {} }, key: ['tool', 'params', 'inputs'], output_checks: [],
  qualification: { fixtures: [{ name: 'abc', params: {}, inputs: { cloud: 'abc' }, expect: { out: 'ABC' } }] },
});
const tool = (more: object) => ({ tool: 'reads@1.0.0', params: PARAMS, run: { dir: 'tool', entry: 'run.mjs' }, qualification: {}, ...more });

it('a kind declares an input as given by file with by_file true or false, and such an input has no keep', () => {
  expect(kindOf('test.read', kind({ by_file: true })).schema.inputs.cloud).toEqual({ by_file: true });
  for (const wrong of [{ by_file: 'yes' }, { by_file: 1 }, { by_file: true, keep: { members: { role: ['wall'] } } }]) {
    expect(() => kindOf('test.read', kind(wrong)), JSON.stringify(wrong)).toThrow("the job kind test.read's inputs are {name: {media, many, reencode, by_file}}, many, reencode and by_file true or false, and an input given by file has no keep");
  }
});

it('a kind with an input given by file declares no pick that shows inputs beside its pictures', () => {
  const pick = { pictures: ['out'], beside: { source: 'source' }, question: 'Take it?' };
  expect(kindOf('test.read', { ...kind({}), pick }).pick).toEqual(pick);
  expect(() => kindOf('test.read', { ...kind({ by_file: true }), pick })).toThrow("the job kind test.read's pick shows inputs beside its pictures, which it reads as bytes: a kind with an input by_file declares no beside");
});

it('a tool declares the most its files may hold together as out_mb, whole MiB from 1 to 16384', () => {
  expect(toolOf('test.read', tool({ out_mb: 16384 }), folder).out_mb).toBe(16384);
  for (const wrong of [0, -1, 1.5, 16385, '64']) expect(() => toolOf('test.read', tool({ out_mb: wrong }), folder), JSON.stringify(wrong)).toThrow("reads@1.0.0's out_mb is the most its files in its outputs' folder may hold together, in whole MiB up to 16384");
});

it('refuses a tool off this machine for a kind that gives an input by file, and calls no host', async () => {
  const tools = new JobTools({ entries: {}, home: folder, now: () => 0, plant: undefined, files: { read: () => ({}), save: () => undefined }, supervisor: {} } as never);
  const away = { tool: 'reads@1.0.0', params: PARAMS, run: { url: 'http://127.0.0.1:9/run' }, qualification: {} };
  const done = tools.qualify(
    { id: 'test/reads', version: '1.0.0', folder } as never,
    { jobs: ['test.read'], job_tools: [{ kind: 'test.read', tool: away.tool, host: '127.0.0.1:9' }] } as never,
    { jobKinds: new Map([['test.read', kind({ by_file: true })]]), jobTools: [{ kind: 'test.read', tool: away }] } as never,
  );
  await expect(done).rejects.toThrow("test/reads's tool reads@1.0.0 of test.read isn't its package's own files on this machine (run {dir, entry}), and test.read gives an input by file, which only such a tool reads");
});
