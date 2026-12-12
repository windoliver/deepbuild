import { expect, it } from 'vitest';
import { readingsOf, recompute } from '../src/index.js';

it('a long session keeps every held stop and dates the turn and session at the last reply', () => {
  const count = 131_072;
  const session = 'long';
  const stops = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`, session, kind: 'stop.held', ts: i + 1, data: { stop: `s${i}`, total: 1, fast: 1 },
  }));
  const rows = readingsOf(recompute([{ id: 'start', session, kind: 'user.ask', ts: 0, data: {} }, ...stops]));
  expect(rows.filter((r) => r.id === 'held.stop')).toHaveLength(count);
  expect(rows.find((r) => r.id === 'held.turn')).toMatchObject({ subject: 'start', value: count, as_of: count });
  expect(rows.find((r) => r.id === 'held.session')).toMatchObject({ subject: 'session:long', value: count, as_of: count });
});
