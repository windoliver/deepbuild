import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type TestContext } from 'vitest';
import { CLI, ID, MINUTE, NODE, REPO, SECOND, alive, cleanEnv, endPid, holdPid, machine, mb, median, needBuilt, ownPeak, reader, sleep, tempFolder, ulidAt, unfitForBudgets } from './helpers.ts';

const FOOTPRINT_LIMIT = 82_000_000;
const PEAK_LIMIT = 96_000_000;
const RUNS = 5;
const AFTER_READY_MS = 15 * SECOND;
const DAY = 86_400_000;

interface Appender { append(connection: object, input: object): Promise<unknown>; close(): Promise<void> }
const { openRecord } = (await import(pathToFileURL(join(REPO, 'packages/record/dist/index.js')).href)) as { openRecord(options: { path: string; now: () => number }): Promise<Appender> };

async function seedThirtyDays(root: string): Promise<number> {
  const end = Date.now() - MINUTE;
  let now = end - 30 * DAY;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const by = (session: string) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  let n = 0;
  let events = 0;
  const seq = (ms: number) => (BigInt(ms) * 1_000_000n + BigInt(++n % 1_000_000)).toString();
  for (let d = 0; d < 30; d++) {
    const dayStart = end - (30 - d) * DAY;
    for (let s = 0; s < 20; s++) {
      const session = ulidAt(dayStart);
      let at = dayStart + s * 600_000;
      now = at;
      const pending: Promise<unknown>[] = [];
      pending.push(record.append(by(session), { v: 1, id: ulidAt(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: session } }));
      for (let t = 0; t < 10; t++) {
        at += 1000;
        pending.push(record.append(by(session), { v: 1, id: ulidAt(at), kind: 'user.ask', ts: at, seq: seq(at), data: { msg: t, text: 'run the tests and fix what fails', tasks: [], from: 'person' } }));
        for (let k = 0; k < 13; k++) {
          at += 1000;
          pending.push(record.append(by(session), { v: 1, id: ulidAt(at), kind: k % 2 === 0 ? 'tool.before' : 'tool.after', ts: at, seq: seq(at), data: { kind: 'shell', paths: [], command: `npm test -- src/${k}.test.ts` } }));
        }
        at += 1000;
        pending.push(record.append(by(session), { v: 1, id: ulidAt(at), kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: seq(at), data: { turn: t + 1, did_work: true } }));
      }
      events += pending.length;
      await Promise.all(pending);
    }
  }
  await record.close();
  return events;
}

interface Start { pid: number | null; footprint: number | null; peak: number | null; said: string }

async function startOnMonth(template: string): Promise<Start> {
  const dir = tempFolder();
  const home = join(dir, 'h');
  const root = join(dir, 'r');
  mkdirSync(home);
  mkdirSync(root, { mode: 0o700 });
  writeFileSync(join(home, 'confirm'), 'confirmed');
  for (const name of readdirSync(template)) copyFileSync(join(template, name), join(root, name));
  const env = cleanEnv(home);
  const deep = (...args: string[]) => spawnSync(NODE, [CLI, 'hub', ...args, '--root', root], { cwd: home, env, encoding: 'utf8', timeout: 10 * MINUTE });
  const started = deep('start');
  if (started.status !== 0) return { pid: null, footprint: null, peak: null, said: `deep hub start exited ${started.status}: ${started.stderr}${started.stdout}` };
  const status = deep('status');
  const pid = Number((JSON.parse(status.stdout.trim().split('\n').at(-1) || '{}') as { pid?: number }).pid);
  if (!Number.isSafeInteger(pid) || pid <= 0) return { pid: null, footprint: null, peak: null, said: `deep hub status gave no pid: ${status.stdout}${status.stderr}` };
  holdPid(pid);
  await sleep(AFTER_READY_MS);
  const reading = reader.readSinceStart(pid);
  const footprint = reading.processes.find((process) => process.pid === pid)?.footprintBytes ?? null;
  const peak = ownPeak(reading, pid);
  deep('stop');
  for (let waited = 0; alive(pid) && waited < 30 * SECOND; waited += 250) await sleep(250);
  await endPid(pid);
  return { pid, footprint, peak, said: '' };
}

const shown = (s: Start, i: number) => `run ${i + 1}: hub ${s.pid ?? '?'} footprint ${mb(s.footprint)}, peak ${mb(s.peak)}${s.said ? ` (${s.said})` : ''}`;

test(`${ID.start} after a start on #16's 30-day record the hub's physical footprint is at most 82 MB and its peak at most 96 MB, at the median of five runs`, async (ctx: TestContext) => {
  needBuilt();
  const template = join(tempFolder(), 'month');
  mkdirSync(template);
  const events = await seedThirtyDays(template);
  const starts: Start[] = [];
  for (let i = 0; i < RUNS; i++) starts.push(await startOnMonth(template));
  console.log(`${ID.start} on ${machine()}, a record of ${events} events over 30 days, read ${AFTER_READY_MS / SECOND} s after deep hub start --root returned:\n${starts.map(shown).join('\n')}`);
  const problem = unfitForBudgets();
  if (problem) ctx.skip(`INCONCLUSIVE (a reading only: ${problem}): ${starts.map(shown).join('; ')}`);
  expect(starts.filter((s) => s.footprint === null || s.peak === null).map(shown), 'every start gives a footprint and a peak; a reading that cannot be taken is missing, never 0').toEqual([]);
  const footprint = median(starts.map((s) => s.footprint!));
  const peak = median(starts.map((s) => s.peak!));
  expect(footprint, `the hub's footprint at the median of five starts is ${mb(footprint)}, ${mb(footprint - FOOTPRINT_LIMIT)} over the limit of ${mb(FOOTPRINT_LIMIT)}: ${starts.map(shown).join('; ')}`).toBeLessThanOrEqual(FOOTPRINT_LIMIT);
  expect(peak, `the hub's peak footprint at the median of five starts is ${mb(peak)}, ${mb(peak - PEAK_LIMIT)} over the limit of ${mb(PEAK_LIMIT)}: ${starts.map(shown).join('; ')}`).toBeLessThanOrEqual(PEAK_LIMIT);
}, 60 * MINUTE);
