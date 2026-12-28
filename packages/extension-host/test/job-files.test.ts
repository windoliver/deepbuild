import { linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { JobTools } from '../src/jobs.js';

const folder = mkdtempSync(join(tmpdir(), 'job-files-'));
mkdirSync(join(folder, 'tool'));
writeFileSync(join(folder, 'tool', 'run.mjs'), '');
const secret = join(folder, 'secret.txt');
writeFileSync(secret, 'not the tool\'s to read');
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const KIND = { schema: { params: {}, inputs: {} }, outputs: { a: {}, b: {} }, key: ['tool', 'params', 'inputs'], output_checks: [], qualification: { fixtures: [] } };
const TOOL = { tool: 'writes@1.0.0', params: {}, run: { dir: 'tool', entry: 'run.mjs' }, qualification: {} };

function toolThat(leave: (out: string) => void, answer: unknown, cleaned: 'clean' | 'unfinished' = 'clean'): JobTools {
  const supervisor = {
    start: async (run: { input: Buffer; output: { stdout(chunk: Buffer): void } }) => {
      leave((JSON.parse(run.input.toString('utf8')) as { out: string }).out);
      run.output.stdout(Buffer.from(JSON.stringify(answer)));
      return { status: 'started' };
    },
    wait: async () => ({ code: 0 }), cleanup: async () => ({ run: '', outcome: cleaned, left: cleaned === 'clean' ? [] : ['pid:4242'], stopped: [] }), signal: async () => undefined,
  };
  const entries = { 'test/writes': { id: 'test/writes', folder, jobs: { kinds: { 'test.write': KIND }, tools: [{ kind: 'test.write', tool: TOOL.tool, build: null, descriptor: TOOL }] } } };
  return new JobTools({ entries, home: folder, now: () => 0, plant: undefined, triple: 'test', files: { read: () => ({}), save: () => undefined }, supervisor } as never);
}
const text = (outputs: Record<string, Uint8Array>): Record<string, string> => Object.fromEntries(Object.entries(outputs).map(([n, b]) => [n, Buffer.from(b).toString('utf8')]));

it('takes each file a tool names in {files} as the output of that name, beside its {outputs}, and removes the folder after', async () => {
  const leave = (out: string): void => { writeFileSync(join(out, 'b'), 'from a file'); writeFileSync(join(out, 'scratch'), 'not named'); };
  const tools = toolThat(leave, { outputs: { a: Buffer.from('in base64').toString('base64') }, files: ['b'] });
  expect(text(await tools.runJobTool(TOOL.tool, 'test.write', {}, {}))).toEqual({ a: 'in base64', b: 'from a file' });
  expect(readdirSync(join(folder, 'jobs', 'out')), 'no run\'s folder is left').toEqual([]);
});

it('refuses a named file that is a link or outside the folder, naming it, so what it points to is never an output', async () => {
  const cases: [string, (out: string) => void][] = [['a', (out) => symlinkSync(secret, join(out, 'a'))], ['a', (out) => linkSync(secret, join(out, 'a'))], ['../../../secret.txt', () => undefined]];
  for (const [name, leave] of cases) {
    const tools = toolThat(leave, { files: [name] });
    await expect(tools.runJobTool(TOOL.tool, 'test.write', {}, {})).rejects.toThrow(`writes@1.0.0 named ${name} in {files}, which is no file of its own in its outputs' folder`);
  }
});

type Handed = { files?: Record<string, string>; remove?: () => void };
const byPath = (tools: JobTools, handed: Handed = {}): Promise<Record<string, Uint8Array>> =>
  tools.runJobTool(TOOL.tool, 'test.write', {}, {}, undefined, undefined, undefined, undefined, (files, remove) => Object.assign(handed, { files, remove }));
const left = (): string[][] => ['out', 'held'].map((f) => readdirSync(join(folder, 'jobs', f)));

it('hands the files a tool names to a caller that stores them by path, each moved out of the folder the tool writes, and removes both folders when told', async () => {
  let wrote = '';
  const handed: Handed = {};
  expect(await byPath(toolThat((out) => { wrote = out; writeFileSync(join(out, 'b'), 'from a file'); }, { outputs: { a: Buffer.from('in base64').toString('base64') }, files: ['b'] }), handed)).toEqual({ a: new Uint8Array(Buffer.from('in base64')) });
  expect(Object.keys(handed.files!)).toEqual(['b']);
  expect(handed.files!.b!.startsWith(join(folder, 'jobs', 'held'))).toBe(true);
  expect(readFileSync(handed.files!.b!, 'utf8')).toBe('from a file');
  expect(readdirSync(wrote)).toEqual([]);
  handed.remove!();
  expect(left()).toEqual([[], []]);
});

it('refuses a named file that is a link when its files are stored by path, handing over nothing and leaving no folder', async () => {
  for (const leave of [(out: string) => symlinkSync(secret, join(out, 'a')), (out: string) => linkSync(secret, join(out, 'a'))]) {
    const handed: Handed = {};
    await expect(byPath(toolThat(leave, { files: ['a'] }), handed)).rejects.toThrow("writes@1.0.0 named a in {files}, which is no file of its own in its outputs' folder");
    expect(handed).toEqual({});
    expect(left()).toEqual([[], []]);
  }
});

it('moves no file out of a folder a tool put in place of its outputs\' folder', async () => {
  const theirs = mkdtempSync(join(tmpdir(), 'job-files-theirs-'));
  writeFileSync(join(theirs, 'notes.txt'), 'not the tool\'s');
  const handed: Handed = {};
  const tools = toolThat((out) => { rmSync(out, { recursive: true }); symlinkSync(theirs, out); }, { files: ['notes.txt'] });
  await expect(byPath(tools, handed)).rejects.toThrow("writes@1.0.0 replaced its outputs' folder");
  expect(readdirSync(theirs)).toEqual(['notes.txt']);
  expect(handed).toEqual({});
  expect(left()).toEqual([[], []]);
});

it('refuses a name answered both in {outputs} and in {files} when its files are stored by path', async () => {
  const handed: Handed = {};
  const tools = toolThat((out) => writeFileSync(join(out, 'a'), 'from a file'), { outputs: { a: Buffer.from('in base64').toString('base64') }, files: ['a'] });
  await expect(byPath(tools, handed)).rejects.toThrow('writes@1.0.0 wrote a both as a file and in {outputs}');
  expect(handed).toEqual({});
  expect(left()).toEqual([[], []]);
});

it('fails a run whose cleanup left a process when its files are stored by path, and reads them as before when they are not', async () => {
  const leave = (out: string): void => writeFileSync(join(out, 'b'), 'from a file');
  const handed: Handed = {};
  await expect(byPath(toolThat(leave, { files: ['b'] }, 'unfinished'), handed)).rejects.toThrow("writes@1.0.0's run wasn't cleaned up (pid:4242), so a process of it may still write its files");
  expect(handed).toEqual({});
  expect(left()).toEqual([[], []]);
  expect(text(await toolThat(leave, { files: ['b'] }, 'unfinished').runJobTool(TOOL.tool, 'test.write', {}, {}))).toEqual({ b: 'from a file' });
});
