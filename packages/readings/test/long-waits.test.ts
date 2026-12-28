import { expect, it } from 'vitest';
import { readingsOf, recompute, SLOT_WAIT } from '../src/index.js';

it('a long queue history keeps both wait percentiles and the newest start', () => {
  const count = 131_072;
  const events = Array.from({ length: count }, (_, i) => ({
    id: `e${i}`, session: 'queue', kind: 'check.held', ts: i + 1,
    data: { reason: SLOT_WAIT, check: 'unit', snapshot: String(i), held_at: 0, started_at: i + 1 },
  }));
  const rows = readingsOf(recompute(events));
  expect(rows.find((r) => r.id === 'slot_wait.p50')).toMatchObject({ subject: 'others', value: 65_536, as_of: count });
  expect(rows.find((r) => r.id === 'slot_wait.p95')).toMatchObject({ subject: 'others', value: 124_519, as_of: count });
});
