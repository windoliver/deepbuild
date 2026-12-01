import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openRecord, type Connection } from '../../../packages/record/src/index.ts';
import { ulid } from '../16/helpers.ts';
import { blocked, cleanup as cleanup2018, letters, MIN, REPO, rowOf, seedRecord, statusRows } from '../2018/helpers.ts';

export const TAG = '#1456.f70bc414';

export interface OldSession {
  name: string;
  what: string;
  readings: readonly string[];
  mergeBase: 'stuck' | 'working' | 'finished';
}

export const OLD_SESSIONS: readonly OldSession[] = [
  {
    name: 'hooks-cant-run',
    what: "its hooks can't run, so its holds are watch-only",
    readings: ["BLOCKED: hooks can't run, so this session's holds and every block but the floor are watch-only: DeepBuild's PreToolUse hook entry in /etc/deepbuild-fixture/settings.json runs /opt/deepbuild-fixture/deep-hook, which is missing. Run `deep setup` to point them at a deep-hook that runs."],
    mergeBase: 'stuck',
  },
  {
    name: 'hooks-run-again',
    what: "its hooks couldn't run, then could again",
    readings: [
      "BLOCKED: hooks can't run, so this session's holds and every block but the floor are watch-only: DeepBuild's PreToolUse hook entry in /etc/deepbuild-fixture/settings.json runs /opt/deepbuild-fixture/deep-hook, which is missing. Run `deep setup` to point them at a deep-hook that runs.",
      "Hooks can run again: this session's gates hold again.",
    ],
    mergeBase: 'finished',
  },
  {
    name: 'monitor-waiting',
    what: 'its turn stopped waiting on its monitor',
    readings: ['Waiting on its monitor `npm run watch`: each event wakes it, and its stop is judged once the watch ends.'],
    mergeBase: 'working',
  },
  {
    name: 'monitor-ended',
    what: 'its turn stopped waiting on its monitor, which then ended',
    readings: [
      'Waiting on its monitor `npm run watch`: each event wakes it, and its stop is judged once the watch ends.',
      'Its monitor `npm run watch` ended: the watch stopped.',
    ],
    mergeBase: 'finished',
  },
  {
    name: 'interrupted',
    what: 'you interrupted its turn',
    readings: ['Interrupt: you interrupted this turn'],
    mergeBase: 'finished',
  },
];

function needCli(): void {
  if (!existsSync(join(REPO, 'packages/cli/dist/main.js'))) blocked('no built CLI at packages/cli/dist/main.js; run npm run build --workspaces first');
}

export interface OldRecord { home: string; root: string; ids: Record<string, string> }

export async function writeRecordBeforeCodes(): Promise<OldRecord> {
  needCli();
  const ids: Record<string, string> = {};
  const made = await seedRecord({
    repos: ['shop'],
    seed: async (s, at) => {
      for (const [i, o] of OLD_SESSIONS.entries()) {
        const begun = at - 50 * MIN + i * 1000;
        ids[o.name] = (await s.start(o.name, 'shop', begun)).id;
        await s.prompt(o.name, `Work on ${o.name}`, begun + 10_000);
        await s.stop(o.name, at - 40 * MIN + i * 1000, false);
      }
    },
  });
  const record = await openRecord({ path: join(made.root, 'ledger.db'), now: () => made.at });
  try {
    for (const [i, o] of OLD_SESSIONS.entries()) {
      for (const [j, reading] of o.readings.entries()) {
        const ts = made.at - 30 * MIN + j * 10 * MIN + i * 1000;
        const id = ids[o.name] ?? blocked(`the seeded record has no session ${o.name}`);
        const conn = { writer: 'core', actor: 'you', scope: 'you', session: id, project: 'shop' } as unknown as Connection;
        await record.append(conn, { v: 1, id: ulid(ts), kind: 'session.reading', ts, subject: `session:${letters(id)}`, data: { reading } });
      }
    }
    const kept = (await record.read({ after: 0, limit: 100_000, kinds: ['session.reading'] })).filter((e) => Object.values(ids).includes(e.session ?? ''));
    const written = OLD_SESSIONS.reduce((n, o) => n + o.readings.length, 0);
    if (kept.length !== written || kept.some((e) => e.v !== 1 || 'code' in (e.data as Record<string, unknown>))) blocked(`the record must hold the ${written} readings as session.reading@1, words with no code; it holds ${JSON.stringify(kept.map((e) => ({ v: e.v, data: e.data })))}`);
  } finally {
    await record.close();
  }
  return { home: made.home, root: made.root, ids };
}

export async function replayedStates(old: OldRecord): Promise<Record<string, string | undefined>> {
  const record = await openRecord({ path: join(old.root, 'ledger.db'), now: () => Date.now() });
  try { await record.rebuild(); } finally { await record.close(); }
  const { rows } = await statusRows({ home: old.home }, { down: true });
  return Object.fromEntries(OLD_SESSIONS.map((o) => [o.name, rowOf(rows, old.ids[o.name]!)?.word]));
}

export const cleanup = cleanup2018;
