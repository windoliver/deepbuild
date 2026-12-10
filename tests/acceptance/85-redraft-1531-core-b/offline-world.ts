import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openRecord } from '../../../packages/record/src/index.ts';
import type { Event, RecordStore } from '../../../packages/record/src/index.ts';
import { openAsks } from '../../../packages/asks/src/index.ts';
import type { Asks, AsksPlant } from '../../../packages/asks/src/index.ts';
import { withDeclared } from '../declared.ts';
import { hook, isObj, makeClock, seqAt, SETTINGS, T0, ulid, USAGE, type Clock, type Obj, type StopInput } from '../85/helpers.ts';

export const API_HOST = 'api.anthropic.com';

export interface NetworkTry { host: string; reached: boolean; at: number }
export interface Resumed { session: string; stop: string; because: string; task: string | null; ts: number }

export interface OfflineWorld {
  clock: Clock;
  record: RecordStore;
  asks: Asks;
  start(session: string): Promise<void>;
  stop(session: string, input: StopInput): Promise<string>;
  tryApiHost(reached: boolean, at: number): void;
  at(ms: number): Promise<void>;
  events(kind: string): Promise<Event[]>;
  resumed(session?: string): Promise<Resumed[]>;
  rowCause(session: string): Promise<unknown>;
}

export async function inOfflineWorld(plant: AsksPlant | undefined, run: (w: OfflineWorld) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'deep-85-offline-'));
  const home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), `${JSON.stringify(SETTINGS, null, 2)}\n`);
  const clock = makeClock(T0);
  const tries: NetworkTry[] = [];
  const turns = new Map<string, number>();
  const record = await openRecord({ path: join(dir, 'record.db'), now: clock.now });
  try {
    const asks = withDeclared(await openAsks({
      record, now: clock.now, deliver: () => undefined, home,
      network: { read: () => tries.shift() ?? null },
      ...(plant ? { plant } : {}),
    }));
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
    const w: OfflineWorld = {
      clock, record, asks,
      start: async (session) => {
        await record.append(hook(session), { v: 1, id: ulid(clock.now()), kind: 'session.start', ts: clock.now(), seq: seqAt(clock.now()), data: { agent: 'claude-code', worktree: join(dir, 'no-repo'), branch: 'main', thread: `T-${session}` } });
      },
      stop: async (session, input) => {
        const at = input.at ?? clock.now();
        const id = ulid(at);
        const turn = (turns.get(session) ?? 0) + 1;
        turns.set(session, turn);
        const data: Obj = {
          turn, did_work: input.did_work ?? false, claim: input.claim ?? false, cause: input.cause, usage: USAGE, outcome: input.outcome ?? 'failed',
          ...(input.signature === undefined ? {} : { signature: input.signature }),
          ...(input.owner === undefined ? {} : { owner: input.owner }),
        };
        await record.append(hook(session), { v: 4, id, kind: 'agent.stop', subject: `session:${session}`, ts: at, seq: seqAt(at), data });
        return id;
      },
      tryApiHost: (reached, at) => { tries.push({ host: API_HOST, reached, at }); },
      at: async (ms) => { clock.set(ms); await asks.tick(); },
      events,
      resumed: async (session) => (await events('session.continued'))
        .map((e) => {
          const d = isObj(e.data) ? e.data : {};
          return { session: String(e.subject ?? '').replace(/^session:/, ''), stop: String(d.stop ?? ''), because: String(d.because ?? ''), task: typeof d.task === 'string' ? d.task : null, ts: e.ts };
        })
        .filter((c) => session === undefined || c.session === session),
      rowCause: async (session) => (await record.table('sessions')).rows.find((r) => r.id === session)?.cause,
    };
    await run(w);
  } finally {
    await record.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}
