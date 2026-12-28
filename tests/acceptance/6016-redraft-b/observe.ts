import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const out = process.env.DEEP_6016_OBSERVED;

type Row = { kind: string; session_id: string | null; log_pos: number };

function rows(root: string): Row[] | string {
  try {
    const db = new DatabaseSync(join(root, 'ledger.db'), { readOnly: true });
    try {
      return db.prepare('SELECT kind, session_id, log_pos FROM events ORDER BY log_pos').all() as Row[];
    } finally {
      db.close();
    }
  } catch (e) {
    return `the record could not be read: ${String(e)}`;
  }
}

function note(entry: Record<string, unknown>): void {
  if (out) fs.appendFileSync(out, `${JSON.stringify(entry)}\n`);
}

if (out) {
  const roots = new Set<string>();
  const write = fs.writeFileSync;
  const remove = fs.rmSync;
  fs.writeFileSync = function (this: unknown, file: fs.PathOrFileDescriptor, ...rest: unknown[]) {
    if (typeof file === 'string' && basename(file) === 'spool.jsonl' && basename(dirname(file)) === 'spool') {
      const root = dirname(dirname(file));
      roots.add(root);
      note({ at: 'spool', root, rows: rows(root) });
    }
    return (write as (...args: unknown[]) => void).call(this, file, ...rest);
  } as typeof fs.writeFileSync;
  fs.rmSync = function (this: unknown, path: fs.PathLike, ...rest: unknown[]) {
    const root = typeof path === 'string' ? join(path, '.deepbuild') : undefined;
    if (root && roots.has(root)) note({ at: 'end', root, rows: rows(root) });
    return (remove as (...args: unknown[]) => void).call(this, path, ...rest);
  } as typeof fs.rmSync;
  syncBuiltinESMExports();
  note({ at: 'ready' });
}
