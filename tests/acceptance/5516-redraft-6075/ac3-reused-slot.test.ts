import { describe, expect, it } from 'vitest';
import { DISPLAY_RATES, NEUTRAL, TIMEOUT, levelsAt, stateByStep, usePiece, writtenBy, type Pad, type Played, type Plugged } from './helpers.ts';

const { live, replayed } = usePiece();

const SOUTH = 0;
const REMOVED: Pad = { ...NEUTRAL, buttons: { [SOUTH]: 1 }, left: [1, 0] };
const REPLACEMENT: Pad = { ...REMOVED, name: 'Replacement pad' };
const PRESSED_AT = 4;
const MISSING_AT = 30;
const REPLACED_AT = 40;
const PLUGGED: Plugged[] = [
  { entersAt: 0, slots: [NEUTRAL] },
  { entersAt: PRESSED_AT, slots: [REMOVED] },
  { entersAt: MISSING_AT, slots: [null] },
  { entersAt: REPLACED_AT, slots: [REPLACEMENT] },
];
const HELD = { held: 1, tilt_x: 64, tilt_y: 0 };
const LET_GO = { held: 0, tilt_x: 0, tilt_y: 0 };
const LEVELS_AT = [[21, HELD], [37, LET_GO], [51, HELD]] as const;

const expectLevels = (played: Played, what: string): void => {
  for (const [step, levels] of LEVELS_AT) expect(levelsAt(played, step), `${what}, the held levels at step ${step}`).toEqual(levels);
};

describe('#5516.8036bf17 a replacement in the lost pad\'s slot', () => {
  it('#5516.8036bf17 a replacement already pressing south at the same tilt writes one fresh press and the tilt once, and a replay without controllers reaches the same held levels and logic state at each recorded step, at 30, 60 and 120 Hz', async () => {
    const plays: { rate: number; played: Played }[] = [];
    for (const rate of DISPLAY_RATES) {
      const played = await live({ rate, plugged: PLUGGED });
      expect(writtenBy(played).filter(([step]) => step >= REPLACED_AT), `at ${rate} Hz, every entry from the replacement's first sample on`).toEqual([
        [REPLACED_AT, 'press fire'], [REPLACED_AT, 'stick left 64 0'],
      ]);
      expectLevels(played, `live at ${rate} Hz`);
      plays.push({ rate, played });
    }
    const replay = await replayed(plays[0]!.played.entries);
    expectLevels(replay, 'replayed without controllers');
    const replayedState = stateByStep(replay);
    for (const { rate, played } of plays) {
      for (const [step, state] of stateByStep(played)) expect(replayedState.get(step), `step ${step} recorded at ${rate} Hz, replayed without controllers`).toEqual(state);
    }
  }, TIMEOUT);
});
