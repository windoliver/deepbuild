import { linkSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

function toolThat(leave: (out: string) => void, answer: unknown): JobTools {
  const supervisor = {
    start: async (run: { input: Buffer; output: { stdout(chunk: Buffer): void } }) => {
      leave((JSON.parse(run.input.toString('utf8')) as { out: string }).out);
      run.output.stdout(Buffer.from(JSON.stringify(answer)));
      return { status: 'started' };
    },
    wait: async () => ({ code: 0 }), cleanup: async () => undefined, signal: async () => undefined,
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
