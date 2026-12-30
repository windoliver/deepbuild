import { describe, expect, it } from 'vitest';
import {
  AC, DOC, STEP, TIMEOUT, Script, appendedOf, arrayAt, deepHashes, deepShow, firstReading, logicOf, obj, prebuild, presented,
  runShow, scenario, show, stepsOf, useTemp, type JsonObject, type LogicRun,
} from './helpers.ts';
import { ACTION_INDEX, CHOSEN, HIGHLIGHT, MENU_BRAIN, MENU_MOVES, menuDoc, writeMenuPack } from './menu.ts';

const STEPS = 60;
const PRESSES: [string, string, number][] = [['ArrowDown', 'down', 20.5 * STEP], ['ArrowDown', 'down', 30.5 * STEP], ['Enter', 'choose', 40.5 * STEP]];
const AFTER_ENTER = firstReading(PRESSES[2]![2]);
const PLANT = 'logic_step_binds_no_reads';

prebuild();
const temp = useTemp();

function playMenu(planted?: string): LogicRun {
  const bin = deepShow();
  const pack = temp();
  writeMenuPack(pack);
  const doc = DOC(1);
  const s = new Script();
  const shown = s.present(doc, menuDoc());
  const presses = PRESSES.map(([code, , at]) => s.press(code, at));
  const played = s.logic(doc, STEPS, { check: 'logic.determinism', seeks: [{ to: AFTER_ENTER }] });
  const replies = runShow(bin, scenario('the menu played: Down, Down, Enter', doc, pack, s.calls, planted), 'the menu played');
  presented(replies[shown]!, 'the menu document');
  const run = logicOf(replies[played]!, 'the played menu');
  expect(arrayAt(run.steps, AFTER_ENTER, CHOSEN), `${CHOSEN} at step ${AFTER_ENTER}, the first after the Enter: ${show(run.steps.find((x) => x.step === AFTER_ENTER))}`).toEqual([2]);
  expect(arrayAt(run.steps, AFTER_ENTER, HIGHLIGHT), `${HIGHLIGHT} at step ${AFTER_ENTER}`).toEqual([2]);
  expect(arrayAt(run.steps, AFTER_ENTER - 1, CHOSEN), `${CHOSEN} at step ${AFTER_ENTER - 1}, before the Enter is read`).toEqual([-1]);
  presses.forEach((at, i) => {
    const [code, name, t] = PRESSES[i]!;
    const entries = appendedOf(replies[at]!, `${code} press ${i + 1}`).filter((e) => e.control === MENU_MOVES);
    expect(entries.length, `${code} press ${i + 1} appends one ${MENU_MOVES} entry`).toBe(1);
    expect(obj(entries[0]!.value, `${code} entry value`)['action'], `${code} writes ${name}'s index by name, ${ACTION_INDEX[name]}`).toBe(ACTION_INDEX[name]);
    expect(firstReading(entries[0]!.t), `${code} press ${i + 1} is read at the step after its gesture`).toBe(firstReading(t));
  });
  const onTrack = run.track.filter((e) => e['control'] === MENU_MOVES);
  expect(onTrack.map((e) => obj(e['value'], 'track value')['action']), `the track holds the three ${MENU_MOVES} entries`).toEqual(PRESSES.map(([, name]) => ACTION_INDEX[name]));
  return run;
}

describe('#413 ui.menu@1 played, replayed and sought, with actions numbered by name', () => {
  it(`AC1 ${AC[1]} Down twice then Enter writes three action entries numbered by name and ${CHOSEN} reads 2 at the step after the Enter, logic.determinism passes and a seek gives the played arrays and hashes`, () => {
    const run = playMenu();
    expect(run.check?.['kind'], `logic.determinism ran: ${show(run.check)}`).toBe('logic.determinism');
    expect(run.check?.['verdict'], `logic.determinism on ${MENU_BRAIN}: ${show(run.check)}`).toBe('PASS');
    expect(run.seeks.length, 'one seek answered').toBe(1);
    const seek = run.seeks[0]!;
    expect(seek['to'], 'the seek lands on the step after the Enter').toBe(AFTER_ENTER);
    const sought = stepsOf(seek['steps'], 'the seek');
    const at = sought.find((x) => x.step === AFTER_ENTER);
    const played = run.steps.find((x) => x.step === AFTER_ENTER);
    expect(at, `the seek runs step ${AFTER_ENTER}`).toBeDefined();
    expect(at!.arrays, `the seek's arrays at step ${AFTER_ENTER} equal play's`).toEqual(played!.arrays);
    expect(at!.hash[MENU_BRAIN], `the seek's ${MENU_BRAIN} hash at step ${AFTER_ENTER}`).toBeDefined();
    expect(at!.hash[MENU_BRAIN], `the seek's ${MENU_BRAIN} hash at step ${AFTER_ENTER} equals play's`).toEqual(played!.hash[MENU_BRAIN]);
    const checkpoint = obj(seek['checkpoint'], 'the seek\'s next checkpoint');
    const step = checkpoint['step'] as number;
    const fullState = obj(checkpoint['deep_hash'], 'the seek\'s full-state hashes')[MENU_BRAIN];
    expect(typeof fullState, `the seek's full-state hash of ${MENU_BRAIN}`).toBe('string');
    expect(fullState, `the full-state hash of ${MENU_BRAIN} at checkpoint ${step} equals play's`).toBe(deepHashes(run, MENU_BRAIN)[step]);
  }, TIMEOUT);

  it(`AC1 ${AC[1]} a replay of the menu's track in a fresh process gives the same arrays and full-state hashes`, () => {
    const run = playMenu();
    const bin = deepShow();
    const pack = temp();
    writeMenuPack(pack);
    const doc = DOC(2);
    const s = new Script();
    const shown = s.present(doc, menuDoc());
    const replayed = s.logic(doc, STEPS, { track: run.track as JsonObject[] });
    const replies = runShow(bin, scenario('the menu replayed from its track', doc, pack, s.calls), 'the menu replayed');
    presented(replies[shown]!, 'the replayed menu document');
    const again = logicOf(replies[replayed]!, 'the replayed menu');
    expect(again.steps.map((x) => [x.step, x.arrays, x.hash[MENU_BRAIN]]), 'every step\'s arrays and hash replay as played').toEqual(run.steps.map((x) => [x.step, x.arrays, x.hash[MENU_BRAIN]]));
    const played = deepHashes(run, MENU_BRAIN);
    expect(Object.keys(played).length, `play kept full-state hashes of ${MENU_BRAIN}`).toBeGreaterThan(0);
    expect(deepHashes(again, MENU_BRAIN), `every full-state hash of ${MENU_BRAIN} replays as played`).toEqual(played);
    expect(arrayAt(again.steps, AFTER_ENTER, CHOSEN), `${CHOSEN} replayed at step ${AFTER_ENTER}`).toEqual([2]);
  }, TIMEOUT);

  it(`AC1 ${AC[1]} twin ${PLANT}: a logic step that binds no reads fails naming ${CHOSEN}`, () => {
    expect(() => playMenu(PLANT)).toThrow(/menu1\.brain\.chosen/);
  }, TIMEOUT);
});
