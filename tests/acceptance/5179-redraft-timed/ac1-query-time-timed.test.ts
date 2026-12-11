import { describe, expect, it } from 'vitest';
import { TIMEOUT, binOf, inconclusive, load, none, prebuildPhysics, show, useBuilds, useTemp } from '../213/helpers.ts';
import { FUEL_PER_CALL } from '../3979/helpers.ts';
import { CRITERION, ITEMS, QUERIES } from '../5179/helpers.ts';
import { LIMIT_MS, RUNS, STEPS, bakedLevelHashes, idleAtRest, idleBench, measuredRun, summedQueryMs, twoVolleys } from './helpers.ts';

const ID = CRITERION;
useBuilds(['show']);
prebuildPhysics();
const temp = useTemp();

describe(`${ID} two concurrent logic items' 1,000 synchronous queries a step on the 2,000-shape level take no more than 1.0 ms and change no physics state`, () => {
  it(`${ID} the two items' 500 rays each are answered every step with the level's state hashes equal to deep-physics' bake without queries; their summed query_ns, median over steps 1 to 29, is at most 1.0 ms by judgeLimit given each of five release runs' idle cores on a reference Mac at rest`, async () => {
    const got = twoVolleys(binOf('show'), temp(), 'the two volleys');
    const gaps: string[] = [];
    ITEMS.forEach((id, i) => {
      for (let k = 0; k < STEPS; k++) {
        if (got.calls[i]![k] !== QUERIES) gaps.push(`${id} step ${k}: ${got.calls[i]![k]} queries made, not ${QUERIES}`);
        if (got.hits[i]![k]! < QUERIES) gaps.push(`${id} step ${k}: ${got.hits[i]![k]} hits over ${QUERIES} rays inside four walls`);
        if (got.fuel[i]![k]! < QUERIES * FUEL_PER_CALL) gaps.push(`${id} step ${k}: fuel ${got.fuel[i]![k]}, under the ${QUERIES} × ${FUEL_PER_CALL} its queries charge`);
        if (!(got.ns[i]![k]! > 0)) gaps.push(`${id} step ${k}: query_ns ${got.ns[i]![k]}, no time read for its queries`);
      }
    });
    const want = bakedLevelHashes(temp());
    got.worldHashes.forEach((h, k) => { if (h !== want[2 * k]) gaps.push(`step ${k} read the level with hash ${h}; deep-physics' bake without queries holds ${want[2 * k]} after ${2 * k} world steps`); });
    none(gaps, 'the two items\' queries and the level\'s state');

    const bn = await idleBench();
    const fingerprint = bn.fingerprint();
    const rests = [];
    for (let i = 0; i < RUNS; i++) rests.push(await idleAtRest(bn, load));
    const gate = bn.judgeLimit({ limit: 1, runs: rests.map(() => 0), fingerprint, loads: rests.map((r) => r.load), idle: rests.map((r) => r.idle) });
    if (gate.status !== 'PASS') inconclusive(`the 1.0 ms is judged only on a reference Mac at rest: ${gate.reason ?? gate.status}`);

    const release = binOf('show-release');
    summedQueryMs(twoVolleys(release, temp(), 'the two volleys, release, warm-up'));
    const runs = Array.from({ length: RUNS }, (_, i) => measuredRun(bn, load, () => summedQueryMs(twoVolleys(release, temp(), `the two volleys, release, run ${i}`))));
    const j = bn.judgeLimit({ limit: LIMIT_MS, runs: runs.map((r) => r.value), fingerprint: bn.fingerprint(), loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
    const reading = `${show(j.runs)} ms; idle cores ${show(runs.map((r) => r.idle))} thousandths; ${j.reason ?? ''}`;
    expect(j.status === 'FAIL' ? reading : '', 'the two items\' 1,000 queries a step take no more than 1.0 ms').toBe('');
    if (j.status !== 'PASS') inconclusive(`${j.status}: ${reading}`);
  }, TIMEOUT * 2);
});
