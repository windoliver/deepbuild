import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const OUT = process.env.DEEP_6016_SPOOL_SEEN;
const HOOK_KINDS = ['session.start', 'user.ask', 'tool.before', 'tool.after', 'agent.stop'];

function sessionOf(text: string): string | null {
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const id = (JSON.parse(line) as { payload?: { session_id?: unknown } }).payload?.session_id;
      if (typeof id === 'string') return id;
    } catch {
      continue;
    }
  }
  return null;
}

function seenAt(file: string, data: unknown): string {
  const text = typeof data === 'string' ? data : ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8') : '';
  const session = sessionOf(text);
  try {
    const db = new DatabaseSync(join(dirname(dirname(file)), 'ledger.db'), { readOnly: true });
    try {
      const rows = db.prepare(`SELECT kind FROM events WHERE session_id = ? AND kind IN (${HOOK_KINDS.map(() => '?').join(', ')}) ORDER BY log_pos`).all(session, ...HOOK_KINDS) as { kind: string }[];
      return JSON.stringify({ session, kinds: rows.map((r) => r.kind) });
    } finally {
      db.close();
    }
  } catch (e) {
    return JSON.stringify({ session, kinds: [], error: String(e) });
  }
}

if (OUT) {
  const write = fs.writeFileSync;
  const append = fs.appendFileSync;
  const spy = (file: fs.PathOrFileDescriptor, data: string | NodeJS.ArrayBufferView, options?: fs.WriteFileOptions): void => {
    if (typeof file === 'string' && basename(file) === 'spool.jsonl' && basename(dirname(file)) === 'spool') append(OUT, `${seenAt(file, data)}\n`);
    write(file, data, options);
  };
  (fs as unknown as { writeFileSync: typeof spy }).writeFileSync = spy;
  syncBuiltinESMExports();
}
