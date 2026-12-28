import { describe, it } from 'vitest';
import { TIMEOUT, expectLight, failsNaming, frameAt, look, none, passesOf, requireMetal, useDir, useGpu, view3d } from '../476/helpers.ts';
import { TIMED, castleCall, gridDoc, live } from './fixtures.ts';
import { AC, PASS, RAY_PASSES, runRays, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
function tracedPasses(planted?: Planted): string[] {
  const out = dir(); const small: [number, number] = [320, 200]; const names = ['the castle', 'the probe grid'] as const;
  const replies = runRays(gpu(), out, [
    castleCall(out, 'castle-moving', true), view3d(out, 'grid-moving', gridDoc(true), small, { ...live, look: look() }),
    castleCall(out, 'castle-still', false), view3d(out, 'grid-still', gridDoc(false), small, { ...live, look: look() }),
  ], planted);
  const wanted = [[PASS.shadows, PASS.lit], [PASS.rebuild, PASS.probes]];
  return names.flatMap((name, k) => {
    const [moving, still] = [replies[k]!, replies[k + 2]!];
    expectLight(moving, 'rays', `${name}, moving`); expectLight(still, 'rays', `${name}, still`);
    return TIMED.flatMap((n) => {
      const ran = passesOf(frameAt(moving, n, `${name}, moving`), `${name}, moving, frame ${n}`);
      const idle = passesOf(frameAt(still, n, `${name}, still`), `${name}, still, frame ${n}`).filter((p) => RAY_PASSES.includes(p));
      return [
        ...wanted[k]!.filter((p) => !ran.includes(p)).map((p) => `${name}, moving: frame ${n} ran no ${p}`),
        ...(idle.length ? [`${name}, still: frame ${n} traces ${idle.join(', ')}`] : []),
      ];
    });
  });
}

describe(`${AC[5]} the budgets of ray-traced light`, () => {
  it(`${AC[5]} the castle seen by a moving camera traces shadows, reflections and ambient occlusion, a room whose block and lamp move rebuilds its top level and traces its probe grid, and each scene held still traces nothing`, () => {
    requireMetal();
    none(tracedPasses(), 'the passes traced');
  }, TIMEOUT);

  it(`${AC[5]} the planted program that traces while nothing moves fails, naming the still castle and the still probe grid`, () => {
    requireMetal();
    failsNaming(tracedPasses('traces_while_still'), ['the castle, still: frame 2 traces', 'the probe grid, still: frame 2 traces'], 'traces_while_still');
  }, TIMEOUT);
});
