import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { openRecord, ulid } from '../../../packages/record/src/index.ts';
import type { Connection, EventInput, RecordStore } from '../../../packages/record/src/index.ts';
import { sessionStates } from '../../../packages/hub/src/status.ts';

const TAG = '#1456.f70bc414';
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const MINUTE = 60_000;

interface OlderSession { id: string; name: string; readings: string[]; mergeBaseState: string }

const HOOKS_CANT_RUN = "BLOCKED: hooks can't run, so this session's holds and every block but the floor are watch-only: DeepBuild's Stop hook entry in ~/.claude/settings.json runs ~/bin/deep-hook, which is missing. Run `deep setup` to point them at a deep-hook that runs.";
const HOOKS_RUN_AGAIN = "Hooks can run again: this session's gates hold again.";
const MONITOR_WAITING = 'Waiting on its monitor `npm test`: each event wakes it, and its stop is judged once the watch ends.';
const MONITOR_ENDED = 'Its monitor `npm test` ended: it exited 0.';

const SESSIONS: readonly OlderSession[] = [
  { id: '1456f701-0000-4000-8000-000000000001', name: 'hooks that cannot run', readings: [HOOKS_CANT_RUN], mergeBaseState: 'stuck' },
  { id: '1456f701-0000-4000-8000-000000000002', name: 'hooks that run again', readings: [HOOKS_CANT_RUN, HOOKS_RUN_AGAIN], mergeBaseState: 'finished' },
  { id: '1456f701-0000-4000-8000-000000000003', name: 'waiting on its monitor', readings: [MONITOR_WAITING], mergeBaseState: 'working' },
  { id: '1456f701-0000-4000-8000-000000000004', name: 'its monitor ended', readings: [MONITOR_WAITING, MONITOR_ENDED], mergeBaseState: 'finished' },
  { id: '1456f701-0000-4000-8000-000000000005', name: 'a denied call that ran anyway', readings: ["DeepBuild denied `rm -rf build` (no-rm) and it ran anyway: this session's claims can't pass on its own checks."], mergeBaseState: 'finished' },
  { id: '1456f701-0000-4000-8000-000000000006', name: 'a turn you interrupted', readings: ['Interrupt: you interrupted this turn'], mergeBaseState: 'finished' },
  { id: '1456f701-0000-4000-8000-000000000007', name: 'a job folder', readings: ["works in the folder of DeepBuild's job run:01K74FKZVK8Q2X5R7M3N9P4T6W"], mergeBaseState: 'finished' },
  { id: '1456f701-0000-4000-8000-000000000008', name: 'no reading', readings: [], mergeBaseState: 'finished' },
];

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const hookOf = (session: string): Connection => ({ writer: 'hook', actor: 'you', scope: 'you', session, agent: 'claude-code' });
const coreOf = (session: string): Connection => ({ writer: 'core', actor: 'you', scope: 'you', session, agent: 'claude-code' });
const seqAt = (ts: number): string => (BigInt(ts) * 1_000_000n).toString();

async function writeOlderRecord(path: string): Promise<void> {
  const record = await openRecord({ path, now: () => NOW });
  try {
    for (const s of SESSIONS) {
      const started = NOW - 30 * MINUTE;
      const stopped = NOW - 20 * MINUTE;
      await record.append(hookOf(s.id), { v: 1, id: ulid(started), kind: 'session.start', ts: started, seq: seqAt(started), data: { agent: 'claude-code', worktree: '~/src/shop', branch: 'main', thread: s.id } } as EventInput);
      await record.append(hookOf(s.id), { v: 1, id: ulid(stopped), kind: 'agent.stop', subject: `session:${s.id.replaceAll('-', '')}`, ts: stopped, seq: seqAt(stopped), data: { turn: 1, did_work: true } } as EventInput);
      for (const [i, reading] of s.readings.entries()) {
        const at = NOW - (10 - i) * MINUTE;
        await record.append(coreOf(s.id), { v: 1, id: ulid(at), kind: 'session.reading', ts: at, data: { reading } } as EventInput);
      }
    }
    await record.sync();
  } finally {
    await record.close();
  }
}

async function replayedStates(record: RecordStore): Promise<Record<string, string>> {
  await record.rebuild();
  const read = await sessionStates((sql, values) => record.raw(sql, values ?? []), NOW);
  const states: Record<string, string> = {};
  for (const s of SESSIONS) states[s.name] = read.find((r) => r.id === s.id)?.state ?? 'no state';
  return states;
}

test(`${TAG} a record whose readings carry no code, replayed, gives each session the state the merge base gave it`, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'd1456r2-'));
  dirs.push(dir);
  const path = join(dir, 'record.db');
  await writeOlderRecord(path);
  const record = await openRecord({ path, now: () => NOW });
  try {
    const readings = (await record.raw("SELECT v, data FROM events WHERE kind = 'session.reading' ORDER BY log_pos")) as { v: number; data: string }[];
    expect(readings.length, `${TAG} the record holds every older reading`).toBe(SESSIONS.reduce((n, s) => n + s.readings.length, 0));
    expect(readings.filter((r) => r.v !== 1 || 'code' in (JSON.parse(r.data) as object)), `${TAG} every reading is as a record before the change wrote it: session.reading@1, words with no code`).toEqual([]);
    const states = await replayedStates(record);
    const moved = SESSIONS.filter((s) => states[s.name] !== s.mergeBaseState).map((s) => `${s.name} (${s.id}) reads ${states[s.name]}, where the merge base read ${s.mergeBaseState}`);
    expect(moved, `${TAG} replayed, no session's state moves from the merge base's`).toEqual([]);
    expect(states, `${TAG} the replayed record's states beside the merge base's`).toEqual(Object.fromEntries(SESSIONS.map((s) => [s.name, s.mergeBaseState])));
  } finally {
    await record.close();
  }
});
