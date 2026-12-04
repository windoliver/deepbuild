import { join } from 'node:path';
import type { RecordStore } from '@deepbuild/record';
import { readJson } from './claude-settings.js';
import { callOf, effectEntries, isObj, type Obj } from './hub-shared.js';

export async function deniedBefore(record: Pick<RecordStore, 'raw'>, bootAt: number, dir: string, session: string, call: string): Promise<{ guard: string; label: string } | undefined> {
  const [row] = (await record.raw(`SELECT ts, data FROM events WHERE session_id = ? AND kind = 'tool.before' AND json_extract(data, '$.call') = ? ORDER BY log_pos DESC LIMIT 1`, [session, call])) as { ts: number; data: string | Obj }[];
  if (!row || row.ts >= bootAt) return undefined;
  const d = (typeof row.data === 'string' ? JSON.parse(row.data) : row.data) as Obj;
  const rules = readJson(join(dir, 'rules.json'));
  const entries = isObj(rules) && isObj(rules.entries) ? rules.entries : {};
  const blocks = (Array.isArray(d.matched) ? d.matched.map(String) : []).filter((n) => { const e = entries[n]; return isObj(e) && e.mode === 'block' && !/^effect:(dependency|cloud-resource|unknown-reach-delete|unrestorable-delete|discard-edits|drop-stash|force-push)$/.test(String(e.match)); });
  return blocks.length ? { guard: blocks.join(', ').slice(0, 2000), label: callOf(d, effectEntries(dir)).label.slice(0, 2000) } : undefined;
}
