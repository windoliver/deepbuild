import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import type { License } from '@deepbuild/evidence';
import { Jobs } from '../src/jobs.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

function jobsWritingOneOutput(licenses: Record<string, License> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'job-made-by-'));
  dirs.push(root);
  const tool = { tool: 'convert-a@1.2.3', plugin: 'test', build: 'b', descriptor: { tool: 'convert-a@1.2.3', params: {}, run: { dir: 'tool', entry: 'convert.mjs' }, qualification: null } };
  const host = {
    jobs: () => [{ kind: 'test.convert', plugin: 'test', descriptor: { schema: { params: {}, inputs: { file: {}, side: { many: true } } }, outputs: { out: {} }, key: [], output_checks: [], qualification: { fixtures: [] } }, tools: [tool] }],
    jobParams: () => ({}),
    runJobTool: async () => ({ out: new TextEncoder().encode('converted') }),
  };
  const kept: Record<string, License | undefined> = {};
  const jobs = new Jobs({
    root, now: Date.now, triple: 'arm64-darwin', host: () => host as never, keep: async (b: Uint8Array, _s: string, license?: License) => { kept[sha(b)] = license; return sha(b); }, has: async () => true,
    licenseOf: async (h: string) => licenses[h],
    read: async (h: string) => new TextEncoder().encode(h === sha('the input') ? 'the input' : h === sha('a texture') ? 'a texture' : ''), adopt: async () => {}, send: async () => { throw Error('nothing is sent'); }, raise: async () => 'ask:none',
    row: () => {}, reserve: async () => { throw Error('nothing is reserved'); }, charge: async () => {}, approve: async () => undefined,
  });
  return { jobs, root, kept };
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

it('a done job\'s outputs keep the licence their input files share, a joined one when they differ, and the job output licence when one has none', async () => {
  const cc0: License = { name: 'CC0-1.0', allows: ['export', 'post'] as License['allows'] };
  const by: License = { name: 'CC-BY-4.0', allows: ['export'] as License['allows'] };
  const inputs = [{ name: 'file', sha256: sha('the input') }, { name: 'side', sha256: sha('a texture') }];
  const run = async (licenses: Record<string, License>) => {
    const { jobs, kept } = jobsWritingOneOutput(licenses);
    const done = await jobs.run({ kind: 'test.convert', tool: 'convert-a@1.2.3', params: null, inputs }, 'mcp:1');
    return { license: (done.outputs as Record<string, { license: License }>).out!.license, kept: kept[sha('converted')] };
  };
  expect(await run({ [sha('the input')]: cc0, [sha('a texture')]: cc0 })).toEqual({ license: cc0, kept: cc0 });
  expect(await run({ [sha('the input')]: cc0, [sha('a texture')]: by })).toEqual({ license: { name: 'CC-BY-4.0 + CC0-1.0', allows: ['export'] }, kept: { name: 'CC-BY-4.0 + CC0-1.0', allows: ['export'] } });
  expect((await run({ [sha('the input')]: cc0 })).license).toEqual({ name: 'job output', allows: [] });
});
