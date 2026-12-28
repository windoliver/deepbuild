import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRecord } from '../../packages/record/src/index.ts';
import { cleanup, control, DAY, health, installedRoot, makeHome, sleep, startHub, stopHub, ulid } from '../acceptance/16/helpers.ts';

afterEach(cleanup, 60_000);

const helpers = (pid: number): number => execFileSync('ps', ['-axo', 'ppid=,command='], { encoding: 'utf8' }).split('\n')
  .map((row) => row.trim().split(/\s+/)).filter(([ppid, command]) => Number(ppid) === pid && command?.endsWith('/deep-evidence')).length;
const threads = (pid: number): number => process.platform === 'darwin'
  ? execFileSync('ps', ['-M', '-p', String(pid)], { encoding: 'utf8' }).trim().split('\n').length - 1
  : Number(execFileSync('ps', ['-o', 'nlwp=', '-p', String(pid)], { encoding: 'utf8' }).trim());

describe('measurement only, not an acceptance test: the hub resident size at idle on #16 AC12\'s seeded home, Linux', () => {
  it('records the hub rss, threads and scrub helpers after the start, as AC12 waits', async () => {
    const home = makeHome();
    await seedHistory(installedRoot(home), 30);
    const hub = await startHub({ home }, 120_000);
    const cli = await control(hub);
    expect((await health(cli)).pid).toBe(hub.pid);
    cli.close();
    console.log(`IDLE at-ready ${JSON.stringify({ helpers: helpers(hub.pid), threads: threads(hub.pid) })}`);
    await sleep(15_000);
    const rss: number[] = [];
    for (let i = 0; i < 5; i++) {
      await sleep(20_000);
      rss.push(Math.round(Number(execFileSync('ps', ['-o', 'rss=', '-p', String(hub.pid)], { encoding: 'utf8' }).trim()) * 1024 / 1e5) / 10);
    }
    console.log(`IDLE ${JSON.stringify({ rssMB: rss, helpers: helpers(hub.pid), threads: threads(hub.pid) })}`);
    await stopHub(hub);
    expect(rss.length).toBe(5);
  }, 600_000);
});

async function seedHistory(root: string, days: number): Promise<void> {
  const end = Date.now() - 60_000;
  let now = end - days * DAY;
  const record = await openRecord({ path: join(root, 'ledger.db'), now: () => now });
  const conn = (session: string) => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
  let n = 0;
  const seq = (ms: number) => (BigInt(ms) * 1_000_000n + BigInt(++n % 1_000_000)).toString();
  for (let d = 0; d < days; d++) {
    const dayStart = end - (days - d) * DAY;
    for (let s = 0; s < 20; s++) {
      const session = `${ulid(dayStart)}`;
      let at = dayStart + s * 600_000;
      now = at;
      const pending: Promise<unknown>[] = [];
      pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'session.start', ts: at, data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: session } }));
      for (let t = 0; t < 10; t++) {
        at += 1000;
        pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'user.ask', ts: at, seq: seq(at), data: { msg: t, text: 'run the tests and fix what fails', tasks: [], from: 'person' } }));
        for (let k = 0; k < 13; k++) {
          at += 1000;
          const kind = k % 2 === 0 ? 'tool.before' : 'tool.after';
          pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind, ts: at, seq: seq(at), data: { kind: 'shell', paths: [], command: `npm test -- src/${k}.test.ts` } }));
        }
        at += 1000;
        pending.push(record.append(conn(session), { v: 1, id: ulid(at), kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: seq(at), data: { turn: t + 1, did_work: true } }));
      }
      await Promise.all(pending);
    }
  }
  await record.close();
}
