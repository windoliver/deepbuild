import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { jobsOn } from './jobs-host.js';

const out = mkdtempSync(join(tmpdir(), 'deep-job-out-'));
afterAll(() => rmSync(out, { recursive: true, force: true }));

it('reads into memory only the output files its output checks read, stores each from its file and removes the folder after', async () => {
  const small = join(out, 'small');
  const neverWritten = join(out, 'big');
  writeFileSync(small, 'small bytes');
  const seen: string[] = [];
  let removed = 0;
  const tool = { tool: 'splits@1.0.0', plugin: 'test', build: 'b', descriptor: { tool: 'splits@1.0.0', params: {}, run: { dir: 'tool', entry: 'run.mjs' }, qualification: null } };
  const host = {
    jobs: () => [{ kind: 'test.split', plugin: 'test', descriptor: { schema: { params: {}, inputs: {} }, outputs: { small: {}, big: {} }, key: [], output_checks: ['test.small'], qualification: { fixtures: [] } }, tools: [tool] }],
    jobParams: () => ({}),
    runJobTool: async (...given: unknown[]) => {
      (given[8] as (files: Record<string, string>, remove: () => void) => void)({ small, big: neverWritten }, () => { removed += 1; });
      return {};
    },
    runCheck: async (_kind: string, spec: { outputs: Record<string, string> }) => {
      seen.push(Buffer.from(spec.outputs.small!, 'base64').toString('utf8'));
      return { outcome: 'passed', failures: [], readings: {} };
    },
  };
  const { jobs } = jobsOn(host, { has: async () => false, files: { keep: async (file) => `stored ${file}`, adopt: async () => '', at: () => '' } });
  const done = await jobs.run({ kind: 'test.split', tool: 'splits@1.0.0', params: null, inputs: [] }, 'mcp:1');
  expect(done.status, JSON.stringify(done)).toBe('done');
  expect(seen).toEqual(['small bytes']);
  expect(Object.fromEntries(Object.entries(done.outputs as Record<string, { sha256: string }>).map(([n, o]) => [n, o.sha256]))).toEqual({ small: `stored ${small}`, big: `stored ${neverWritten}` });
  expect(removed).toBe(1);
});
