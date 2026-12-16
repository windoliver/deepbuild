import { describe, expect, it } from 'vitest';
import {
  appRun, declaredOf, everyOf, failsNaming, firstStepHolding, modeFailures, none, once, runFor, show, str, type AppRun, type Example, type Run,
} from '../945/helpers.ts';
import { SEEK_STEPS, botFailures, goldenFailures, isObject, seekFailures, type Checkpoints, type GoldenSide, type SeekSide } from '../945/judges.ts';
import { effectsCorpus, effectsExamples, effectsRows, world } from './helpers.ts';
import { LEAST, MODULE, notFailedFailures } from './judges.ts';

interface Played { example: Example; run: Run; withBot: AppRun; withoutBot: AppRun; seeks: SeekSide[] }

const played = once((): Played[] => {
  const examples = effectsExamples();
  expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
  const corpus = effectsCorpus();
  return examples.map((example) => {
    const run = runFor(corpus, example, `the ${MODULE} examples`);
    const steps = Math.max(example.steps, SEEK_STEPS[2]) + everyOf(example);
    const withBot = appRun(example, run.bot.track, { steps, seeks: SEEK_STEPS.map((s) => s - 1), world: world() }, `${example.name}, on its bot's recorded track`);
    const withoutBot = appRun(example, [], { steps: example.steps, world: world() }, `${example.name}, with no bot`);
    return { example, run, withBot, withoutBot, seeks: withBot.seeks.map((s) => ({ to: s.to + 1, at: s.at, deepHash: s.deepHash })) };
  });
});

const partOpen = (run: Run, part: string, verdict: unknown): string[] => (verdict === 'PASS' ? [] : [`${run.name}: its corpus run's ${part} part reads ${show(verdict ?? null)}: ${run.failures.join(' | ') || 'it names no failure'}`]);
const storedGolden = (example: Example): GoldenSide => {
  const golden = declaredOf(example).golden;
  return { step: golden['step'], deepHash: isObject(golden['deep_hash']) ? golden['deep_hash'] : {}, frame: golden['frame'] };
};

const PLAY: Checkpoints = { game: new Map([[0, 'a0'], [180, 'b1'], [300, 'c2'], [600, 'd3']]) };
const SOUGHT: SeekSide[] = [{ to: 150, at: 180, deepHash: { game: 'b1' } }, { to: 300, at: 300, deepHash: { game: 'c2' } }, { to: 600, at: 600, deepHash: { game: 'd3' } }];

describe(`AC1 #1071.8b4680d4 each ${MODULE} example passes #945's proof on this core`, () => {
  it(`AC1 #1071.8b4680d4 each ${MODULE} example plays its declared steps, its seeks to steps 150, 300 and 600 equal play by full-state hash, and its golden at its golden step matches as evaluated data, its deep hash and its object-ID frame hash`, () => {
    failsNaming(seekFailures('effects_01_idea', ['game'], PLAY, [{ ...SOUGHT[0]!, deepHash: { game: 'zz' } }, SOUGHT[1]!, SOUGHT[2]!], 'a planted run'), ['effects_01_idea', 'step 150'], 'a planted seek that differs from play');
    const stored: GoldenSide = { step: 300, deepHash: { game: 'c2' }, frame: 'f1' };
    failsNaming(goldenFailures('effects_01_idea', ['game'], stored, PLAY, { ...stored, frame: 'f2' }), ['effects_01_idea', 'object-ID frame'], 'a planted run whose frame differs');
    none(played().flatMap(({ example, run, withBot, seeks }) => [
      ...(run.played >= example.steps && run.exit === 0 ? [] : [`${example.name}: its corpus run played ${run.played} of ${example.steps} steps and exited ${show(run.exit ?? null)}`]),
      ...partOpen(run, 'seek', run.seek.verdict),
      ...seekFailures(example.name, example.logicItems, withBot.checkpoints, seeks, 'this suite\'s own run'),
      ...seekFailures(example.name, example.logicItems, withBot.checkpoints, run.seek.seeks, 'its corpus run'),
      ...run.seek.seeks.filter((s) => s.from > s.to).map((s) => `${example.name}: its corpus run's seek to step ${s.to} restored the checkpoint at step ${s.from}, after it`),
      ...partOpen(run, 'golden', run.golden.verdict),
      ...goldenFailures(example.name, example.logicItems, storedGolden(example), withBot.checkpoints, { step: run.golden.step, deepHash: run.golden.deepHash, frame: run.golden.frame }),
    ]), `each ${MODULE} example's steps, seeks and golden`);
  });

  it(`AC1 #1071.8b4680d4 each ${MODULE} example's bot reaches its end state and no run without it does, logic.determinism passes on this machine, and its cross_machine and web modes are listed in its row and its run as #945 lists them, never FAIL`, () => {
    const side = { steps: 600, withBot: 142, withoutBot: 0, writers: ['bot'], goal: 'won', ranGoal: 'won', ranStep: 142 };
    failsNaming(botFailures('effects_01_idea', side), ['effects_01_idea', 'without its bot'], 'a planted end state that holds with no bot');
    failsNaming(notFailedFailures('effects_01_idea', 'its run', 'web', 'FAIL'), ['effects_01_idea', 'web'], 'a planted run whose web mode failed');
    none(notFailedFailures('effects_01_idea', 'its run', 'web', 'BLOCKED'), 'a planted run whose web mode is BLOCKED');
    const rows = effectsRows();
    none(played().flatMap(({ example, run, withBot, withoutBot }) => {
      const goal = declaredOf(example).goal;
      const when = str(goal['when'], `${example.name}'s goal's when`);
      const row = rows.find((r) => r.name === example.name)!;
      return [
        ...partOpen(run, 'bot', run.bot.verdict),
        ...botFailures(example.name, {
          steps: example.steps, withBot: firstStepHolding(withBot, when), withoutBot: firstStepHolding(withoutBot, when),
          writers: run.bot.track.map((entry) => entry['writer'] ?? null), goal: goal['name'], ranGoal: run.bot.goal, ranStep: run.bot.step,
        }),
        ...partOpen(run, 'logic.determinism', run.sameMachine.verdict),
        ...modeFailures(run.name, 'its run', run.crossMachine, 'cross_machine'), ...notFailedFailures(run.name, 'its run', 'cross_machine', run.crossMachine.verdict),
        ...modeFailures(run.name, 'its run', run.web, 'web'), ...notFailedFailures(run.name, 'its run', 'web', run.web.verdict),
        ...modeFailures(row.name, 'its row', row.crossMachine, 'cross_machine'), ...notFailedFailures(row.name, 'its row', 'cross_machine', row.crossMachine.verdict),
        ...modeFailures(row.name, 'its row', row.web, 'web'), ...notFailedFailures(row.name, 'its row', 'web', row.web.verdict),
      ];
    }), `each ${MODULE} example's bot, logic.determinism and modes`);
  });
});
