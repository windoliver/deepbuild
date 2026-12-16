import { describe, expect, it } from 'vitest';
import { AC, SLOW, cleanRebuildOf, failuresIn, kit, moduleOf, useFolder, useShow } from './helpers.ts';

const show = useShow();
const evidence = useFolder();
const CALL = { modules: ['marks2d'], parts: ['clean_rebuild'], sequences: 16 };

describe(`${AC[2]} sequences step time, so an in-place path that forgets a time-driven item fails`, () => {
  it(`${AC[2]} an in-place list update that skips time-driven items (in_place_skips_time_driven) fails marks2d with mismatch, naming the item and t, where the same sequences pass unplanted`, () => {
    const clean = moduleOf(kit(show(), evidence(), CALL), 'marks2d');
    expect(cleanRebuildOf(clean).verdict, `the same 16 sequences pass unplanted: ${JSON.stringify(failuresIn(clean)).slice(0, 1500)}`).toBe('PASS');
    const m = moduleOf(kit(show(), evidence(), CALL, 'in_place_skips_time_driven'), 'marks2d');
    expect(m.verdict, 'a list update that forgets a time-driven item fails the module').toBe('FAIL');
    const named = failuresIn(m).filter((f) => f.code === 'mismatch' && typeof f['item'] === 'string' && f['item'] !== '' && typeof f['t'] === 'number' && Number.isFinite(f['t']));
    expect(named.length, `a mismatch names the item (item) and the time (t); the failures are ${JSON.stringify(failuresIn(m)).slice(0, 3000)}`).toBeGreaterThan(0);
  }, SLOW);
});
