import type { Event, RecordStore } from './index.js';

export async function readSince(record: RecordStore, cursor: number, kinds: readonly string[], each: (event: Event) => void, of?: readonly { kinds: readonly string[]; sessions: readonly string[] }[]): Promise<number> {
  const [row] = (await record.raw('SELECT max(log_pos) AS head FROM events')) as { head: number | bigint | null }[];
  const head = Number(row?.head ?? 0);
  for (;;) {
    const page = await record.read({ after: cursor, limit: 1000, kinds, ...(of ? { only: { through: head, of } } : {}) });
    for (const e of page) each(e);
    if (page.length) cursor = page[page.length - 1]!.log_pos;
    if (page.length < 1000) return Math.max(cursor, head);
  }
}
