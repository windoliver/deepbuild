import { describe, it } from 'vitest';
import { TIMEOUT, caught, criterion, none, prebuild } from './helpers.ts';
import { RATES, dragFailures, hashFailures, playDragLeft, playUndisturbedDrag } from './play.ts';

const C5 = criterion('#301.e262ed71', `A slider drag at step 300 with the card presenting ends the entry at step 300. Motion and the release at step 400 add nothing, and replays at 30, 60 and 120 fps give one hash. A planted router that keeps extending the polyline under the card fails, naming the entry`);

prebuild('deep-input');

describe(C5, () => {
  it(`${C5}: the card presenting ends the drag's entry at step 300, later motion and the release add nothing, and three frame rates give one hash`, () => {
    const { serial } = playUndisturbedDrag().entries[0]!;
    const runs = RATES.map((fps) => playDragLeft('card', fps));
    none([...runs.flatMap((run) => dragFailures(run, serial)), ...hashFailures('the slider drag', runs)], 'the slider drag under the card');
    caught(dragFailures(playDragLeft('card', 60, 'drag_runs_on_after_input_leaves'), serial), /gain's entry runs to step 400, not step 300 .*control: gain/, 'drag_runs_on_after_input_leaves');
  }, TIMEOUT);
});
