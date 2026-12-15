import { describe, expect, it } from 'vitest';
import {
  AC, CENTRE, type GpuPlanted, backdropCode, besideTheSlice, failsNaming, finalOf, none, offBy, oklabMidpointCode, only, requireMetal, runGpu, sliceDoc,
  useDir, useGpu, view3dCall, writeJson, writeRisingGrid,
} from './helpers.ts';

const ID = AC[1];
const bin = useGpu();
const dir = useDir();

function sliceFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const grid = writeRisingGrid(out);
  const doc = writeJson(out, 'slice', sliceDoc(grid));
  const bare = writeJson(out, 'backdrop', sliceDoc(null));
  const [on, off, alone] = runGpu(bin(), out, [
    view3dCall({ doc, grid }),
    view3dCall({ doc, grid, rung: 'effects_off' }),
    view3dCall({ doc: bare, grid: null, rung: 'effects_off' }),
  ], planted);
  const onFinal = finalOf(out, only(on!, 'volumes on'), 'volumes on');
  const offFinal = finalOf(out, only(off!, 'volumes off'), 'volumes off');
  const aloneFinal = finalOf(out, only(alone!, 'the backdrop alone'), 'the backdrop alone');
  const want = oklabMidpointCode();
  const failures: string[] = [];
  const offAt = offFinal(CENTRE[0], CENTRE[1]);
  if (offBy(offAt, want) > 1) failures.push(`with volumes off the slice at x = 0.5, pixel (${CENTRE.join(', ')}), is [${offAt.join(', ')}], not the OKLab midpoint of the ramp's end roles [${want.join(', ')}] within 1 code value`);
  const onAt = onFinal(CENTRE[0], CENTRE[1]);
  if (offBy(onAt, want) > 1) failures.push(`with volumes on the slice at x = 0.5, pixel (${CENTRE.join(', ')}), is [${onAt.join(', ')}], not the OKLab midpoint of the ramp's end roles [${want.join(', ')}] within 1 code value`);
  const changed = besideTheSlice().filter(([x, y]) => offBy(offFinal(x, y), aloneFinal(x, y)) !== 0);
  if (changed.length > 0) {
    const [x, y] = changed[0]!;
    failures.push(`with volumes off ${changed.length} pixels beside the slice differ from the backdrop alone, first (${x}, ${y}): [${offFinal(x, y).join(', ')}], not [${aloneFinal(x, y).join(', ')}]`);
  }
  return failures;
}

describe(`${ID} with volumes off a data volume draws its slices alone`, () => {
  it(`${ID} with volumes off the slice through the centre of a grid rising 0 to 1 along x shows the OKLab midpoint of the ramp's end roles at x = 0.5 within 1 code value, as with volumes on, and the pixels beside the slice show the backdrop unchanged`, () => {
    requireMetal();
    expect(offBy(backdropCode(), oklabMidpointCode()), 'the backdrop lies more than 1 code value from the OKLab midpoint').toBeGreaterThan(1);
    none(sliceFailures(), 'the rising slice with volumes off');
  }, 1_800_000);

  it(`${ID} a planted fallback that draws nothing fails at the slice`, () => {
    requireMetal();
    failsNaming(sliceFailures('data_fallback_draws_nothing'), ['with volumes off the slice at x = 0.5'], '--planted data_fallback_draws_nothing');
  }, 1_800_000);
});
