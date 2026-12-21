import { describe, expect, it } from 'vitest';
import { shown, useDir, useShow } from '../433/helpers.ts';
import { AC, OTHER_TRACK_TWIN, SLOW, aoFixture, judgeMachineAfterTheRead, readAgainst, shasNamedIn } from './frame-cost.ts';

const show = useShow();
const dir = useDir();

describe(`${AC} the planted ${OTHER_TRACK_TWIN} comparison`, () => {
  it(`${AC} a comparison that replays another track fails, naming the read's track hash and the other track's hash`, () => {
    const fixture = aoFixture(dir());
    const { track, read } = readAgainst(show(), fixture, 'withoutPass', OTHER_TRACK_TWIN);
    judgeMachineAfterTheRead(read);
    expect(read['against'], `no comparison is given from another track: ${shown(read)}`).toBeUndefined();
    const named = shasNamedIn(JSON.stringify(read));
    expect(named, `the failure names the read's track ${track}: ${shown(read)}`).toContain(track);
    expect(named.filter((s) => s !== track && !fixture.kept.includes(s)).length, `the failure names the other track's hash too: ${shown(read)}`).toBeGreaterThan(0);
  }, SLOW);
});
