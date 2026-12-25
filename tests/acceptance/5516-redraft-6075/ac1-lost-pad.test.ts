import { describe, expect, it } from 'vitest';
import { DISPLAY_RATES, NEUTRAL, TIMEOUT, isRepeat, usePiece, writtenBy, type Pad, type Plugged } from './helpers.ts';

const { live } = usePiece();

const SOUTH = 0;
const RIGHT_TRIGGER = 7;
const HELD: Pad = { ...NEUTRAL, buttons: { [SOUTH]: 1, [RIGHT_TRIGGER]: 1 }, left: [1, 0] };
const PRESSED_AT = 4;
const MISSING_AT = 30;
const PLUGGED: Plugged[] = [
  { entersAt: 0, slots: [NEUTRAL] },
  { entersAt: PRESSED_AT, slots: [HELD] },
  { entersAt: MISSING_AT, slots: [null] },
];

describe('#5516.306d44a1 a pad lost while it is held', () => {
  it('#5516.306d44a1 a pad first missing at step 30 writes one release, one centred left stick and one right trigger at 0 there, its press repeats no more, and later empty polls add nothing, at 30, 60 and 120 Hz', async () => {
    for (const rate of DISPLAY_RATES) {
      const played = await live({ rate, plugged: PLUGGED });
      const track = writtenBy(played);
      expect(track.filter((entry) => !isRepeat(entry)), `at ${rate} Hz, every entry but the repeats`).toEqual([
        [PRESSED_AT, 'press fire'], [PRESSED_AT, 'stick left 64 0'], [PRESSED_AT, 'trigger r2 32767'],
        [MISSING_AT, 'release fire'], [MISSING_AT, 'stick left 0 0'], [MISSING_AT, 'trigger r2 0'],
      ]);
      expect(track.filter(isRepeat).map(([step, what]) => [what, step < MISSING_AT]), `at ${rate} Hz, the repeats and whether each came before the loss`).toEqual([['repeat fire 1', true]]);
      expect(played.blurs, `at ${rate} Hz, the focus never moves`).toBe(0);
    }
  }, TIMEOUT);
});
