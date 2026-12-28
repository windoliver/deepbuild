import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord } from '../../../packages/record/src/index.ts';
import type { Event, RecordStore, Row } from '../../../packages/record/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { Asks, AsksPlant } from '../../../packages/asks/src/index.ts';
import { hook, isObj, makeClock, seqAt, SETTINGS, T0, ulid, USAGE, type Continued, type StopInput } from '../85/helpers.ts';

export const API_HOST = 'api.anthropic.com:443';

export interface NetworkTry { host: string; reached: boolean; at: number }

export interface OfflineWorld {
  asks: Asks;
  record: RecordStore;
  start(session: string): Promise<void>;
  stop(session: string, input: StopInput): Promise<string>;
  tried(reached: boolean, at: number, host?: string): void;
  at(ms: number): Promise<void>;
  events(kind: string): Promise<Event[]>;
  continued(session?: string): Promise<Continued[]>;
  sessionRow(session: string): Promise<Row | undefined>;
  close(): Promise<void>;
}

export async function openOfflineWorld(plant?: AsksPlant): Promise<OfflineWorld> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-85-offline-'));
  const home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), `${JSON.stringify(SETTINGS, null, 2)}\n`);
  const clock = makeClock(T0);
  const tries: NetworkTry[] = [];
  const turns = new Map<string, number>();
  const record = await openRecord({ path: join(dir, 'record.db'), now: clock.now });
  const asks = await openAsks({
    record, now: clock.now, deliver: () => undefined, home,
    network: { read: () => tries.shift() ?? null },
    ...(plant ? { plant } : {}),
  });
  const events = async (kind: string): Promise<Event[]> => {
    const all: Event[] = [];
    for (let after = 0; ;) {
      const page = await record.read({ after, limit: 1000 });
      all.push(...page);
      if (page.length < 1000) break;
      after = page[page.length - 1]!.log_pos;
    }
    return all.filter((e) => e.kind === kind);
  };
  return {
    asks, record, events,
    start: async (session) => {
      await record.append(hook(session), { v: 1, id: ulid(clock.now()), kind: 'session.start', ts: clock.now(), seq: seqAt(clock.now()), data: { agent: 'claude-code', worktree: join(dir, 'no-repo'), branch: 'main', thread: `T${session}` } });
    },
    stop: async (session, input) => {
      const at = input.at ?? clock.now();
      const id = ulid(at);
      const turn = (turns.get(session) ?? 0) + 1;
      turns.set(session, turn);
      await record.append(hook(session), { v: 4, id, kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: seqAt(at), data: {
        turn, did_work: false, claim: false, cause: input.cause, usage: USAGE, outcome: input.outcome ?? 'failed',
        ...(input.signature === undefined ? {} : { signature: input.signature }),
        ...(input.owner === undefined ? {} : { owner: input.owner }),
      } });
      return id;
    },
    tried: (reached, at, host = API_HOST) => { tries.push({ host, reached, at }); },
    at: async (ms) => { clock.set(ms); await asks.tick(); },
    continued: async (session) => (await events('session.continued'))
      .map((e) => {
        const d = isObj(e.data) ? e.data : {};
        return { id: e.id, session: String(e.subject ?? '').replace(/^session:/, ''), stop: String(d.stop ?? ''), because: String(d.because ?? ''), task: typeof d.task === 'string' ? d.task : null, ts: e.ts };
      })
      .filter((c) => session === undefined || c.session === session),
    sessionRow: async (session) => (await record.table('sessions')).rows.find((r) => r.id === session),
    close: async () => { await record.close().catch(() => undefined); rmSync(dir, { recursive: true, force: true }); },
  };
}

export async function failureOf(run: () => Promise<void>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return 'the wrong program passed every assertion';
}
