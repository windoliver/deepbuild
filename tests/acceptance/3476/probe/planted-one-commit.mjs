import { inOneCommit, markWhole, newestCopies, openIndexWriter, putRows } from './index-rows.mjs';

export async function refresh({ record, ledgerPath, foldText }) {
  const db = openIndexWriter(ledgerPath);
  try {
    for (const { id, transcript } of newestCopies(db)) {
      const folded = ((await record.transcript(id)) ?? []).map((m) => foldText(m.text));
      inOneCommit(db, () => {
        putRows(db, id, folded, 0);
        markWhole(db, id, transcript);
      });
    }
  } finally {
    db.close();
  }
}
