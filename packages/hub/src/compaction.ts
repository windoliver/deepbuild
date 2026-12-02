import type { RecordStore } from '@deepbuild/record';

const DEAD_BYTES = 256 * 2 ** 20;
const DEAD_SHARE = 0.3;

export async function compactWhenIdle(record: RecordStore, states: Iterable<string>): Promise<void> {
  if ([...states].some((state) => state.startsWith('working/'))) return;
  const { ledger_bytes, dead_bytes } = await record.storage();
  if (dead_bytes > DEAD_BYTES || dead_bytes > DEAD_SHARE * ledger_bytes) await record.compact();
}
