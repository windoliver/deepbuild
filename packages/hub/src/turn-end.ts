import type { Raw } from './goal.js';

export const CONTINUE_MS = 10 * 60_000;
const OVERDUE_MS = 60_000;

export interface Stop { id: string; ts: number; looping: boolean; blocked: boolean; failed: string | undefined; due: number; resets: number | null }
interface Read { raw: Raw; now: () => number }

export const windowNotice = (e: string): string => `(${e}.writer = 'core' AND json_extract(${e}.data, '$.proves') LIKE 'plan_window_spent@%') IS TRUE`;

export async function turnEnded(o: Read, session: string, seen = Infinity): Promise<Stop | undefined> {
  const [row] = (await o.raw(`SELECT * FROM (SELECT kind, log_pos, id, ts, json_extract(data, '$.outcome') AS outcome, json_extract(data, '$.cause') AS cause, json_extract(data, '$.owner') AS owner, json_extract(data, '$.loop.state') AS loop, json_extract(data, '$.loop.due') AS due, json_extract(data, '$.plan_resets') AS resets FROM events WHERE session_id = ? AND kind IN ('user.ask', 'tool.before', 'tool.after', 'agent.stop', 'session.continued')
    AND (kind <> 'agent.stop' OR json_extract(data, '$.child') IS NULL) ORDER BY log_pos DESC LIMIT 32) ORDER BY ts DESC, log_pos DESC LIMIT 1`, [session])) as { kind: string; log_pos: number; id: string; ts: number; outcome: string | null; cause: string; owner: string | null; loop: string | null; due: number | null; resets: number | null }[];
  return row?.kind === 'agent.stop' && row.log_pos <= seen
    ? { id: row.id, ts: row.ts, looping: row.loop === 'looping', blocked: row.owner === 'you' || (row.cause === 'plan_window_spent' && o.now() < (row.resets ?? Infinity) + CONTINUE_MS), due: (row.loop === 'looping' && row.due) || 0, failed: row.outcome === 'failed' ? row.cause : undefined, resets: row.resets } : undefined;
}

export async function wakeAt(o: Read, session: string, stop: Stop): Promise<number> {
  const [last] = (await o.raw(`SELECT kind, json_extract(data, '$.due') AS due FROM events WHERE session_id = ? AND kind IN ('promise.set', 'promise.due', 'promise.woken', 'promise.blocked') ORDER BY log_pos DESC LIMIT 1`, [session])) as { kind: string; due: number | null }[];
  return Math.max(stop.due, last?.kind === 'promise.set' ? Number(last.due) : 0);
}

export async function wakes(o: Read, session: string, stop: Stop): Promise<boolean> {
  return (await wakeAt(o, session, stop)) + OVERDUE_MS > o.now();
}
