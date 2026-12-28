import { createRequire, syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const fs = createRequire(import.meta.url)('node:fs') as typeof import('node:fs');
const out = process.env.DEEP_6016_SPOOL_SEEN;
const HOOK_KINDS = ['session.start', 'user.ask', 'tool.before', 'tool.after', 'agent.stop'];
const SPOOL = join('spool', 'spool.jsonl');

const textOf = (data: unknown): string => typeof data === 'string' ? data : ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8') : '';

function recordAtSpoolWrite(path: unknown, data: unknown): void {
  if (!out || typeof path !== 'string' || !path.endsWith(SPOOL)) return;
  let seen: { session?: string; kinds?: string[]; error?: string };
  try {
    const session = (JSON.parse(textOf(data).split('\n')[0] ?? '') as { payload?: { session_id?: string } }).payload?.session_id ?? '';
    const db = new DatabaseSync(join(dirname(dirname(path)), 'ledger.db'), { readOnly: true });
    try {
      const rows = db.prepare('SELECT kind FROM events WHERE session_id = ? ORDER BY log_pos').all(session) as { kind: string }[];
      seen = { session, kinds: rows.map((row) => row.kind).filter((kind) => HOOK_KINDS.includes(kind)) };
    } finally {
      db.close();
    }
  } catch (error) {
    seen = { error: String(error) };
  }
  append(out, `${JSON.stringify(seen)}\n`);
}

const write = fs.writeFileSync;
const append = fs.appendFileSync;
fs.writeFileSync = ((path: import('node:fs').PathOrFileDescriptor, data: string | NodeJS.ArrayBufferView, options?: import('node:fs').WriteFileOptions) => {
  recordAtSpoolWrite(path, data);
  return write(path, data, options);
}) as typeof fs.writeFileSync;
fs.appendFileSync = ((path: import('node:fs').PathOrFileDescriptor, data: string | Uint8Array, options?: import('node:fs').WriteFileOptions) => {
  recordAtSpoolWrite(path, data);
  return append(path, data, options);
}) as typeof fs.appendFileSync;
syncBuiltinESMExports();
