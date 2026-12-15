import { describe, expect, it } from 'vitest';
import {
  AC, BASE_SHA, KEPT_FRAMES, RUNS, SCENE, TIMED_SETTINGS, benchmark, costLineGaps, failsNaming, recordedRuns, softShadowsCostLine,
  type Bench, type ContactCost, type PassRecord,
} from './helpers.ts';

const reading = (p50: number, p95: number): PassRecord =>
  ({ p50, p95, frames: KEPT_FRAMES, run_medians: [0.9, 0.95, 1, 1.05, 1.1].map((f) => Number((p50 * f).toFixed(4))) });

function plantedRecord(bench: Bench): ContactCost {
  const reference = bench.references[0]!;
  const planted: Record<string, Record<string, PassRecord>> = {
    'ao off': { 'scene3d.ao_prepass': reading(0.03, 0.08), 'scene3d.ao': reading(0.41, 0.97) },
    'ao on, 8 samples': { 'scene3d.ao_prepass': reading(0.04, 0.09), 'scene3d.ao': reading(0.66, 2.31), 'scene3d.ao_blur': reading(0.38, 0.71) },
  };
  return {
    issue: 2706, base: BASE_SHA, head: BASE_SHA, scene: SCENE,
    fingerprint: { model: reference.model, chip: reference.chip, memoryBytes: reference.memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '26B8119' },
    loads: Array.from({ length: RUNS }, () => ({ start: 2, end: 2 })),
    idle: Array.from({ length: RUNS }, () => 9000),
    others: Array.from({ length: RUNS }, () => ({ share: 0.01, seconds: 0.2 })),
    settings: TIMED_SETTINGS.map((s) => ({ name: s.name, ao: s.ao, passes: planted[s.name]! })),
  };
}

function lineCarrying(record: ContactCost): string {
  const pairs = (name: string): string => Object.entries(record.settings.find((s) => s.name === name)!.passes).map(([p, r]) => `${p} ${r.p50.toFixed(2)} / ${r.p95.toFixed(2)}`).join(', ');
  return `**Cost:** Contact shadows measured on the castle at 1920 × 1080, five runs after warm-up under the GPU lease, p50 / p95 ms: ao off, prepass and march: ${pairs('ao off')}; ao on at 8 samples, prepass, march and blur: ${pairs('ao on, 8 samples')}.`;
}

describe(`${AC[4]} the contact line's Cost carries a counted run's readings`, () => {
  it(`${AC[4]} the soft shadows Cost line carries, in place of its 0.2 to 0.4 ms estimate, the p50 and p95 of every timed pass of one recorded run of the castle at 1080p that the base's judge counts`, async () => {
    const cost = softShadowsCostLine();
    expect(cost, 'the contact shadow estimate "0.2 to 0.4 ms" is gone').not.toContain('0.2 to 0.4 ms');
    for (const word of ['contact', 'prepass', 'blur', 'p50', 'p95', 'castle', '1080']) expect(cost.toLowerCase(), `the Cost line names ${word}`).toContain(word);
    const recorded = recordedRuns();
    if (recorded.length === 0) expect.fail('BLOCKED: no run is recorded in docs/evidence/2706/contact-cost-*.json (timing.test.ts records one when the base\'s judge counts it); the Cost line\'s numbers have no run behind them');
    const bench = await benchmark();
    const gaps = recorded.map(({ file, record }) => ({ file, gaps: costLineGaps(bench, cost, record) }));
    expect(gaps.some((g) => g.gaps.length === 0), `one recorded run backs the Cost line:\n${gaps.map((g) => `  ${g.file}: ${g.gaps.join('; ')}`).join('\n')}\n  the line: ${cost}`).toBe(true);
  });

  it(`${AC[4]} planted: a run recorded without its idle cores, or while another GPU job drew, backs no Cost line, even one that carries its numbers`, async () => {
    const bench = await benchmark();
    const counted = plantedRecord(bench);
    const line = lineCarrying(counted);
    expect(costLineGaps(bench, line, counted), 'a run on a reference Mac at rest backs a line that carries its readings').toEqual([]);
    failsNaming(costLineGaps(bench, line, { ...counted, idle: null }), ["the cores weren't read"], 'a run recorded with its loads alone');
    const shared = { ...counted, others: (counted.others as { share: number }[]).map((o, k) => (k === 2 ? { share: 0.4, seconds: 8, top: { command: 'other-gpu-job', seconds: 8 } } : o)) };
    failsNaming(costLineGaps(bench, line, shared), ["run 3's gpu_others is 0.40", 'other-gpu-job'], 'a run another GPU job drew beside');
  });
});
