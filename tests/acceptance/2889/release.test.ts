import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, agreement, countsOnlyAtRestOnTheReferenceMac, recordGaps, releaseCalibration, show, useDeepGpu } from './helpers.ts';

describe('#2889 the release calibration records each graph both ways', () => {
  const bin = useDeepGpu('release');

  it(`${AC[2]} on the reference Mac at rest, under the GPU lease and in a release build, the release calibration's record gives every shipped operator's and every fixture graph's 95th percentile as added intervals and as charges for each of its five runs, and no run's charged total is above its extent`, async () => {
    const r = await releaseCalibration(bin());
    const rows = r.calibration.graphs.filter((g) => g.origin === 'shipped' || g.origin === 'fixture');
    const names = rows.map((g) => g.name);
    expect(r.shipped.filter((n) => !names.includes(n)), 'every shipped operator is in the record').toEqual([]);
    expect(rows.filter((g) => g.origin === 'fixture').length, 'and the fixture graphs').toBeGreaterThan(0);
    expect(rows.flatMap(recordGaps), `each graph both ways for five runs, charged within extent (record: ${r.recordFile})`).toEqual([]);
    countsOnlyAtRestOnTheReferenceMac(r, `${rows.length} graphs recorded both ways, every run's charged total within its extent (record: ${r.recordFile})`);
  }, TIMEOUT);

  it(`${AC[3]} the release record says which case holds: two readings within 1% for every graph in all five runs close the issue as held, with the readings in the record, never as fixed`, async () => {
    const r = await releaseCalibration(bin());
    const rows = r.calibration.graphs;
    expect(rows.filter((g) => g.added?.length !== 5 || g.charged?.length !== 5).map((g) => `${g.name}: ${show([g.added, g.charged])}`), 'every graph is read both ways in all five runs').toEqual([]);
    const a = agreement(rows);
    const reading = a.held
      ? `held: every graph's two readings agree within 1% in all five runs (largest ${a.largest}); close #2889 as held with the record ${r.recordFile}, never as fixed`
      : `differs: ${a.over.length} graph runs differ by more than 1% (${a.over.slice(0, 12).join(', ')}); verdicts that change on the charged reading: ${a.verdictsChanged.join('; ') || 'none'}; record ${r.recordFile}`;
    console.log(`${AC[3]} ${reading}`);
    countsOnlyAtRestOnTheReferenceMac(r, reading);
  }, TIMEOUT);
});
