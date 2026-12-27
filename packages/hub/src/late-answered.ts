import type { HookMeta } from './wire.js';

export async function lateAnswered(
  raw: (sql: string, params?: readonly (string | number | null)[]) => Promise<unknown[]>,
  appendReading: (session: string, agent: string, reading: string) => Promise<unknown>,
  meta: HookMeta,
  matched: string[],
): Promise<void> {
  const reading = `deep-hook let ${meta.event} ${meta.id} through as late, after the hub's answer missed its deadline; `
    + (matched.length ? `it matched ${matched.join(', ')}` : 'it matched no guard entry');
  const known = await raw(`SELECT 1 FROM events WHERE session_id = ? AND log_pos > COALESCE((SELECT log_pos FROM events WHERE id = ?), 0)
      AND kind = 'session.reading' AND instr(json_extract(data, '$.reading'), ?) > 0 LIMIT 1`, [meta.session, meta.id, meta.id]);
  if (known.length) return;
  await appendReading(meta.session, meta.agent, reading);
}
