import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Jobs } from '../src/jobs.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

function jobsWritingOneOutput() {
  const root = mkdtempSync(join(tmpdir(), 'job-made-by-'));
  dirs.push(root);
  const tool = { tool: 'convert-a@1.2.3', plugin: 'test', build: 'b', descriptor: { tool: 'convert-a@1.2.3', params: {}, run: { dir: 'tool', entry: 'convert.mjs' }, qualification: null } };
  const host = {
    jobs: () => [{ kind: 'test.convert', plugin: 'test', descriptor: { schema: { params: {}, inputs: { file: {} } }, outputs: { out: {} }, key: [], output_checks: [], qualification: { fixtures: [] } }, tools: [tool] }],
    jobParams: () => ({}),
    runJobTool: async () => ({ out: new TextEncoder().encode('converted') }),
  };
  const jobs = new Jobs({
    root, now: Date.now, triple: 'arm64-darwin', host: () => host as never, keep: async (b: Uint8Array) => sha(b), has: async () => true,
    read: async () => new Uint8Array(), adopt: async () => {}, send: async () => { throw Error('nothing is sent'); }, raise: async () => 'ask:none',
    row: () => {}, reserve: async () => { throw Error('nothing is reserved'); }, charge: async () => {}, approve: async () => undefined,
  });
  return { jobs, root };
}

it('each output of a done job names the tool, its version and each input by hash that made it, on a miss and on a hit', async () => {
  const { jobs, root } = jobsWritingOneOutput();
  const file = join(root, 'in.txt');
  writeFileSync(file, 'the input');
  const args = { kind: 'test.convert', tool: 'convert-a@1.2.3', params: null, inputs: [{ name: 'file', path: file }] };
  const expected = { sha256: sha('converted'), made_by: { tool: 'convert-a', version: '1.2.3', input: { file: sha('the input') } } };
  const miss = await jobs.run(args, 'mcp:1');
  expect(miss, 'a miss').toMatchObject({ status: 'done', outputs: { out: expected } });
  const hit = await jobs.run(args, 'mcp:1');
  expect(hit, 'a hit').toMatchObject({ status: 'done', outputs: { out: expected }, receipt: { cache: 'hit' } });
});
