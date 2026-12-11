import { describe, it } from 'vitest';
import { ACTIONS } from './programs.ts';
import { MENU_BRAIN, MENU_MOVES, menuDoc, uiPack, writePackFolder } from './widgets.ts';
import {
  AC, DOC, STEP, Script, TIMEOUT, appendedOf, arrayAt, binOf, deepHashes, failsNaming, firstReading, isObject, logicOf, none,
  prebuild, presented, runShow, scenario, show, useTemp, type JsonObject, type LogicRun,
} from './helpers.ts';

prebuild('deep-show');
const temp = useTemp();
const D = DOC(1);
const STEPS = 120;
const SOUGHT = 41;
const PRESSES: [string, number][] = [['ArrowDown', 20.5 * STEP], ['ArrowDown', 30.5 * STEP], ['Enter', SOUGHT * STEP - STEP / 2]];
const WANT = [ACTIONS.indexOf('down'), ACTIONS.indexOf('down'), ACTIONS.indexOf('choose')];
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const chosen = `${MENU_BRAIN}.chosen`;

interface Played { failures: string[]; run: LogicRun; packDir: string }
function playMenu(planted?: string): Played {
  const packDir = writePackFolder(temp(), uiPack());
  const s = new Script();
  const shown = s.present(D, menuDoc());
  const presses = PRESSES.map(([code, at]) => s.press(code, at));
  const ran = s.logic(D, STEPS, { check: 'logic.determinism', seeks: [{ to: SOUGHT }] });
  const r = runShow(binOf('deep-show'), scenario(temp(), [D], packDir, s.calls, planted), 'the menu, Down twice then Enter');
  presented(r[shown]!, 'the menu document');
  const failures: string[] = [];
  let enterAt = SOUGHT * STEP;
  presses.forEach((i, n) => {
    const own = appendedOf(r[i]!, `press ${n + 1} (${PRESSES[n]![0]})`).filter((e) => e.control === MENU_MOVES);
    const want = { action: WANT[n]!, repeat: 0 };
    if (own.length !== 1 || !same(own[0]!.value, want)) failures.push(`press ${n + 1} (${PRESSES[n]![0]}) appends ${show(own)} to ${MENU_MOVES}, not one entry ${show(want)}`);
    else if (n === 2) enterAt = own[0]!.t;
  });
  const run = logicOf(r[ran]!, 'the menu\'s logic run');
  const onTrack = run.track.filter((e) => e['control'] === MENU_MOVES).map((e) => (isObject(e['value']) ? e['value']['action'] : null));
  if (!same(onTrack, WANT)) failures.push(`the track holds the action entries ${show(onTrack)} of ${MENU_MOVES}, not three: ${show(WANT)}`);
  const after = firstReading(enterAt);
  const got = arrayAt(run, after, chosen);
  if (!same(got, [2])) failures.push(`${chosen} reads ${show(got)} at step ${after}, the step after the Enter, not [2]`);
  if (!run.steps.every((st) => typeof st.hash[MENU_BRAIN] === 'string')) failures.push(`the run's steps carry no step hash of ${MENU_BRAIN}`);
  if (run.check?.['verdict'] !== 'PASS') failures.push(`logic.determinism on ${MENU_BRAIN} reads ${show(run.check)}, not PASS`);
  const seek = run.seeks[0];
  const sought = Array.isArray(seek?.['steps']) ? seek['steps'].filter(isObject).find((x) => x['step'] === SOUGHT) : undefined;
  const played = run.steps.find((x) => x.step === SOUGHT);
  if (!sought || !played || !same(sought['arrays'], played.arrays) || !same((sought['hash'] as JsonObject | undefined)?.[MENU_BRAIN], played.hash[MENU_BRAIN])) {
    failures.push(`the seek to step ${SOUGHT} gives ${show(sought, 600)}, not the played step's arrays and hash ${show(played, 600)}`);
  }
  const checkpoint = isObject(seek?.['checkpoint']) ? seek['checkpoint'] : null;
  const at = typeof checkpoint?.['step'] === 'number' ? checkpoint['step'] : null;
  const seekDeep = isObject(checkpoint?.['deep_hash']) ? checkpoint['deep_hash'][MENU_BRAIN] : undefined;
  if (at === null || typeof seekDeep !== 'string' || seekDeep !== deepHashes(run, MENU_BRAIN)[at]) {
    failures.push(`the seek to step ${SOUGHT} reaches the full-state hash ${show(seekDeep)} at checkpoint ${show(at)}, not the played run's ${show(at === null ? null : deepHashes(run, MENU_BRAIN)[at] ?? null)}`);
  }
  return { failures, run, packDir };
}

function replayFailures(played: Played): string[] {
  const run = played.run;
  const s = new Script();
  const shown = s.present(D, menuDoc());
  const ran = s.logic(D, STEPS, { track: run.track, seeks: [{ to: SOUGHT }] });
  const r = runShow(binOf('deep-show'), scenario(temp(), [D], played.packDir, s.calls), 'the menu\'s track replayed in a fresh process');
  presented(r[shown]!, 'the menu document, again');
  const again = logicOf(r[ran]!, 'the replay');
  const failures: string[] = [];
  for (const st of run.steps) {
    const other = again.steps.find((x) => x.step === st.step);
    if (!other || !same(other.arrays, st.arrays) || !same(other.hash[MENU_BRAIN], st.hash[MENU_BRAIN])) {
      failures.push(`the replay's step ${st.step} has ${show(other, 400)}, not the played arrays and hash ${show(st, 400)}`);
      break;
    }
  }
  const deep = deepHashes(run, MENU_BRAIN);
  if (Object.keys(deep).length === 0) failures.push(`the played run lists no checkpoint of ${MENU_BRAIN} with a full-state hash`);
  if (!same(deepHashes(again, MENU_BRAIN), deep)) failures.push(`the replay's full-state hashes ${show(deepHashes(again, MENU_BRAIN))} differ from the played run's ${show(deep)}`);
  return failures;
}

describe(`${AC[1]} ui.menu@1: Down twice and Enter, played, replayed and sought`, () => {
  it(`${AC[1]} three action entries, menu1.brain.chosen reads 2 at the step after the Enter, the replay and the seek match, and logic.determinism passes`, () => {
    const played = playMenu();
    none(played.failures, 'the menu played');
    none(replayFailures(played), 'the menu replayed');
  }, TIMEOUT);

  it(`${AC[1]} planted logic_step_binds_no_reads leaves menu1.brain reading no entry, so chosen never reads 2 and the criterion fails naming it`, () => {
    const twin = playMenu('logic_step_binds_no_reads');
    failsNaming(twin.failures, [/menu1\.brain\.chosen reads/], 'the menu under logic_step_binds_no_reads');
  }, TIMEOUT);
});
