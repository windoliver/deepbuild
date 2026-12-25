import { describe, expect, it } from 'vitest';
import { DISPLAY_RATES, NEUTRAL, TIMEOUT, isRepeat, usePiece, writtenBy, type KeyMove, type Pad, type Plugged } from './helpers.ts';

const { live } = usePiece();

const SOUTH = 0;
const EAST = 1;
const FIRST_HELD: Pad = { ...NEUTRAL, buttons: { [SOUTH]: 1 } };
const SECOND: Pad = { ...NEUTRAL, name: 'Second pad' };
const SECOND_HELD: Pad = { ...SECOND, buttons: { [EAST]: 1 } };
const PADS_PRESS_AT = 2;
const KEY_DOWN_AT = 10;
const FIRST_MISSING_AT = 30;
const SECOND_LETS_GO_AT = 40;
const NEUTRAL_MISSING_AT = 44;
const KEY_UP_AT = 50;
const PLUGGED: Plugged[] = [
  { from: 0, slots: [NEUTRAL, SECOND] },
  { from: PADS_PRESS_AT, slots: [FIRST_HELD, SECOND_HELD] },
  { from: FIRST_MISSING_AT, slots: [null, SECOND_HELD] },
  { from: SECOND_LETS_GO_AT, slots: [null, SECOND] },
  { from: NEUTRAL_MISSING_AT, slots: [null, null] },
];
const KEYS: KeyMove[] = [{ at: KEY_DOWN_AT, down: true }, { at: KEY_UP_AT, down: false }];

describe('#5516.5824dccc the devices that stay', () => {
  it('#5516.5824dccc pad 1 and a key keep their actions past the loss of pad 0 until their own releases, and losing a neutral pad adds no entry, at 30, 60 and 120 Hz', async () => {
    for (const rate of DISPLAY_RATES) {
      const track = writtenBy(await live({ rate, plugged: PLUGGED, keys: KEYS }));
      expect(track.filter((entry) => !isRepeat(entry)), `at ${rate} Hz, every entry but pad 0's repeats`).toEqual([
        [PADS_PRESS_AT, 'press fire'], [PADS_PRESS_AT, 'press guard'],
        [KEY_DOWN_AT, 'press walk'],
        [FIRST_MISSING_AT, 'release fire'],
        [SECOND_LETS_GO_AT, 'release guard'],
        [KEY_UP_AT, 'release walk'],
      ]);
    }
  }, TIMEOUT);
});
