import { describe, expect, it } from 'vitest';
import {
  AC, COUNT, COUNTER, CROSS_MACHINE_ASK, FIXTURE_GOLDEN_STEP, FIXTURE_STEPS, HEX64, INSTALLED_GALLERY, PLANTED, WEB_ASK, appRun, corpusRun, declaredOf,
  everyOf, examplesOf, failsNaming, firstStepHolding, fixtureAsExample, ladderOf, listingOf, logicCalls, modeFailures, none, once, pieceOf, rawRunRead, runFor, runRead, show,
  str, useTemp, writeFixtureGallery, type AppRun, type CorpusRun, type Example, type JsonObject, type Row, type Run, type World,
} from './helpers.ts';
import {
  SEEK_STEPS, botFailures, isObject, firstTwelveFailures, goldenFailures, seekFailures, verifiedFailures, type Checkpoints, type GoldenSide, type SeekSide,
} from './judges.ts';

const temp = useTemp();

const twelve = once((): Example[] => {
  const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
  none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
  return examples;
});
const corpus = once((): CorpusRun => {
  twelve();
  const ran = corpusRun({}, {}, 'the installed ladder');
  expect(ran.moduleSet, 'the corpus run is on this core\'s module-set digest, as deep_kinds list gives it').toBe(listingOf({}, 'the installed build').moduleSet);
  return ran;
});

interface Played { example: Example; run: Run; withBot: AppRun; withoutBot: AppRun; seeks: SeekSide[] }
const playedBy = (example: Example, run: Run, world: World, what: string): Played => {
  const steps = Math.max(example.steps, SEEK_STEPS[2]) + everyOf(example);
  const withBot = appRun(example, run.bot.track, { steps, seeks: SEEK_STEPS.map((s) => s - 1), world }, `${what}, on its bot's recorded track`);
  const withoutBot = appRun(example, [], { steps: example.steps, world }, `${what}, with no bot`);
  return { example, run, withBot, withoutBot, seeks: withBot.seeks.map((s) => ({ to: s.to + 1, at: s.at, deepHash: s.deepHash })) };
};
const played = once((): Played[] => twelve().map((example) => playedBy(example, runFor(corpus(), example, 'the installed ladder'), {}, 'the installed ladder')));

const storedGolden = (example: Example): GoldenSide => {
  const golden = declaredOf(example).golden;
  return { step: golden['step'], deepHash: isObject(golden['deep_hash']) ? golden['deep_hash'] : {}, frame: golden['frame'] };
};
const ranGolden = (run: Run): GoldenSide => ({ step: run.golden.step, deepHash: run.golden.deepHash, frame: run.golden.frame });
const partOpen = (run: Run, part: string, verdict: unknown): string[] => (verdict === 'PASS' ? [] : [`${run.name}: its corpus run's ${part} part reads ${show(verdict ?? null)}: ${run.failures.join(' | ') || 'it names no failure'}`]);
const goalOf = (example: Example): { name: string; when: string } => {
  const goal = declaredOf(example).goal;
  return { name: str(goal['name'], `${example.name}'s goal name`), when: str(goal['when'], `${example.name}'s goal's when`) };
};
const botSide = (p: Played): Parameters<typeof botFailures>[1] => {
  const goal = goalOf(p.example);
  return {
    steps: p.example.steps, withBot: firstStepHolding(p.withBot, goal.when), withoutBot: firstStepHolding(p.withoutBot, goal.when),
    writers: p.run.bot.track.map((entry) => entry['writer'] ?? null), goal: goal.name, ranGoal: p.run.bot.goal, ranStep: p.run.bot.step,
  };
};

const FIXTURE = { name: 'logic_91_counter', title: 'A counter' } as const;
interface Fixture { dir: string; world: World; example: Example; corpus: CorpusRun; run: Run; own: Played; deep: string; frame: string }
const fixture = once((): Fixture => {
  const dir = temp('fixture');
  const world: World = { gallery: dir };
  const unset = writeFixtureGallery(dir, [FIXTURE]);
  const first = corpusRun(world, {}, 'the fixture example, its golden not yet set');
  const before = fixtureAsExample(unset, FIXTURE.name, world, 'the fixture example');
  const blank = runFor(first, before, 'the fixture example, its golden not yet set');
  const own = playedBy(before, blank, world, 'the fixture example');
  const deep = own.withBot.checkpoints[COUNTER]?.get(FIXTURE_GOLDEN_STEP);
  expect(deep, `this suite's own play of the fixture takes a checkpoint at its golden step ${FIXTURE_GOLDEN_STEP}`).toBeDefined();
  expect(blank.golden.deepHash[COUNTER], 'the fixture\'s run reports the full-state hash this suite\'s own play reaches at its golden step').toBe(deep);
  expect(blank.golden.verdict, 'a golden whose stored deep hash and frame hash are all zeros doesn\'t pass').toBe('FAIL');
  const frame = str(blank.golden.frame, 'the object-ID frame hash the fixture\'s run took at its golden step');
  expect(frame, 'the frame hash is a SHA-256').toMatch(HEX64);
  const set = writeFixtureGallery(dir, [{ ...FIXTURE, golden: { deepHash: deep!, frame } }]);
  const run = corpusRun(world, {}, 'the fixture example');
  const example = fixtureAsExample(set, FIXTURE.name, world, 'the fixture example');
  return { dir, world, example, corpus: run, run: runFor(run, example, 'the fixture example'), own: { ...own, example }, deep: deep!, frame };
});
const rowOf = (rows: readonly Row[], name: string, what: string): Row => {
  const row = rows.find((r) => r.name === name);
  if (!row) return expect.fail(`${what}: ${name} is listed (listed: ${rows.map((r) => r.name).join(', ') || 'none'})`);
  return row;
};
const withParts = (run: Run, change: (raw: JsonObject) => void): JsonObject => {
  const raw = JSON.parse(JSON.stringify(run.raw)) as JsonObject;
  change(raw);
  return raw;
};
const setMode = (raw: JsonObject, mode: string, verdict: string): void => { (raw['determinism'] as JsonObject)[mode] = { verdict }; };

const PLAY: Checkpoints = { game: new Map([[0, 'a0'], [180, 'b1'], [300, 'c2'], [600, 'd3']]) };
const STILL: Checkpoints = { game: new Map([[0, 'a0'], [180, 'a0'], [300, 'a0'], [600, 'a0']]) };
const SOUGHT: SeekSide[] = [{ to: 150, at: 180, deepHash: { game: 'b1' } }, { to: 300, at: 300, deepHash: { game: 'c2' } }, { to: 600, at: 600, deepHash: { game: 'd3' } }];

describe(`${AC[2]} every example passes on this core: its seeks, its golden and its bot, and a host clock fails logic.determinism`, () => {
  it(`${AC[2]} every example's seeks to steps 150, 300 and 600 equal play by full-state hash, in its corpus run's record and in a play this suite starts on its recorded track`, () => {
    none(seekFailures('logic_01_idea', ['game'], PLAY, SOUGHT, 'a planted run'), 'planted seeks that equal play');
    failsNaming(seekFailures('logic_01_idea', ['game'], PLAY, [{ ...SOUGHT[0]!, deepHash: { game: 'zz' } }, SOUGHT[1]!, SOUGHT[2]!], 'a planted run'), ['logic_01_idea', 'step 150'], 'a planted seek that restores arrays only');
    failsNaming(seekFailures('logic_01_idea', ['game'], PLAY, SOUGHT.slice(0, 2), 'a planted run'), ['no seek to step 600'], 'a planted run with no seek to 600');
    failsNaming(seekFailures('logic_01_idea', ['game'], STILL, SOUGHT.map((s) => ({ ...s, deepHash: { game: 'a0' } })), 'a planted run'), ['proves nothing'], 'a planted play that never moved');
    none(played().flatMap(({ example, run, withBot, seeks }) => [
      ...(run.played >= example.steps && run.exit === 0 ? [] : [`${example.name}: its corpus run played ${run.played} of ${example.steps} steps and exited ${show(run.exit ?? null)}`]),
      ...partOpen(run, 'seek', run.seek.verdict),
      ...seekFailures(example.name, example.logicItems, withBot.checkpoints, seeks, 'this suite\'s own run'),
      ...seekFailures(example.name, example.logicItems, withBot.checkpoints, run.seek.seeks, 'its corpus run'),
      ...run.seek.seeks.filter((s) => s.from > s.to).map((s) => `${example.name}: its corpus run's seek to step ${s.to} restored the checkpoint at step ${s.from}, after it`),
    ]), 'each example\'s seeks against play');
  });

  it(`${AC[2]} every example's golden at its golden step matches as evaluated data: its stored deep hash is the full-state hash this suite's own play reaches there, and its run's deep hash and object-ID frame hash are its golden's`, () => {
    const stored: GoldenSide = { step: 300, deepHash: { game: 'c2' }, frame: 'f1' };
    none(goldenFailures('logic_01_idea', ['game'], stored, PLAY, stored), 'a planted golden that matches');
    failsNaming(goldenFailures('logic_01_idea', ['game'], stored, PLAY, { ...stored, frame: 'f2' }), ['logic_01_idea', 'object-ID frame'], 'a planted run whose frame differs');
    failsNaming(goldenFailures('logic_01_idea', ['game'], { ...stored, deepHash: { game: 'zz' } }, PLAY, stored), ['logic_01_idea', 'deep hash', 'step 300'], 'a planted golden whose deep hash no play reaches');
    failsNaming(goldenFailures('logic_01_idea', ['game'], { ...stored, step: 150 }, PLAY, { ...stored, step: 150 }), ['no checkpoint step'], 'a planted golden step off the checkpoints');
    none(played().flatMap(({ example, run, withBot }) => [
      ...partOpen(run, 'golden', run.golden.verdict),
      ...goldenFailures(example.name, example.logicItems, storedGolden(example), withBot.checkpoints, ranGolden(run)),
    ]), 'each example\'s golden');
  });

  it(`${AC[2]} a golden is matched on both of its values and never as a picture: a fixture example whose stored deep hash, or whose stored object-ID frame hash, is off by one digit fails its golden part, naming the example`, () => {
    const good = fixture();
    expect([good.run.golden.verdict, good.run.seek.verdict, good.run.bot.verdict], `the fixture's golden, seek and bot parts pass once its golden holds what its run reaches: ${good.run.failures.join(' | ')}`).toEqual(['PASS', 'PASS', 'PASS']);
    none(goldenFailures(FIXTURE.name, [COUNTER], storedGolden(good.example), good.own.withBot.checkpoints, ranGolden(good.run)), 'the fixture\'s golden');
    const flip = (hex: string): string => `${hex.slice(0, -1)}${hex.endsWith('0') ? '1' : '0'}`;
    for (const [what, golden] of [['deep hash', { deepHash: flip(good.deep), frame: good.frame }], ['object-ID frame hash', { deepHash: good.deep, frame: flip(good.frame) }]] as const) {
      const dir = temp('golden-off');
      const world: World = { gallery: dir };
      const off = writeFixtureGallery(dir, [{ ...FIXTURE, golden }]);
      const ran = corpusRun(world, {}, `the fixture with its golden's ${what} off`);
      const run = runFor(ran, fixtureAsExample(off, FIXTURE.name, world, 'the fixture'), `the fixture with its golden's ${what} off`);
      expect(run.golden.verdict, `a golden whose ${what} is off by one digit fails`).toBe('FAIL');
      failsNaming(run.failures, ['golden', FIXTURE.name], `the run of a golden whose ${what} is off`);
      const row = rowOf(ladderOf({ ...world, corpusRuns: [run.raw] }, 'the listing after that run'), FIXTURE.name, 'the listing after that run');
      expect([row.status, String(row.reason).includes('golden')], `the example is listed unverified, its reason naming its golden: ${show(row.raw, 500)}`).toEqual(['unverified', true]);
    }
  });

  it(`${AC[2]} every example's bot reaches its end state: its recorded track, every entry the bot's, reaches its goal in a play this suite starts, at the step its run says, and no run without the bot reaches it`, () => {
    const side = { steps: 600, withBot: 142, withoutBot: null, writers: ['bot', 'bot'], goal: 'won', ranGoal: 'won', ranStep: 142 };
    none(botFailures('logic_01_idea', side), 'a planted bot that reaches its end state');
    failsNaming(botFailures('logic_01_idea', { ...side, withoutBot: 0 }), ['logic_01_idea', 'without its bot'], 'a planted end state that holds with no bot');
    failsNaming(botFailures('logic_01_idea', { ...side, withBot: null, ranStep: null }), ['doesn\'t reach its end state'], 'a planted bot that never arrives');
    failsNaming(botFailures('logic_01_idea', { ...side, writers: ['bot', 'you'] }), ['not by its bot'], 'a planted track the working agent wrote into');
    failsNaming(botFailures('logic_01_idea', { ...side, writers: [] }), ['recorded no entry'], 'a planted run that ran nothing');
    none(played().flatMap((p) => [...partOpen(p.run, 'bot', p.run.bot.verdict), ...botFailures(p.example.name, botSide(p))]), 'each example\'s bot and end state');
  });

  it(`${AC[2]} a planted example whose logic reads a host clock fails logic.determinism, naming the example and the first step that differs, and is listed unverified`, () => {
    const good = fixture();
    expect(good.run.sameMachine.verdict, `without the host clock the fixture's logic.determinism passes on this machine: ${good.run.failures.join(' | ')}`).toBe('PASS');
    expect(good.run.failures.filter((f) => f.includes('logic.determinism')), 'and its run names no logic.determinism failure').toEqual([]);
    const clocked = corpusRun({ ...good.world, scenarioPlanted: PLANTED.hostClock }, {}, 'the fixture, its logic reading the wall clock');
    const run = runFor(clocked, good.example, 'the fixture, its logic reading the wall clock');
    expect(run.sameMachine.verdict, 'logic.determinism fails the example that reads a host clock').toBe('FAIL');
    const [base] = logicCalls([{ call: 'determinism', piece: pieceOf(good.example), track: good.run.bot.track, steps: FIXTURE_STEPS, at_times: [FIXTURE_GOLDEN_STEP / 60] }], PLANTED.hostClock, 'the logic module\'s own logic.determinism of the fixture under the host clock');
    expect(base!['verdict'], `the logic module's own check fails the fixture under the host clock: ${show(base, 600)}`).toBe('FAIL');
    const differing = (Array.isArray(base!['failures']) ? base!['failures'] : []).map((f) => (isObject(f) ? f['step'] : null)).filter((s): s is number => typeof s === 'number');
    expect(differing.length, 'the logic module\'s own check names the steps that differ').toBeGreaterThan(0);
    const first = Math.min(...differing);
    expect(first, 'a clock read after every step differs from the first step on').toBe(0);
    failsNaming(run.failures, ['logic.determinism', FIXTURE.name, `step ${first}`], 'the run of the example that reads a host clock');
    const rows = ladderOf({ ...good.world, corpusRuns: [run.raw] }, 'the listing after that run');
    const row = rowOf(rows, FIXTURE.name, 'the listing after that run');
    expect([row.status, row.verdict === 'PASS', String(row.reason).includes('logic.determinism')], `the example is listed unverified, its reason naming logic.determinism: ${show(row.raw, 500)}`).toEqual(['unverified', false, true]);
    none(verifiedFailures(rows, [runRead(run)], clocked.moduleSet), 'the listing after that run');
  });
});

describe(`${AC[3]} verified means played: a short run is INCONCLUSIVE and unverified, whatever the runner or the listing says`, () => {
  it(`${AC[3]} an example whose last corpus run played fewer steps than it declares is INCONCLUSIVE and listed unverified, naming the example and its count`, () => {
    const row = { name: 'logic_01_idea', hash: 'h', steps: 600, status: 'verified', verdict: 'PASS', reason: undefined, played: 599 };
    const parts = { seek: 'PASS', golden: 'PASS', bot: 'PASS', 'logic.determinism': 'PASS', cross_machine: 'PASS', web: 'PASS' } as const;
    failsNaming(verifiedFailures([row], [{ example: 'h', moduleSet: 'd', played: 599, parts }], 'd'), ['logic_01_idea', '599 of 600 steps'], 'a planted row verified on a short run');
    failsNaming(verifiedFailures([row], [], 'd'), ['logic_01_idea', 'no run on this digest'], 'a planted row verified on no run');
    none(verifiedFailures([row], [{ example: 'h', moduleSet: 'd', played: 600, parts }], 'd'), 'a planted row verified on a whole run that passed every part');
    failsNaming(verifiedFailures([row], [{ example: 'h', moduleSet: 'd', played: 600, parts: { ...parts, web: 'BLOCKED' } }], 'd'), ['logic_01_idea', 'web'], 'a planted row verified with a mode BLOCKED');

    const good = fixture();
    expect(good.run.played, 'the fixture\'s own run played its 600 declared steps').toBe(FIXTURE_STEPS);
    const short = withParts(good.run, (raw) => { raw['played'] = FIXTURE_STEPS - 1; });
    const elsewhere = withParts(good.run, (raw) => { raw['module_set'] = `d1:${'0'.repeat(64)}`; });
    const shortRows = ladderOf({ ...good.world, corpusRuns: [good.run.raw, short] }, 'the listing after a run of 599 of 600 steps');
    const listed = rowOf(shortRows, FIXTURE.name, 'the listing after a run of 599 of 600 steps');
    expect([listed.status, listed.verdict, listed.played], `the example is listed unverified and INCONCLUSIVE with 599 played: ${show(listed.raw, 500)}`).toEqual(['unverified', 'INCONCLUSIVE', FIXTURE_STEPS - 1]);
    expect(String(listed.reason), 'its reason names its count').toContain(`${FIXTURE_STEPS - 1} of ${FIXTURE_STEPS} steps`);
    none(verifiedFailures(shortRows, [runRead(good.run), { ...runRead(good.run), played: FIXTURE_STEPS - 1 }], good.corpus.moduleSet), 'the listing after a short run');
    const missing = rowOf(ladderOf({ ...good.world, corpusRuns: [elsewhere] }, 'the listing with no run on this digest'), FIXTURE.name, 'the listing with no run on this digest');
    expect([missing.status, missing.verdict], `with no run on this digest the example is not run and INCONCLUSIVE: ${show(missing.raw, 500)}`).toEqual(['not_run', 'INCONCLUSIVE']);
    const whole = rowOf(ladderOf({ ...good.world, corpusRuns: [short, good.run.raw] }, 'the listing after the whole run'), FIXTURE.name, 'the listing after the whole run');
    expect(String(whole.reason ?? ''), 'a later whole run takes the count out of the reason').not.toContain(`of ${FIXTURE_STEPS} steps`);
  });

  const nothing = once((): { corpus: CorpusRun; first: Example; run: Run } => {
    const first = twelve().find((e) => e.ladder.module === 'logic' && e.ladder.number === 1)!;
    expect(first.steps, `${first.name} declares 600 steps`).toBe(600);
    expect(runFor(corpus(), first, 'the installed ladder').played, `the runner as shipped plays ${first.name}'s 600 steps`).toBeGreaterThanOrEqual(600);
    const planted = corpusRun({ startupPlanted: PLANTED.corpusPlaysNothing }, {}, 'the installed ladder, by the planted runner');
    return { corpus: planted, first, run: runFor(planted, first, 'the installed ladder, by the planted runner') };
  });

  it(`${AC[3]} a planted corpus runner that plays 0 of 600 declared steps and reports success leaves logic_01_<idea> listed unverified with "0 of 600 steps"`, () => {
    const { corpus: planted, first, run } = nothing();
    expect([run.played, run.exit], `the planted runner plays 0 steps of ${first.name} and reports success`).toEqual([0, 0]);
    const rows = ladderOf({ corpusRuns: planted.runs.map((r) => r.raw) }, 'the listing after the planted runner');
    const row = rowOf(rows, first.name, 'the listing after the planted runner');
    expect([row.status, row.verdict], `${first.name} is listed unverified and INCONCLUSIVE: ${show(row.raw, 500)}`).toEqual(['unverified', 'INCONCLUSIVE']);
    expect(String(row.reason), `${first.name}'s reason`).toContain('0 of 600 steps');
    none(verifiedFailures(rows, planted.runs.map(runRead), planted.moduleSet), 'the listing after the planted runner');
  });

  it(`${AC[3]} a planted listing that marks it verified fails, naming the example`, () => {
    const { corpus: planted, first } = nothing();
    const rows = ladderOf({ corpusRuns: planted.runs.map((r) => r.raw), startupPlanted: PLANTED.verifiedByExit }, 'the planted listing after the planted runner');
    expect(rowOf(rows, first.name, 'the planted listing').status, `the planted listing marks ${first.name} verified`).toBe('verified');
    failsNaming(verifiedFailures(rows, planted.runs.map(runRead), planted.moduleSet), [first.name, '0 of 600 steps'], 'the listing that marks a run of 0 steps verified');
  });
});

describe('Scope: logic.determinism\'s two other modes and the verified rule', () => {
  it('Scope: of logic.determinism\'s modes, cross_machine is BLOCKED with one unblock ask naming #1090 and web is BLOCKED with one ask naming the #172 core slice until they run; both are listed per example and never count as verified', () => {
    failsNaming(modeFailures('logic_01_idea', 'a planted row', { verdict: 'BLOCKED', ask: 'run it somewhere' }, 'cross_machine'), ['logic_01_idea', CROSS_MACHINE_ASK], 'a planted ask that names no issue');
    failsNaming(modeFailures('logic_01_idea', 'a planted row', { verdict: undefined, ask: undefined }, 'web'), ['doesn\'t list web'], 'a planted row with no web mode');
    const ran = corpus();
    const runs = twelve().map((example) => runFor(ran, example, 'the installed ladder, with no lane record and no web run'));
    none(runs.flatMap((run) => [
      ...modeFailures(run.name, 'its run', run.crossMachine, 'cross_machine'), ...modeFailures(run.name, 'its run', run.web, 'web'),
      ...(run.crossMachine.verdict === 'BLOCKED' && run.web.verdict === 'BLOCKED' ? [] : [`${run.name}: with no lane record and no web run given, its modes read ${show(run.crossMachine.verdict ?? null)} and ${show(run.web.verdict ?? null)}, not BLOCKED`]),
    ]), 'each run\'s two modes');
    const rows = ladderOf({ corpusRuns: ran.runs.map((r) => r.raw) }, 'the listing after that run');
    none(runs.flatMap((run) => {
      const row = rowOf(rows, run.name, 'the listing after that run');
      return [
        ...modeFailures(run.name, 'its row', row.crossMachine, 'cross_machine'), ...modeFailures(run.name, 'its row', row.web, 'web'),
        ...(row.crossMachine.verdict === run.crossMachine.verdict && row.web.verdict === run.web.verdict ? [] : [`${run.name}: its row lists its modes as ${show(row.crossMachine.verdict ?? null)} and ${show(row.web.verdict ?? null)}, not as its run left them`]),
        ...(row.status === 'verified' || row.verdict === 'PASS' ? [`${run.name}: listed verified with a mode BLOCKED`] : []),
      ];
    }), 'each row\'s two modes');
    none(verifiedFailures(rows, ran.runs.map(runRead), ran.moduleSet), 'the listing after that run');
    const before = ladderOf({}, 'the listing before any run');
    none(before.flatMap((row) => [...modeFailures(row.name, 'its row before any run', row.crossMachine, 'cross_machine'), ...modeFailures(row.name, 'its row before any run', row.web, 'web')]), 'each row\'s two modes before any run');
    expect([WEB_ASK, CROSS_MACHINE_ASK], 'the asks name the issues the issue names').toEqual(['#172', '#1090']);
  });

  it('Scope: verified means its last corpus run on this digest played at least the steps it declares and passed every part above; otherwise it\'s listed unverified with the reason', () => {
    const good = fixture();
    const digest = good.corpus.moduleSet;
    const allPass = withParts(good.run, (raw) => { setMode(raw, 'cross_machine', 'PASS'); setMode(raw, 'web', 'PASS'); });
    const webFails = withParts(good.run, (raw) => { setMode(raw, 'cross_machine', 'PASS'); setMode(raw, 'web', 'FAIL'); });
    const read = (raw: JsonObject) => rawRunRead(raw, 'a planted record');
    const verifiedRows = ladderOf({ ...good.world, corpusRuns: [webFails, allPass] }, 'the listing after a run that passed every part');
    const verified = rowOf(verifiedRows, FIXTURE.name, 'the listing after a run that passed every part');
    expect([verified.status, verified.verdict], `a whole run that passed every part is verified: ${show(verified.raw, 500)}`).toEqual(['verified', 'PASS']);
    none(verifiedFailures(verifiedRows, [read(webFails), read(allPass)], digest), 'the listing after a run that passed every part');
    const failedRows = ladderOf({ ...good.world, corpusRuns: [allPass, webFails] }, 'the listing after a run whose web mode failed');
    const failed = rowOf(failedRows, FIXTURE.name, 'the listing after a run whose web mode failed');
    expect([failed.status, String(failed.reason).includes('web')], `the last run decides: a failed web mode is unverified, naming it: ${show(failed.raw, 500)}`).toEqual(['unverified', true]);
    none(verifiedFailures(failedRows, [read(allPass), read(webFails)], digest), 'the listing after a run whose web mode failed');
    const blockedRows = ladderOf({ ...good.world, corpusRuns: [allPass, good.run.raw] }, 'the listing after the fixture\'s own run');
    const blockedRow = rowOf(blockedRows, FIXTURE.name, 'the listing after the fixture\'s own run');
    expect(blockedRow.status, `the fixture's own run leaves its two modes BLOCKED, so it is unverified: ${show(blockedRow.raw, 500)}`).toBe('unverified');
    none(verifiedFailures(blockedRows, [read(allPass), runRead(good.run)], digest), 'the listing after the fixture\'s own run');
    expect(firstStepHolding(good.own.withBot, COUNT), 'the fixture\'s own play reaches its end state').not.toBeNull();
  });
});
