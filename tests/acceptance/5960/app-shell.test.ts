import { describe, expect, it } from 'vitest';
import { DEEPEST } from '../5904/game.ts';
import { TIMEOUT, failsNaming, inReplica, none, same, show, type Row } from '../5904/helpers.ts';
import { AC, FITTED, Script, once, played, replayOf, rowFailures, shown, type WindowPlayed } from './helpers.ts';

const titleToTheEndOfLevelTwo = (device?: 'pad' | 'presses'): Script => new Script(device)
  .activate('credits_button', 3).activate('credits_back', 1)
  .activate('levels_button', 1).activate('level_1_button', 1).act('fall')
  .activate('game_over_levels_button', 1).activate('level_1_button', 1).act('collect')
  .pause().activate('resume_button', 1).act('collect').act('finish')
  .activate('level_2_button', 2).act('collect').act('finish');
const byKeys = once(() => shown((hub) => played(hub, titleToTheEndOfLevelTwo())));

const DESIGNED_ARRAYS = ['screen', 'level', 'selected', 'unlocked', 'paused', 'opened_by', 'text_size', 'reduced_motion', 'volume', 'bindings', 'toggle', 'done', 'custom', 'focus_stack'];
const undesignedArrays = ({ arrays }: WindowPlayed): string[] => Object.keys(arrays).filter((name) => !DESIGNED_ARRAYS.includes(name))
  .map((name) => `the shell's array "${name}" is none the design gives it`);

interface Relaunched { first: WindowPlayed; second: WindowPlayed }
const playedAcrossARelaunch = (planted?: string): Promise<Relaunched> => shown(async (hub) => ({
  first: await played(hub, new Script().activate('levels_button', 1).activate('level_1_button', 1).act('collect').act('finish').activate('level_2_button', 2), { planted }),
  second: await played(hub, new Script().activate('levels_button', 1).activate('level_2_button', 2), { planted }),
}));
function lostRecords({ first, second }: Relaunched): string[] {
  const record = String(first.carry[0]?.['sha256']);
  const { unlocked, done } = second.rows[0]!;
  const entered = second.entered.at(-1);
  return [
    ...(same([unlocked, done], [[true, true], [true, false]]) ? [] : [`the profile record is lost on the relaunch: unlocked is ${show(unlocked)} and done ${show(done)} at the first step`]),
    ...(entered?.['level'] === 1 && entered['carry'] === record ? [] : [`the carry record ${record} is lost on the relaunch: the last level entered is ${show(entered)}`]),
  ];
}

const HELD_FOR = 600;
const pausedInLevelOne = (planted?: string): Promise<WindowPlayed> => shown((hub) => played(hub, new Script()
  .activate('levels_button', 1).activate('level_1_button', 1).wait(60).pause(HELD_FOR + 60)
  .activate('resume_button', 1).act('collect').wait(60), { planted }));
const levelStepBeforeThePause = ({ rows }: WindowPlayed): number => rows[rows.findIndex((r) => r.paused) - 1]!.level_step;
async function neverPaused({ rows, inputs, size }: WindowPlayed): Promise<Row[]> {
  const started = rows.find((r) => r.level_step === 1)!.step;
  const { step, ...collect } = inputs.at(-1)!;
  const presses = [...inputs.filter((i) => i['step'] < started), { step: started + rows[step - 1]!.level_step, ...collect }];
  return (await inReplica(presses, size, started + rows.at(-1)!.level_step)).rows;
}
function pauseFailures(paused: Row[], unpaused: Row[]): string[] {
  const reached = (rows: Row[], n: number): Row | undefined => rows.find((r) => r.level === 0 && r.level_step >= n);
  return Array.from({ length: paused.at(-1)!.level_step }, (_, i) => i + 1)
    .filter((n) => reached(paused, n)?.hash !== reached(unpaused, n)?.hash)
    .map((n) => `level 1's step ${n} hashes to ${String(reached(paused, n)?.hash)} in the paused run and to ${String(reached(unpaused, n)?.hash)} in one never paused`);
}

const pastTheDeepestLayer = (planted?: string): Promise<WindowPlayed> => shown((hub) => {
  const script = new Script().activate('deep_button', 4, 20);
  for (let opened = 1; opened <= DEEPEST; opened++) script.activate('deeper', 1, 20);
  return played(hub, script, { planted });
});
function ninthLayerFailures({ rows, track, refusals }: WindowPlayed): string[] {
  const step = Number(track.filter((e) => e['shell']?.['control'] === 'deeper')[DEEPEST - 1]?.['step'] ?? -1);
  const [before, after] = [rows[step - 1], rows[step]];
  if (!before || !after) return ['the ninth activation writes no entry'];
  const refusal = refusals.map((r) => [r['code'], r['step'], r['screen'], r['control'], r['modal']]);
  return [
    ...(before.layers.length === DEEPEST + 1 ? [] : [`${before.layers.length - 1} modal layers are open before step ${step}, not ${DEEPEST}`]),
    ...(after.layers.length === before.layers.length ? [] : [`the activation at step ${step} opens ${after.layers.at(-1)} as modal layer ${after.layers.length - 1}`]),
    ...(after.hash === before.hash ? [] : [`the activation at step ${step} changes the full-state hash`]),
    ...(same(refusal, [['ui.modal_depth', step, 'deep', 'deeper', 'deep']]) ? [] : [`the run's refusals are ${show(refusal)}, not ui.modal_depth at step ${step}`]),
  ];
}

describe("the game shell in the app's own window", () => {
  it(`${AC[1]} the fixture game, shown with deep show and played by keys in the app's window from the title to the end of level 2, gives at every step the screen, the focus and the full-state hash of the replica's run on the inputs the window took`, async () => {
    const run = await byKeys();
    const screens = new Set(run.rows.map((r) => r.screen ?? `level ${r.level + 1}`));
    expect([...screens].sort(), 'the journey shows each of these').toEqual(['credits', 'game_over', 'level 1', 'level 2', 'levels', 'pause', 'title']);
    expect(run.rows.at(-1), 'the journey ends on the level select with both levels done').toMatchObject({ screen: 'levels', done: [true, true] });
    none(rowFailures(run.rows, (await replayOf(run)).rows), "the app's window against the replica, row by row");
  }, TIMEOUT);

  it(`${AC[1]} a planted app that draws the screens and never loads a level's document fails, naming the level`, async () => {
    const run = await shown((hub) => played(hub, new Script().activate('levels_button', 1).activate('level_1_button', 1), { planted: 'never-loads-level' }));
    failsNaming(rowFailures(run.rows, (await replayOf(run)).rows), ['in level 1', ': level_step is'], 'the app that loads no level');
  }, TIMEOUT);

  it(`${AC[2]} the same journey by a pad and by presses in the window gives the replica's full-state hash at every step of each run, and all three runs write the same entries in the same order`, async () => {
    const keys = await byKeys();
    for (const device of ['pad', 'presses'] as const) {
      const run = await shown((hub) => played(hub, titleToTheEndOfLevelTwo(device)));
      none([...undesignedArrays(run), ...rowFailures(run.rows, (await replayOf(run)).rows)], `the app's window by ${device} against the replica`);
      expect(run.track.map((e) => e['shell']), `the entries by ${device} are the ones by keys`).toEqual(keys.track.map((e) => e['shell']));
      expect(run.at.map((v, i) => Math.abs(v - FITTED[i]!) <= 1), `the game is drawn at ${show(FITTED)}, fitted and centred in its panel, not at ${show(run.at)}`).toEqual([true, true, true, true]);
    }
  }, TIMEOUT);

  it(`${AC[2]} a planted app that keeps the focused control in the shell's arrays fails, naming the array`, async () => {
    const run = await shown((hub) => played(hub, new Script().activate('levels_button', 1), { planted: 'focus-in-arrays' }));
    failsNaming(undesignedArrays(run), ["the shell's array"], 'the app that keeps focus in the arrays');
    failsNaming(rowFailures(run.rows, (await replayOf(run)).rows), [': hash is'], 'the app that keeps focus in the arrays');
  }, TIMEOUT);

  it(`${AC[3]} finishing level 1 writes its carry record and level 2 starts with it at step 0 on the replica's hash; after the app is closed and started again level 2 is unlocked, level 1 done, and level 2 takes the stored record at its step 0`, async () => {
    const run = await playedAcrossARelaunch();
    const replica = await replayOf(run.first);
    none(rowFailures(run.first.rows, replica.rows), "the app's window against the replica");
    expect(run.first.carry, 'the carry record level 1 writes is the replica\'s').toEqual(replica.carry);
    expect(run.first.carry, 'level 1 writes one carry record').toMatchObject([{ level: 0, arrays: { collects: [1] } }]);
    for (const { entered } of [run.first, run.second]) expect(entered.at(-1), 'level 2 starts with that record').toMatchObject({ level: 1, carry: replica.carry[0]!['sha256'], arrays: replica.carry[0]!['arrays'] });
    none(lostRecords(run), 'the records across the relaunch');
  }, TIMEOUT);

  it(`${AC[3]} a planted app that keeps the carry record and the profile record in memory loses them on the relaunch and fails, naming each`, async () => {
    const run = await playedAcrossARelaunch('records-in-memory');
    expect(run.first.carry, 'level 1 writes one carry record').toHaveLength(1);
    failsNaming(lostRecords(run), [`the carry record ${String(run.first.carry[0]!['sha256'])} is lost`], 'the app that keeps its records in memory');
    failsNaming(lostRecords(run), ['the profile record is lost'], 'the app that keeps its records in memory');
  }, TIMEOUT);

  it(`${AC[4]} a level paused for ${HELD_FOR} shell steps and resumed gives at each later level step the hash of a run never paused that took the same inputs at the same level steps`, async () => {
    const run = await pausedInLevelOne();
    const held = run.rows.filter((r) => r.paused).map((r) => r.level_step);
    expect(held.length, 'the steps the pause lasts').toBeGreaterThanOrEqual(HELD_FOR);
    expect([...new Set(held)], 'the level holds at its step while paused').toEqual([levelStepBeforeThePause(run)]);
    expect(run.rows.at(-1)!.level_step, 'the level plays on after the pause').toBeGreaterThan(held[0]! + 60);
    none(pauseFailures(run.rows, await neverPaused(run)), 'the paused run against one never paused');
  }, TIMEOUT);

  it(`${AC[4]} a planted app that steps the level behind the pause screen fails, naming the first step`, async () => {
    const run = await pausedInLevelOne('pause-runs-level-clock');
    failsNaming(pauseFailures(run.rows, await neverPaused(run)).slice(0, 1), [`level 1's step ${levelStepBeforeThePause(run) + 1} `], 'the app that runs the paused level');
  }, TIMEOUT);

  it(`${AC[5]} with eight modal layers open, the activation that would open a ninth writes its entry, changes nothing and is recorded as ui.modal_depth, as in the replica`, async () => {
    const run = await pastTheDeepestLayer();
    none(ninthLayerFailures(run), 'the ninth activation');
    const replica = await replayOf(run);
    none(rowFailures(run.rows, replica.rows), "the app's window against the replica");
    expect([run.track, run.refusals], 'the entries and refusals are the replica\'s').toEqual([replica.track, replica.refusals]);
  }, TIMEOUT);

  it(`${AC[5]} a planted app that opens the ninth modal layer fails, naming the layer`, async () => {
    failsNaming(ninthLayerFailures(await pastTheDeepestLayer('opens-ninth-layer')), ['opens deep as modal layer 9'], 'the app that opens a ninth layer');
  }, TIMEOUT);
});
