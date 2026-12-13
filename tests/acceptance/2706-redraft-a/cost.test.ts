import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, EVIDENCE, RUNS, TIMED_SETTINGS, perfLane, softShadowsCostLine, whyNotCarried, type Evidence, type PassReading } from './helpers.ts';

const reading = (p50: number, p95: number): PassReading => ({ p50, p95, frames: 150, run_medians: Array.from({ length: RUNS }, () => p50) });

async function judgedRecord(): Promise<Evidence> {
  const reference = (await perfLane()).references[0]!;
  const numbers = [[0.031, 0.064], [0.212, 0.487], [0.052, 0.093], [0.744, 2.813], [0.408, 0.861]];
  let n = 0;
  return {
    fingerprint: { model: reference.model, chip: reference.chip, memoryBytes: reference.memoryBytes, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '26B8119' },
    loads: Array.from({ length: RUNS }, () => ({ start: 2, end: 2 })),
    idle: Array.from({ length: RUNS }, () => 9000),
    runs: RUNS,
    settings: TIMED_SETTINGS.map((s) => ({ name: s.name, passes: Object.fromEntries(s.passes.map((p) => { const [a, b] = numbers[n++]!; return [p, reading(a!, b!)]; })) })),
  };
}

const lineCarrying = (e: Evidence): string =>
  `**Cost:** contact shadows on the castle at 1080p, p50 / p95 ms: ${e.settings.map((s) => `${s.name}: ${Object.entries(s.passes).map(([p, v]) => `${p} ${v.p50.toFixed(2)} / ${v.p95.toFixed(2)}`).join(', ')}`).join('; ')}.`;

describe(`${AC[4]} the contact line's Cost carries one judged run's p50 and p95`, () => {
  it(`${AC[4]} the soft shadows Cost line carries every p50 and p95 of one recorded run the perf lane's judge counts, in place of its 0.2 to 0.4 ms estimate`, async () => {
    const cost = softShadowsCostLine();
    expect(cost, 'the contact shadow estimate "0.2 to 0.4 ms" is gone').not.toContain('0.2 to 0.4 ms');
    for (const word of ['contact', 'prepass', 'blur', 'p50', 'p95']) expect(cost.toLowerCase(), `the Cost line names ${word}: ${cost}`).toContain(word);
    const files = existsSync(EVIDENCE) ? readdirSync(EVIDENCE).filter((f) => /^timings-[0-9a-f]{12}\.json$/.test(f)) : [];
    if (files.length === 0) expect.fail('BLOCKED: no timed run is recorded in docs/evidence/2706/ (timing.test.ts writes one on a reference Mac under the GPU lease); the Cost line\'s numbers have no run behind them');
    const why = await Promise.all(files.map(async (f) => [f, await whyNotCarried(cost, JSON.parse(readFileSync(join(EVIDENCE, f), 'utf8')) as Evidence)] as const));
    expect(why.filter(([, w]) => w === '').map(([f]) => f), `one recorded run is judged and its every p50 and p95 (ms, two decimals) is in the Cost line: ${why.map(([f, w]) => `${f}: ${w}`).join('; ')}; Cost line: ${cost}`).not.toEqual([]);
  });

  it(`${AC[4]} twin: a recorded run whose idle cores weren't read is not carried, though the Cost line holds its every number`, async () => {
    const judged = await judgedRecord();
    const line = lineCarrying(judged);
    expect(await whyNotCarried(line, judged), 'the judged run is carried').toBe('');
    const unread: Evidence = { fingerprint: judged.fingerprint, loads: judged.loads, runs: judged.runs, settings: judged.settings };
    expect(await whyNotCarried(line, unread), 'the same run with no idle cores read is not').toContain('the cores weren\'t read');
  });
});
