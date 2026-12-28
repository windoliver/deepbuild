import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { KEPT_FOR_MS, noteReceipt, sweep, writing, type RecordReader } from '../game-project/sweep.ts';

const own = process.env['HOME'];
let home = '';
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), 'deepbuild-sweep-'));
  process.env['HOME'] = home;
  if (homedir() !== home) throw Error('BLOCKED: HOME doesn\'t reach os.homedir() in this worker');
});
afterAll(() => {
  process.env['HOME'] = own;
  rmSync(home, { recursive: true, force: true });
});

const builds = (): string => join(home, '.deepbuild', 'builds');
const hex = (c: string): string => c.repeat(64);
const PAST = Date.now() - KEPT_FOR_MS - 86_400_000;

let n = 0;
type Event = Awaited<ReturnType<RecordReader['query']>>[number];
const events: Event[] = [];
const append = (kind: string, data: Record<string, unknown>): string => {
  const id = `01J${String(++n).padStart(23, '0')}`;
  events.push({ id, kind, data });
  return id;
};
const record: RecordReader = { query: async ({ kinds }) => events.filter((e) => kinds.includes(e.kind)) };

async function delivered(c: string, project: string, mtime = PAST): Promise<string> {
  mkdirSync(builds(), { recursive: true });
  writeFileSync(join(builds(), `${hex(c)}.pck`), c);
  utimesSync(join(builds(), `${hex(c)}.pck`), new Date(mtime), new Date(mtime));
  const line = JSON.stringify({ project, package: { sha256: hex(c), bytes: 1 } });
  await noteReceipt(line, { project, package: hex(c) });
  return line;
}
const sha = async (line: string): Promise<string> => (await import('node:crypto')).createHash('sha256').update(`${line}\n`).digest('hex');
async function claim(task: string, attempt: number, line: string): Promise<string> {
  const id = append('claim.made', { task_ref: task, attempt });
  append('run.started', { run: `run:${id}`, claim: `claim:${id}` });
  append('run.finished', { run: `run:${id}`, outcome: 'passed', evidence: [await sha(line)] });
  return `claim:${id}`;
}

it('keeps the current unlanded attempts\' packages, each project\'s last build on main, young and written packages, and removes the rest past their age', async () => {
  await claim('task:a', 1, await delivered('a', 'crates'));
  await claim('task:a', 2, await delivered('b', 'crates'));
  append('landing.made', { step: 'landed', claim: await claim('task:c', 1, await delivered('c', 'crates')) });
  append('landing.made', { step: 'landed', claim: await claim('task:d', 1, await delivered('d', 'crates')) });
  append('landing.made', { step: 'landed', claim: await claim('task:e', 1, await delivered('e', 'barrels')) });
  await delivered('f', 'crates', Date.now());
  await delivered('g', 'crates');
  writeFileSync(join(builds(), 'arriving.pck'), 'w');
  utimesSync(join(builds(), 'arriving.pck'), new Date(PAST), new Date(PAST));
  writing.add('arriving.pck');

  await sweep(record, Date.now());
  writing.delete('arriving.pck');

  expect(readdirSync(builds()).sort()).toEqual(['arriving.pck', ...['b', 'd', 'e', 'f'].map((c) => `${hex(c)}.pck`)].sort());
  expect(readdirSync(join(home, '.deepbuild', 'game-project', 'receipts')).length, 'a removed package\'s receipt entry goes with it').toBe(4);
  expect(existsSync(join(builds(), `${hex('a')}.pck`)), 'a replaced attempt\'s package').toBe(false);
});
