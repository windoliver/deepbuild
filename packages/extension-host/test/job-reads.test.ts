import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { packageDigest } from '../src/digest.js';
import { buildOf, readsOf } from '../src/job-kinds.js';
import { JobTools } from '../src/jobs.js';

const folder = realpathSync(mkdtempSync(join(tmpdir(), 'job-reads-')));
const dir = join(folder, 'tool');
const FILES: Record<string, string> = {
  'named.mjs': "import { readFileSync } from 'node:fs';\nimport './lib/shared.mjs';\nreadFileSync(new URL('./table.json', import.meta.url));\nreadFileSync(join(here, 'fonts'));\n",
  'lib/shared.mjs': "export * from '../deep.mjs';\n",
  'lib/package.json': '{}',
  'deep.mjs': '',
  'table.json': '{}',
  'fonts/a.otf': 'a',
  'fonts/b.otf': 'b',
  'alone.mjs': "const dot = '.'; const up = '../..'; const root = '/';\n",
  'computed.mjs': 'const lib = await import(`./${process.argv[2]}.mjs`);\n',
  'required.mjs': "require('./lib/' + name);\n",
  'loose.mjs': "require('./lib/shared'); readFileSync(here + '/table.json');\n",
  'unnamed.txt': 'first',
};
mkdirSync(join(dir, 'lib'), { recursive: true });
mkdirSync(join(dir, 'fonts'));
for (const [name, text] of Object.entries(FILES)) writeFileSync(join(dir, name), text);
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const NAMED = ['deep.mjs', 'fonts/a.otf', 'fonts/b.otf', 'lib/package.json', 'lib/shared.mjs', 'named.mjs', 'table.json'];

it('counts a tool\'s entry, what its counted scripts name by a quoted path, a named folder whole and each package.json above them', () => {
  expect(readsOf(dir, 'named.mjs')).toEqual(NAMED);
  expect(readsOf(dir, 'alone.mjs')).toEqual(['alone.mjs']);
  expect(readsOf(dir, 'loose.mjs')).toEqual(['deep.mjs', 'lib/package.json', 'lib/shared.mjs', 'loose.mjs', 'table.json']);
});

it('counts the whole folder for a tool that imports or requires by a computed path', () => {
  expect(readsOf(dir, 'computed.mjs')).toBeUndefined();
  expect(readsOf(dir, 'required.mjs')).toBeUndefined();
  expect(readsOf(dir, 'Named.mjs'), 'an entry spelled otherwise than its file').toBeUndefined();
  expect(buildOf(dir, 'computed.mjs', undefined, new Set(), readsOf(dir, 'computed.mjs'))).toBe(packageDigest(dir));
});

it('grants a run the files its build covers and no other file of its folder, from a working folder outside it', async () => {
  const granted: Record<string, { cwd: string; read: string[] }> = {};
  const tool = (entry: string) => ({ tool: `${entry}@1.0.0`, params: {}, run: { dir: 'tool', entry }, qualification: {} });
  const supervisor = {
    start: async (run: { argv: string[]; cwd: string; grant: { read: string[] }; output: { stdout(chunk: Buffer): void } }) => {
      granted[run.argv[1]!.slice(dir.length + 1)] = { cwd: run.cwd, read: run.grant.read.filter((p) => p.startsWith(dir)).map((p) => p.slice(dir.length + 1)) };
      run.output.stdout(Buffer.from('{"outputs":{}}'));
      return { status: 'started' };
    },
    wait: async () => ({ code: 0 }), cleanup: async () => undefined, signal: async () => undefined,
  };
  const kind = { schema: { params: {}, inputs: {} }, outputs: {}, key: ['tool', 'params', 'inputs'], output_checks: [], qualification: { fixtures: [] } };
  const tools = ['named.mjs', 'computed.mjs'].map((entry) => ({ kind: 'test.read', tool: tool(entry).tool, build: null, descriptor: tool(entry), reads: readsOf(dir, entry) }));
  const entries = { 'test/reads': { id: 'test/reads', folder, jobs: { kinds: { 'test.read': kind }, tools } } };
  const host = new JobTools({ entries, home: folder, now: () => 0, plant: undefined, triple: 'test', files: { read: () => ({}), save: () => undefined }, supervisor } as never);
  for (const t of tools) await host.runJobTool(t.tool, 'test.read', {}, {});
  expect(granted['named.mjs']!.read.sort()).toEqual(NAMED);
  expect(granted['named.mjs']!.cwd.startsWith(dir)).toBe(false);
  expect(granted['computed.mjs']).toEqual({ cwd: dir, read: [''] });
});

it('keeps a build when a file the tool doesn\'t count changes, and changes it with a counted import or data file', () => {
  const build = (entry: string) => buildOf(dir, entry, undefined, new Set(), readsOf(dir, entry));
  const before = { named: build('named.mjs'), alone: build('alone.mjs') };
  writeFileSync(join(dir, 'unnamed.txt'), 'second');
  expect({ named: build('named.mjs'), alone: build('alone.mjs') }).toEqual(before);
  writeFileSync(join(dir, 'table.json'), '{"changed":true}');
  expect(build('named.mjs')).not.toBe(before.named);
  expect(build('alone.mjs')).toBe(before.alone);
  const data = build('named.mjs');
  writeFileSync(join(dir, 'deep.mjs'), 'export const changed = true;\n');
  expect(build('named.mjs')).not.toBe(data);
  expect(build('alone.mjs')).toBe(before.alone);
});
