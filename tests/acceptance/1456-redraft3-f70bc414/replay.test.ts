import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { fixtures } from '../../../packages/contracts/src/index.ts';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import { sessionStates } from '../../../packages/hub/src/status.ts';

const TAG = '#1456.f70bc414';
const T0 = Date.UTC(2026, 9, 20, 9, 0, 0);
const MIN = 60_000;

type Data = Record<string, unknown>;
type Step = { hook: 'prompt' | 'stop' } | { reading: string };

interface Fixture { key: string; id: string; steps: Step[]; mergeBase: string }

const CANT_RUN = "BLOCKED: hooks can't run, so this session's holds and every block but the floor are watch-only: ~/.deepbuild/bin/deep-hook is not executable. Run `deep setup` to point them at a deep-hook that runs.";
const CAN_RUN = "Hooks can run again: this session's gates hold again.";
const WAITING = 'Waiting on its monitor `npm run watch`: each event wakes it, and its stop is judged once the watch ends.';
const MONITOR_ENDED = 'Its monitor `npm run watch` ended: the watched command exited 0.';
const INTERRUPT = 'Interrupt: you interrupted this turn.';
const WATCH_ONLY = "This session's holds are watch-only: its Codex version is past the facts DeepBuild has for it.";
const DENIED = 'DeepBuild denied `git push --force` and it ran anyway: the agent ran it outside the hook.';
const PLAIN = (fixtures('session.reading@1')[0] as { data: { reading: string } }).data.reading;

const FIXTURES: readonly Fixture[] = [
  { key: 'hooks-cant-run', id: '1456f70b-0001-4000-8000-000000000001', steps: [{ hook: 'prompt' }, { reading: CANT_RUN }], mergeBase: 'stuck' },
  { key: 'hooks-run-again', id: '1456f70b-0002-4000-8000-000000000002', steps: [{ hook: 'prompt' }, { reading: CANT_RUN }, { hook: 'stop' }, { reading: CAN_RUN }], mergeBase: 'finished' },
  { key: 'monitor-waiting', id: '1456f70b-0003-4000-8000-000000000003', steps: [{ hook: 'prompt' }, { hook: 'stop' }, { reading: WAITING }], mergeBase: 'working' },
  { key: 'monitor-ended', id: '1456f70b-0004-4000-8000-000000000004', steps: [{ hook: 'prompt' }, { hook: 'stop' }, { reading: WAITING }, { reading: MONITOR_ENDED }], mergeBase: 'finished' },
  { key: 'interrupted', id: '1456f70b-0005-4000-8000-000000000005', steps: [{ hook: 'prompt' }, { hook: 'stop' }, { reading: INTERRUPT }], mergeBase: 'finished' },
  { key: 'watch-only', id: '1456f70b-0006-4000-8000-000000000006', steps: [{ hook: 'prompt' }, { reading: WATCH_ONLY }], mergeBase: 'working' },
  { key: 'denied-ran-anyway', id: '1456f70b-0007-4000-8000-000000000007', steps: [{ hook: 'prompt' }, { hook: 'stop' }, { reading: DENIED }], mergeBase: 'finished' },
  { key: 'plain-reading', id: '1456f70b-0008-4000-8000-000000000008', steps: [{ hook: 'prompt' }, { reading: PLAIN }], mergeBase: 'working' },
];

const made: string[] = [];
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

async function writeEarlierRecord(path: string): Promise<number> {
  let at = T0;
  let count = 0;
  const record = await openRecord({ path, now: () => at });
  const put = async (writer: 'hook' | 'core', session: string, kind: string, data: Data, subject?: string): Promise<void> => {
    at += 1000;
    const id = ulid(at, (++count).toString(16).padStart(20, '0'));
    await record.append({ writer, actor: 'you', scope: 'you', session }, { v: 1, id, kind, ts: at, ...(writer === 'hook' ? { seq: `${BigInt(at) * 1_000_000n}` } : {}), ...(subject ? { subject } : {}), data } as never);
  };
  try {
    for (const f of FIXTURES) {
      await put('hook', f.id, 'session.start', { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: f.id });
      let msg = 0;
      let turn = 0;
      for (const step of f.steps) {
        if ('reading' in step) await put('core', f.id, 'session.reading', { reading: step.reading });
        else if (step.hook === 'prompt') await put('hook', f.id, 'user.ask', { msg: ++msg, text: 'make the cart total take the discount off', tasks: [], from: 'person' });
        else await put('hook', f.id, 'agent.stop', { turn: ++turn, did_work: true }, `session:${letters(f.id)}`);
      }
    }
    return at;
  } finally {
    await record.close();
  }
}

async function replayedStates(path: string, now: number): Promise<{ states: Map<string, string>; coded: number; readings: number }> {
  const record = await openRecord({ path, now: () => now });
  try {
    await record.rebuild();
    const query = (sql: string, values?: readonly string[]): Promise<unknown[]> => record.raw(sql, values ?? []);
    const read = (await sessionStates(query, now)) as { id: string; state: string }[];
    const [kept] = (await record.raw("SELECT count(*) AS readings, sum(json_extract(data, '$.code') IS NOT NULL OR v <> 1) AS coded FROM events WHERE kind = 'session.reading'")) as { readings: number; coded: number | null }[];
    return { states: new Map(read.map((r) => [r.id, r.state])), coded: Number(kept?.coded ?? 0), readings: Number(kept?.readings ?? 0) };
  } finally {
    await record.close();
  }
}

it(`${TAG} a record written before reading codes, replayed, gives every session the state the merge base gave it`, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'da1456-f70b-'));
  made.push(dir);
  const path = join(dir, 'record.db');
  const last = await writeEarlierRecord(path);
  const { states, coded, readings } = await replayedStates(path, last + 5 * MIN);
  const written = FIXTURES.reduce((n, f) => n + f.steps.filter((s) => 'reading' in s).length, 0);
  if (readings !== written) blocked(`the record holds ${readings} session.reading events, not the ${written} the fixture wrote`);
  if (coded !== 0) blocked(`${coded} of the record's readings carry a code or a version past 1, so the record is not one written before the change`);
  const moved = FIXTURES.flatMap((f) => (states.get(f.id) === f.mergeBase ? [] : [`${f.key} (${f.id}): the merge base gives ${f.mergeBase}, the replay gives ${states.get(f.id) ?? 'no state'}`]));
  expect(moved, `sessions whose state moved on replay:\n${moved.join('\n')}`).toEqual([]);
});
