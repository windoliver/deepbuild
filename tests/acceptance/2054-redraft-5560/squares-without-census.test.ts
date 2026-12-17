import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failsNaming, obj, useDir, useShow } from '../433/helpers.ts';
import { useGpu } from '../1634/helpers.ts';
import { AC, FIXTURE, SLOW, installedOrRefusedNaming, pct, readSquares, withoutCensus } from '../2054-redraft-planted/helpers.ts';
import { onReferenceMacByMachineCheck } from './helpers.ts';

const show = useShow();
const gpu = useGpu();
const dir = useDir();
const AC2 = obj(FIXTURE['ac2'], 'ac2');
const SHARE = obj(AC2['share'], 'ac2.share');

describe(`${AC[2]} a planted recipe that drops the range, under three squares, counted on a machine judgeMachine passes`, () => {
  it(`${AC[2]} the planted range_word_dropped, drawn from the pack without its census, reads 25.0% and a lit third square, and fails, naming the squares`, () => {
    onReferenceMacByMachineCheck();
    const p = withoutCensus(join(dir(), 'packs'));
    const r = readSquares(show(), gpu(), dir(), 'range_word_dropped', p.dir);
    installedOrRefusedNaming(r.check, [], p, 'the planted range_word_dropped');
    failsNaming(r.failures, ['sq_4m', 'sq_6m'], 'the planted range_word_dropped');
    expect(pct(r.share), 'sq_4m\'s share of sq_2m under our automatic range, %').toBe(SHARE['dropped']);
    expect((r.reads.get('sq_6m') ?? 0) > (AC2['dark'] as number), `sq_6m is lit under our automatic range: it reads ${r.reads.get('sq_6m')}`).toBe(true);
  }, SLOW);
});
