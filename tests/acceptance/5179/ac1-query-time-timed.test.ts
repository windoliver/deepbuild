import { describe, expect, it } from 'vitest';
import { DOC, TIMEOUT, arr, bench, binOf, inconclusive, load, median, none, obj, one, physics, prebuildPhysics, show, useBuilds, useTemp } from '../213/helpers.ts';
import { withoutLogic } from '../213/fixtures.ts';
import { FUEL_PER_CALL, VOLLEY_WRITES, perItemNumber, runLogic, syncParams, volley } from '../3979/helpers.ts';
import { CRITERION, ITEMS, LEVEL, QUERIES, levelRays, levelScene } from './helpers.ts';

const ID = CRITERION;
useBuilds(['show']);
prebuildPhysics();
const temp = useTemp();

const STEPS = 30;
const RUNS = 5;
const LIMIT_MS = 1.0;

interface Reading { calls: number[][]; hits: number[][]; fuel: number[][]; ns: number[][]; worldHashes: string[] }
function twoVolleys(bin: string, what: string): Reading {
  const evidence = temp();
  const program = volley(Buffer.concat(levelRays()), QUERIES, 'level_5179');
  const scene = levelScene(evidence, Object.fromEntries(ITEMS.map((id) => [id, { program, params: syncParams(QUERIES, { writes: VOLLEY_WRITES, budget: { fuel: 4_000_000 } }) }])));
  const { reply, steps } = runLogic(bin, evidence, DOC(52), scene, STEPS, what, { threads: 2, itemOrder: 'concurrent' });
  expect(reply['traps'] ?? [], `${what}: neither item traps`).toEqual([]);
  return {
    calls: ITEMS.map((id) => steps.map((s) => one(s, `${id}.calls`, what))),
    hits: ITEMS.map((id) => steps.map((s) => one(s, `${id}.hits`, what))),
    fuel: ITEMS.map((id) => steps.map((s) => perItemNumber(s, 'fuel', id, what))),
    ns: ITEMS.map((id) => steps.map((s) => perItemNumber(s, 'query_ns', id, what))),
    worldHashes: steps.map((s) => String(obj(s['world_hashes'], `${what}: step ${String(s['step'])}'s world_hashes`)[LEVEL])),
  };
}
const summedQueryMs = (r: Reading): number => median(Array.from({ length: STEPS - 1 }, (_, j) => (r.ns[0]![j + 1]! + r.ns[1]![j + 1]!) / 1e6));

describe(`${ID} two concurrent logic items' 1,000 synchronous queries a step on the 2,000-shape level take no more than 1.0 ms and change no physics state`, () => {
  it(`${ID} the two items' 500 rays each are answered every step with the level's state hashes equal to deep-physics' bake without queries; their summed query_ns, median over steps 1 to 29, is at most 1.0 ms by judgeLimit on a reference Mac at rest`, async () => {
    const got = twoVolleys(binOf('show'), 'the two volleys');
    const gaps: string[] = [];
    ITEMS.forEach((id, i) => {
      for (let k = 0; k < STEPS; k++) {
        if (got.calls[i]![k] !== QUERIES) gaps.push(`${id} step ${k}: ${got.calls[i]![k]} queries made, not ${QUERIES}`);
        if (got.hits[i]![k]! < QUERIES) gaps.push(`${id} step ${k}: ${got.hits[i]![k]} hits over ${QUERIES} rays inside four walls`);
        if (got.fuel[i]![k]! < QUERIES * FUEL_PER_CALL) gaps.push(`${id} step ${k}: fuel ${got.fuel[i]![k]}, under the ${QUERIES} × ${FUEL_PER_CALL} its queries charge`);
        if (!(got.ns[i]![k]! > 0)) gaps.push(`${id} step ${k}: query_ns ${got.ns[i]![k]}, no time read for its queries`);
      }
    });
    const [baked] = physics([{ call: 'bake', scene: withoutLogic(levelScene(temp(), {})), world: LEVEL, steps: 2 * STEPS, read: [] }]);
    const want = arr(baked!['step_hashes'], `deep-physics' bake of the level: ${show(baked).slice(0, 400)}`).map(String);
    got.worldHashes.forEach((h, k) => { if (h !== want[2 * k]) gaps.push(`step ${k} read the level with hash ${h}; deep-physics' bake without queries holds ${want[2 * k]} after ${2 * k} world steps`); });
    none(gaps, 'the two items\' queries and the level\'s state');

    const bn = await bench();
    const fingerprint = bn.fingerprint();
    const gate = bn.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: Array.from({ length: RUNS }, () => ({ start: load(), end: load() })) });
    if (gate.status !== 'PASS') inconclusive(`the 1.0 ms is judged only on a reference Mac at rest: ${gate.reason ?? gate.status}`);
    const release = binOf('show-release');
    summedQueryMs(twoVolleys(release, 'the two volleys, release, warm-up'));
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let i = 0; i < RUNS; i++) {
      const start = load();
      runs.push(summedQueryMs(twoVolleys(release, `the two volleys, release, run ${i}`)));
      loads.push({ start, end: load() });
    }
    const j = bn.judgeLimit({ limit: LIMIT_MS, runs, fingerprint, loads });
    expect(j.status === 'FAIL' ? `${show(j.runs)} ms, ${j.reason ?? ''}` : '', 'the two items\' 1,000 queries a step take no more than 1.0 ms').toBe('');
    if (j.status !== 'PASS') inconclusive(`${j.status}: ${show(j.runs)} ms, ${j.reason ?? ''}`);
  }, TIMEOUT * 2);
});
