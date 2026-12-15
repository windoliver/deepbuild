import { describe, expect, it } from 'vitest';
import {
  INSTALLED_GALLERY, PLANTED, appRun, batchesOf, corpusRun, coverageOf, declarationFailures, declaredOf, everyOf, examplesOf, expectedEntries, failsNaming,
  firstParty, firstStepHolding, listingOf, none, obj, once, runFor, show, str, type Example, type Run,
} from '../945/helpers.ts';
import { botFailures, goldenFailures, isObject, usedFailures, wasmImports, type Stored } from '../945/judges.ts';

const DASH = 'logic_19_dash';
const TILES_IMPORT = 'lib:tiles.lib@1';
const NAMED_EXPORTS = ['nav.lib@1.clamp', 'nav.lib@1.follow', 'nav.lib@1.funnel', 'nav.lib@1.path', 'tiles.lib@1.fill', 'tiles.lib@1.retile'] as const;

const installed = once((): Example[] => examplesOf(INSTALLED_GALLERY, {}, 'the installed ladder'));

const programsNamed = (example: Example): string[] => example.logicItems.map((id) => {
  const params = obj(obj(obj(example.document['items'], `${example.name}'s items`)[id], `${example.name}: ${id}`)['params'], `${example.name}: ${id}.params`);
  return str(params['program'], `${example.name}: ${id}.params.program`);
});
const importedModules = (example: Example): string[] => {
  const named = programsNamed(example);
  return example.programs.filter((p) => named.includes(p.sha)).flatMap((p) => wasmImports(p.bytes).map((i) => i.module));
};
const importersOf = (examples: readonly Example[], module: string): string[] => examples.filter((e) => importedModules(e).includes(module)).map((e) => e.name);

const heldFailures = (example: Example, run: Run): string[] => {
  const goal = declaredOf(example).goal['name'];
  return [
    ...(run.played >= example.steps ? [] : [`${example.name}: its corpus run played ${run.played} of ${example.steps} steps`]),
    ...(run.bot.verdict === 'PASS' && run.bot.goal === goal ? [] : [`${example.name}: its corpus run's bot part reads ${show(run.bot.verdict ?? null)} for the goal ${show(run.bot.goal ?? null)}, not PASS for ${show(goal ?? null)}: ${run.failures.join(' | ') || 'it names no failure'}`]),
    ...(run.golden.verdict === 'PASS' ? [] : [`${example.name}: its corpus run's golden part reads ${show(run.golden.verdict ?? null)}: ${run.failures.join(' | ') || 'it names no failure'}`]),
  ];
};

const playedFailures = (example: Example, run: Run): string[] => {
  const { goal, golden } = declaredOf(example);
  const when = str(goal['when'], `${example.name}'s goal's when`);
  const steps = example.steps + everyOf(example);
  const withBot = appRun(example, run.bot.track, { steps }, `${example.name}, on its bot's recorded track`);
  const withoutBot = appRun(example, [], { steps: example.steps }, `${example.name}, with no bot`);
  return [
    ...botFailures(example.name, {
      steps: example.steps, withBot: firstStepHolding(withBot, when), withoutBot: firstStepHolding(withoutBot, when),
      writers: run.bot.track.map((entry) => entry['writer'] ?? null), goal: goal['name'], ranGoal: run.bot.goal, ranStep: run.bot.step,
    }),
    ...goldenFailures(
      example.name, example.logicItems,
      { step: golden['step'], deepHash: isObject(golden['deep_hash']) ? golden['deep_hash'] : {}, frame: golden['frame'] },
      withBot.checkpoints,
      { step: run.golden.step, deepHash: run.golden.deepHash, frame: run.golden.frame },
    ),
  ];
};

describe('#5662 the ladder covers nav.lib@1 and tiles.lib@1 by stored bytes, and both examples play', () => {
  it('#5662.96bf2a56 tests/acceptance/945/coverage.test.ts passes on main: every counted kind and every first-party library export, nav.lib@1\'s and tiles.lib@1\'s included, is used by an example\'s stored bytes, and deep_kinds coverage reads PASS with nothing uncovered', () => {
    const planted: Stored = { name: DASH, hash: DASH, lines: 80, uses: { kinds: ['logic@1'], exports: [] } };
    failsNaming(usedFailures(['nav.lib@1.path'], [planted], [{ entry: 'nav.lib@1.path', examples: [], smallest: null }]), ['nav.lib@1.path', 'no example uses it'], 'a planted ladder whose nav.lib@1 example counts no export');

    const examples = installed();
    const listing = listingOf({}, 'the installed build');
    const expected = expectedEntries(listing, batchesOf(INSTALLED_GALLERY), firstParty());
    expect(NAMED_EXPORTS.filter((e) => !expected.exports.includes(e)), 'the first-party interfaces declare the six exports the issue names').toEqual([]);
    const report = coverageOf({}, 'the installed ladder');
    expect(report.moduleSet, 'the coverage report is on this core\'s module-set digest').toBe(listing.moduleSet);
    none(usedFailures(expected.all, examples, report.entries), 'each counted entry, against the examples whose stored bytes use it');
    expect([report.verdict, report.uncovered], 'the coverage report passes with nothing uncovered').toEqual(['PASS', []]);
  });

  it('#5662.c6387fdb logic_19_dash and the one installed example whose stored program imports lib:tiles.lib@1 each play to their goal under their bot and hold their golden in corpus_run', () => {
    const examples = installed();
    const tiles = importersOf(examples, TILES_IMPORT);
    expect(tiles, `exactly one installed ladder example's stored program imports from ${TILES_IMPORT}`).toHaveLength(1);
    const dash = examples.find((e) => e.name === DASH);
    expect(dash?.name, `${DASH} is an installed ladder example`).toBe(DASH);
    const chosen = [dash!, examples.find((e) => e.name === tiles[0])!];
    none(chosen.flatMap(declarationFailures), 'each example\'s declared span, golden, goal and bot');

    const nothing = corpusRun({ startupPlanted: PLANTED.corpusPlaysNothing }, {}, 'the installed ladder, by the planted runner that plays nothing');
    failsNaming(chosen.flatMap((e) => heldFailures(e, runFor(nothing, e, 'the planted runner'))), [DASH, 'played 0 of'], 'the planted runner that plays nothing and reports success');

    const corpus = corpusRun({}, {}, 'the installed ladder');
    none(chosen.flatMap((e) => {
      const run = runFor(corpus, e, 'the installed ladder');
      return [...heldFailures(e, run), ...playedFailures(e, run)];
    }), 'each example\'s corpus run, and this suite\'s own plays with and without its bot');
  });
});
