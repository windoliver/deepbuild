import type { Database as Db } from 'better-sqlite3';

export async function fromRecordFile<T>(ledger: string, read: (db: Db) => T | Promise<T>): Promise<T> {
  const { default: Database } = await import('better-sqlite3');
  const db = new Database(ledger, { readonly: true, fileMustExist: true });
  try { return await read(db); } finally { db.close(); }
}
