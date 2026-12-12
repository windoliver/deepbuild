import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Jobs } from '../src/jobs.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function jobsCheckingOnGrid(ran: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'job-checks-when-'));
  dirs.push(root);
  const tool = { tool: 'drawer@1.0.0', plugin: 'test', build: 'b', descriptor: { tool: 'drawer@1.0.0', params: {}, run: { dir: 'tool', entry: 'draw.mjs' }, qualification: null } };
  const descriptor = { schema: { params: {}, inputs: {} }, outputs: { frame: {} }, key: [], output_checks: ['frame.fringe', 'pixel.grid'], checks_when: { 'pixel.grid': 'pixel' }, qualification: { fixtures: [] } };
  const host = {
    jobs: () => [{ kind: 'test.draw', plugin: 'test', descriptor, tools: [tool] }],
    jobParams: (_: string, p: Record<string, unknown>) => p,
    runJobTool: async () => ({ frame: new TextEncoder().encode('frame') }),
    runCheck: async (check: string) => {
      ran.push(check);
      return check === 'pixel.grid'
        ? { outcome: 'failed', failures: [{ message: 'pixel.soft_alpha: frame 1' }], readings: {} }
        : { outcome: 'passed', failures: [], readings: {} };
    },
  };
  return new Jobs({
    root, now: Date.now, triple: 'arm64-darwin', host: () => host as never, keep: async (b: Uint8Array) => Buffer.from(b).toString('utf8'), has: async () => true,
    licenseOf: async () => undefined, read: async () => new Uint8Array(), adopt: async () => {}, send: async () => { throw Error('nothing is sent'); }, raise: async () => 'ask:none',
    row: () => {}, reserve: async () => { throw Error('nothing is reserved'); }, charge: async () => {}, approve: async () => undefined,
  });
}

it('an output check named in checks_when runs only when its object param is given', async () => {
  const ran: string[] = [];
  const jobs = jobsCheckingOnGrid(ran);
  const plain = await jobs.run({ kind: 'test.draw', tool: 'drawer@1.0.0', params: JSON.stringify({}), inputs: [] }, 'mcp:1');
  expect(plain['status'], JSON.stringify(plain)).toBe('done');
  expect(ran).toEqual(['frame.fringe']);
  const gridded = await jobs.run({ kind: 'test.draw', tool: 'drawer@1.0.0', params: JSON.stringify({ pixel: { cell: 16, palette: 'dawn16' } }), inputs: [] }, 'mcp:1');
  expect(gridded).toMatchObject({ status: 'failed', check: 'pixel.grid' });
  expect(ran).toEqual(['frame.fringe', 'frame.fringe', 'pixel.grid']);
});
