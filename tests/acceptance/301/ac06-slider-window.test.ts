import { describe, it } from 'vitest';
import { TIMEOUT, caught, criterion, none, prebuild } from './helpers.ts';
import { RATES, dragFailures, hashFailures, playDragLeft, playUndisturbedDrag } from './play.ts';

const C6 = criterion('#301.67b17996', `The window losing activation gives the same, with its own cause`);

prebuild('deep-input');

describe(C6, () => {
  it(`${C6}: the window losing activation ends the drag's entry at step 300, later motion and the release add nothing, and three frame rates give one hash`, () => {
    const { serial } = playUndisturbedDrag().entries[0]!;
    const runs = RATES.map((fps) => playDragLeft('window', fps));
    none([...runs.flatMap((run) => dragFailures(run, serial)), ...hashFailures('the slider drag', runs)], 'the slider drag under the window');
    caught(dragFailures(playDragLeft('window', 60, 'drag_runs_on_after_input_leaves'), serial), /gain's entry runs to step 400, not step 300 .*control: gain/, 'drag_runs_on_after_input_leaves');
  }, TIMEOUT);
});
