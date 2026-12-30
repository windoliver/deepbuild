import { describe, it } from 'vitest';
import { TIMEOUT, criterion, none, prebuild } from './helpers.ts';
import { escapeFailures, playEscapedDrag } from './play.ts';

const C7 = criterion('#301.b2b0cc01', `Esc mid-drag from 0.2 reads 0.2 after the entry ends, and the track holds one entry`);

prebuild('deep-input');

describe(C7, () => {
  it(`${C7}: Esc at step 300 appends one last 0.2 sample to the drag's one entry, and later motion adds nothing`, () => {
    none(escapeFailures(playEscapedDrag()), 'Esc mid-drag');
  }, TIMEOUT);
});
