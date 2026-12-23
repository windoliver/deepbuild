import { describe, it } from 'vitest';
import { HELD, look, room } from './fixtures.ts';
import { AC, failsNaming, none, requireMetal, runGpu, shotsOf, drawing, useBin, useDir } from './helpers.ts';
import { movedPixels } from './judges.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const AT_WALL = room({ as: 'held', wall: true });
const NO_WALL = room({ as: 'held' });

describe(`${AC[1]} a held box reaching past a wall 0.25 m ahead of the eye`, () => {
  it(`${AC[1]} the box keeps every object-ID pixel it has with the wall taken away`, () => {
    requireMetal();
    const out = dir();
    const { walled, open } = shotsOf(out, { walled: drawing(out, AT_WALL, look()), open: drawing(out, NO_WALL, look()) }, (calls) => runGpu(gpu(), out, calls));
    none(movedPixels(walled, open, HELD, 'at the wall', 'with the wall taken away'), 'the held box at the wall');
  });

  it(`${AC[1]} a planted renderer that tests the held box against the scene's depth loses its pixels past 0.25 m, naming the box and the count`, () => {
    requireMetal();
    const out = dir();
    const { open } = shotsOf(out, { open: drawing(out, NO_WALL, look()) }, (calls) => runGpu(gpu(), out, calls));
    const { planted } = shotsOf(out, { planted: drawing(out, AT_WALL, look()) }, (calls) => runGpu(gpu(), out, calls, 'held_tests_scene_depth'));
    failsNaming(movedPixels(planted, open, HELD, 'at the wall', 'with the wall taken away'), `${HELD} loses ${open.count(HELD) - planted.count(HELD)} of the ${open.count(HELD)}`, "a renderer that tests the held box against the scene's depth");
  });
});
