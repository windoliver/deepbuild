import Database from 'better-sqlite3';

export async function refresh({ record, store, ledgerPath }) {
  const db = new Database(ledgerPath, { readonly: true });
  const copies = db.prepare('SELECT transcript FROM sessions WHERE transcript IS NOT NULL ORDER BY id').pluck().all();
  db.close();
  for (const sha of copies) for await (const piece of store.chunks(sha)) void piece;
  await record.indexTranscripts();
}
