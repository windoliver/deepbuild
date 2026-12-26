export interface Stop { id: string; ts: number; looping: boolean; blocked: boolean; failed: string | undefined; resets: number | null }

interface Row { kind: string; log_pos: number; id: string; ts: number; outcome: string | null; cause: string; owner: string | null; loop: string | null; resets: number | null }

export async function turnEnded(raw: (query: string, params: readonly string[]) => Promise<unknown[]>, session: string, seen = Infinity): Promise<Stop | undefined> {
  const [row] = (await raw(`SELECT * FROM (SELECT kind, log_pos, id, ts, json_extract(data, '$.outcome') AS outcome, json_extract(data, '$.cause') AS cause, json_extract(data, '$.owner') AS owner, json_extract(data, '$.loop.state') AS loop, json_extract(data, '$.plan_resets') AS resets FROM events WHERE session_id = ? AND kind IN ('user.ask', 'tool.before', 'tool.after', 'agent.stop', 'session.continued')
    AND (kind <> 'agent.stop' OR json_extract(data, '$.child') IS NULL) ORDER BY log_pos DESC LIMIT 32) ORDER BY ts DESC, log_pos DESC LIMIT 1`, [session])) as Row[];
  if (row?.kind !== 'agent.stop' || row.log_pos > seen) return undefined;
  return { id: row.id, ts: row.ts, looping: row.loop === 'looping', blocked: row.owner === 'you' || row.cause === 'plan_window_spent', failed: row.outcome === 'failed' ? row.cause : undefined, resets: row.resets };
}
