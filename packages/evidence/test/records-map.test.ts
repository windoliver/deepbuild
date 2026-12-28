import fc from 'fast-check';
import { expect, it } from 'vitest';
import type { Stored } from '../src/index.js';
import { Records } from '../src/records.js';

const NAMES = Array.from({ length: 160 }, (_, n) => (n < 110 ? '00000000' : n.toString(16).padStart(8, '0')) + n.toString(16).padStart(56, '0'));
const stored = (sha256: string, n: number): Stored => ({
  sha256, size: 100 + n, type: 'binary', kind: n % 3 ? 'log' : 'screenshot', source: 'test', origin: (['deepbuild', 'you', 'agent'] as const)[n % 3]!,
  redaction: (['complete', 'incomplete', 'unknown'] as const)[n % 3]!, license: { name: 'CC0-1.0', allows: [] }, derivedFrom: [], intake: 'captured', storedAt: n,
});
const name = fc.constantFrom(...NAMES);
const step = fc.oneof(
  { weight: 5, arbitrary: fc.record({ does: fc.constant('put' as const), name, n: fc.integer({ min: 0, max: 1000 }) }) },
  { weight: 4, arbitrary: fc.record({ does: fc.constant('remove' as const), name }) },
  { weight: 2, arbitrary: fc.record({ does: fc.constant('begin' as const), name, n: fc.integer({ min: 0, max: 1000 }) }) },
  { weight: 2, arbitrary: fc.record({ does: fc.constant('land' as const) }) },
);

it('holds what a plain map holds after any puts, removals and lines still on their way, for names that share their first bytes (120 cases, seed 1866)', () => {
  fc.assert(fc.property(fc.array(step, { minLength: 100, maxLength: 900, size: 'max' }), (steps) => {
    const records = new Records('/nonexistent/records.jsonl');
    const map = new Map<string, Stored>();
    const onTheirWay: Stored[] = [];
    steps.forEach((s, at) => {
      const busy = 'name' in s && onTheirWay.some((r) => r.sha256 === s.name);
      if (s.does === 'put' && !busy) { const r = stored(s.name, s.n); records.set(r); records.placed(r, at * 10, 9); map.set(s.name, r); }
      else if (s.does === 'begin' && !busy) { const r = stored(s.name, s.n); records.set(r); onTheirWay.push(r); map.set(s.name, r); }
      else if (s.does === 'land' && onTheirWay.length) records.placed(onTheirWay.shift()!, at * 10, 9);
      else if (s.does === 'remove' && !busy) { records.delete(s.name); map.delete(s.name); }
      if ('name' in s) expect(records.has(s.name)).toBe(map.has(s.name));
    });
    expect(records.size).toBe(map.size);
    expect([...records.each()].map(([sha, f]) => [sha, f.size, f.kind, f.origin, f.redaction, f.storedAt]).sort())
      .toEqual([...map].map(([sha, r]) => [sha, r.size, r.kind, r.origin, r.redaction, r.storedAt]).sort());
    for (const sha of NAMES) expect(records.field(sha)?.storedAt).toBe(map.get(sha)?.storedAt);
  }), { seed: 1866, numRuns: 120 });
});
