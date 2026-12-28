import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BASE_TIMEOUT, ask, askBase, baseBin, prebuild, stepTimes, withBase } from '../2317/helpers.ts';
import {
  CRITERIA, FIXTURES, REPO, STEPS, bake, budgetReport, firstDifference, goldenOnMain, nanRows, occurrencesOf, plant, said, show,
  stepHashesOf, withPlant, worldOf, type JsonObject,
} from './helpers.ts';

withPlant();
prebuild(['release']);
withBase();

const WITHIN = 1.05;

describe(`${CRITERIA.goldens} the fixtures step the same twice, and a world with nothing disabled steps and writes as on main`, () => {
  it(`${CRITERIA.goldens} two runs of each fixture give the same step hashes and lists, and the worlds of the cross-machine goldens on main keep every step hash and write the merge base's lists`, () => {
    const goldens = [goldenOnMain('2010'), goldenOnMain('2012')];
    const failures: string[] = [];
    const calls = FIXTURES.map((name) => bake(worldOf(name), STEPS));
    const [first, second] = [plant(calls), plant(calls)];
    FIXTURES.forEach((name, i) => {
      const what = `worlds/${name}.json`;
      const [a, b] = [stepHashesOf(first[i], `${what}, first run`), stepHashesOf(second[i], `${what}, second run`)];
      if (a.length !== STEPS + 1) failures.push(`${what}: ${a.length} step hashes for ${STEPS} steps, not ${STEPS + 1}`);
      failures.push(...firstDifference(a, b, 'in the first run', 'in the second', what));
      const [listA, listB] = [JSON.stringify(occurrencesOf(first[i], what)), JSON.stringify(occurrencesOf(second[i], what))];
      if (listA !== listB) failures.push(`${what}: the two runs write different lists; fault {kind: nan} rows ${said(nanRows(first[i], what))} in the first and ${said(nanRows(second[i], what))} in the second`);
    });
    const goldenCalls: JsonObject[] = goldens.map((g) => bake(g.world, g.stepHashes.length - 1));
    const here = ask(goldenCalls);
    const base = askBase(goldenCalls);
    expect([here.problem, base.problem], 'this checkout\'s release deep-physics and the merge base\'s both bake the goldens\' worlds').toEqual(['', '']);
    goldens.forEach((g, i) => {
      const what = `${g.name}'s world, ${g.stepHashes.length - 1} steps`;
      failures.push(...firstDifference(stepHashesOf(here.replies[i], what), g.stepHashes, 'on this build', 'in the golden on main', what));
      const [mine, theirs] = [occurrencesOf(here.replies[i], what), occurrencesOf(base.replies[i], `${what}, on the merge base`)];
      const at = [...Array(Math.max(mine.length, theirs.length)).keys()].find((k) => JSON.stringify(mine[k]) !== JSON.stringify(theirs[k]));
      if (at !== undefined) failures.push(`${what}: occurrence ${at} is ${show(mine[at])} on this build and ${show(theirs[at])} on the merge base ${base.sha.slice(0, 12)} (${mine.length} and ${theirs.length} rows)`);
      if (here.replies[i]?.['occurrences_hash'] !== base.replies[i]?.['occurrences_hash']) failures.push(`${what}: occurrences_hash ${show(here.replies[i]?.['occurrences_hash'])} on this build and ${show(base.replies[i]?.['occurrences_hash'])} on the merge base`);
    });
    expect(failures, `the fixtures twice, and the goldens' worlds against main:\n  ${failures.join('\n  ')}`).toEqual([]);
  },
  // deadline: three builds of deep-physics, the merge base's in its own checkout
  BASE_TIMEOUT);
});

describe(`${CRITERIA.budget} the step's p95 on #2012's pile of twelve boxes and a ball, against the merge base`, () => {
  it(`${CRITERIA.budget} each of five runs' step p95 on the pile, over the merge base's run beside it, reads within ${WITHIN} on a reference Mac at rest`, async () => {
    const pile = goldenOnMain('2012');
    const { sha, bin } = baseBin();
    const steps = pile.stepHashes.length - 1;
    const report = budgetReport({ world: pile.world, steps, reference_mac: { app: true, web: false }, before: bin });
    const { app, before, after } = stepTimes(report);
    expect(before !== null && after !== null, `the report lists five runs' step p95 on the merge base's build and on this one: ${show(app)}`).toBe(true);
    const ratios = after!.p95.map((p, i) => p / before!.p95[i]!);
    const { judgeLimit, fingerprint } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as {
      judgeLimit: (o: unknown) => { status: string; reason?: string }; fingerprint: () => unknown;
    };
    const v = judgeLimit({ limit: WITHIN, runs: ratios, fingerprint: fingerprint(), loads: app['loads'] });
    const told = `p95 ${after!.p95.map((x) => x.toFixed(4)).join(', ')} ms here and ${before!.p95.map((x) => x.toFixed(4)).join(', ')} ms on the merge base ${sha.slice(0, 12)}; ratios ${ratios.map((x) => x.toFixed(3)).join(', ')} against ${WITHIN}: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(`the pile's step, ${steps} steps, five runs each: ${told}`);
    expect(v.status, `${v.status === 'INCONCLUSIVE' ? 'INCONCLUSIVE: a reading, not a budget result, and not a pass: ' : ''}${told}`).toBe('PASS');
  },
  // deadline: the merge base's release build and the budget script's release build and timed runs
  BASE_TIMEOUT);
});
