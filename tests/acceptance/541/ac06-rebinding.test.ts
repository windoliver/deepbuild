import { describe, expect, it } from 'vitest';
import {
  DOC, Script, actionEntry, appendedOf, arr, atStep, checkpointsOf, codeTable, controlEntries, criterion, isObject, keyCode, logicOf, named, none, prebuild, presented,
  putEvidence, regionsOf, runShow, same, scenario, show, useTemp, word, type Entry, type JsonObject, type LogicRun, type Program,
} from './helpers.ts';
import { BOUND_ACTIONS, binderItem, boundControls, piece } from './fixtures.ts';
import { binderProgram, stubProgram } from './programs.ts';

const CRITERION = "A profile record entered at step 0 binds `jump` to K: a K press at step 300 writes jump's index; the settings screen binds jump to L at step 500, after which an L press writes jump and a K press writes nothing; the run replays in a fresh replica whose app settings bind jump to J with the same entries and full-state hashes; a planted control that records the physical key and resolves it on replay from the settings current then resolves the K press at step 300 to nothing and fails `playtest.replay`, naming the entry; and bindings that put K on jump and on fire in one context are refused at the step they're written, naming both actions";
const AC = criterion(6, CRITERION);

prebuild('deep-input', 'deep-show');
const temp = useTemp();

const JUMP = BOUND_ACTIONS.indexOf('jump');
const FIRE = BOUND_ACTIONS.indexOf('fire');
const STEPS = 600;
const K_AT = 300;
const REBOUND_AT = 500;
const L_AT = 520;
const K_AGAIN_AT = 540;

const document = (program: Program): JsonObject => piece('rebinding', boundControls(), [binderItem(program)], [program]);
function binder(): Program {
  const evidence = temp();
  const stub = stubProgram();
  putEvidence(evidence, stub.bytes);
  const s = new Script();
  const shown = s.present(DOC(90), document(stub));
  const regions = s.regions(DOC(90), 'rules');
  const r = runShow(scenario(evidence, DOC(90), s.calls), 'the rebinding fixture with a stub program, for its region map');
  presented(r[shown]!, 'the rebinding fixture with a stub program');
  return binderProgram(regionsOf(r[regions]!, 'rules', 'the rebinding fixture'));
}
function store(program: Program): string {
  const evidence = temp();
  putEvidence(evidence, program.bytes);
  return evidence;
}
function recordBinding(program: Program, code: number, key: string, doc: string): string {
  const saves = temp();
  const s = new Script();
  const shown = s.present(doc, document(program));
  s.set('bind_jump', code, atStep(10));
  const logic = s.logic(doc, 30, { saves_dir: saves });
  const r = runShow(scenario(store(program), doc, s.calls, { savesDir: saves }), `an earlier play whose settings screen binds jump to ${key}`);
  presented(r[shown]!, 'the rebinding fixture');
  const written = arr(r[logic]!['profiles'], `the earlier play's profile records (${show(r[logic]!['profiles'], 300)})`);
  expect(written.length, `the earlier play writes one profile record that binds jump to ${key}`).toBe(1);
  return saves;
}

interface Run { k: Entry[]; l: Entry[]; kAgain: Entry[]; logic: LogicRun }
function theRun(program: Program, saves: string, keys: { k: number; l: number }): Run {
  const s = new Script();
  const shown = s.present(DOC(1), document(program));
  const k = s.press('KeyK', 'k', atStep(K_AT));
  s.set('bind_jump', keys.l, atStep(REBOUND_AT));
  const l = s.press('KeyL', 'l', atStep(L_AT));
  const kAgain = s.press('KeyK', 'k', atStep(K_AGAIN_AT));
  const logic = s.logic(DOC(1), STEPS);
  const r = runShow(scenario(store(program), DOC(1), s.calls, { savesDir: saves }), 'the run: a profile record binds jump to K, the settings screen binds it to L at step 500');
  presented(r[shown]!, 'the rebinding fixture');
  return {
    k: appendedOf(r[k]!, 'the K press at step 300'), l: appendedOf(r[l]!, 'the L press at step 520'), kAgain: appendedOf(r[kAgain]!, 'the K press at step 540'),
    logic: logicOf(r[logic]!, 'the run\'s logic'),
  };
}
function replayed(program: Program, saves: string, track: JsonObject[]): LogicRun {
  const s = new Script();
  const shown = s.present(DOC(2), document(program));
  const logic = s.logic(DOC(2), STEPS, { track });
  const r = runShow(scenario(store(program), DOC(2), s.calls, { savesDir: saves }), 'the run\'s track replayed in a fresh replica whose stored settings bind jump to J');
  presented(r[shown]!, 'the rebinding fixture, in the replica');
  return logicOf(r[logic]!, 'the replay\'s logic');
}
function firstDifferingStep(run: LogicRun, again: LogicRun): number | undefined {
  const ours = new Map(checkpointsOf(run, 'rules', 'the run').map((c) => [c.step, c.hash]));
  const theirs = new Map(checkpointsOf(again, 'rules', 'the replay').map((c) => [c.step, c.hash]));
  const at = [...new Set([...ours.keys(), ...theirs.keys()])].sort((a, b) => a - b).find((k) => ours.get(k) !== theirs.get(k));
  if (at !== undefined) return at;
  const [last, lastAgain] = [run.steps.at(-1), again.steps.at(-1)];
  return same(last?.hash ?? null, lastAgain?.hash ?? null) && last?.step === lastAgain?.step ? undefined : Math.min(last?.step ?? 0, lastAgain?.step ?? 0);
}
const reads = (run: LogicRun): Map<number, string> => new Map(run.steps.filter((s) => (s.arrays['rules.count']?.[0] ?? 0) !== 0).map((s) => [s.step, JSON.stringify(s.arrays['rules.first'])]));

describe(`${AC} player rebinding`, () => {
  it(`${AC} a profile record entered at step 0 binds jump to K, so a K press at step 300 writes jump's index; after the settings screen binds jump to L at step 500 an L press writes jump and a K press writes nothing`, () => {
    const table = codeTable();
    const keys = { k: keyCode(table, 'KeyK'), l: keyCode(table, 'KeyL') };
    const program = binder();
    const run = theRun(program, recordBinding(program, keys.k, 'K', DOC(11)), keys);
    const profile = run.logic.track.filter((e) => typeof e['profile'] === 'string');
    expect(profile.map((e) => e['t']), `the run's track holds the profile record as one entry at step 0: ${show(run.logic.track.slice(0, 3), 600)}`).toEqual([0]);
    const failures: string[] = [];
    const jumps = (entries: Entry[], what: string): void => {
      if (entries.length !== 1) { failures.push(`${what} writes ${entries.length} entries (${entries.map(named).join('; ')}), want one holding jump's index ${JUMP}`); return; }
      if (entries[0]!.control !== 'moves' || !same(entries[0]!.value, actionEntry(JUMP))) failures.push(`${what}: ${named(entries[0]!)}, want jump (index ${JUMP}) with repeat 0`);
    };
    jumps(run.k, 'the K press at step 300, with jump bound to K by the profile record,');
    jumps(run.l, 'the L press at step 520, after the settings screen bound jump to L at step 500,');
    if (run.kAgain.length) failures.push(`the K press at step 540, after jump moved to L, writes ${run.kAgain.map(named).join('; ')}, want nothing`);
    none(failures, 'the presses under the bindings current at each gesture');
  });

  it(`${AC} the run replays in a fresh replica whose settings bind jump to J with the same entries and full-state hashes, as playtest.replay compares them`, () => {
    const table = codeTable();
    const keys = { k: keyCode(table, 'KeyK'), l: keyCode(table, 'KeyL'), j: keyCode(table, 'KeyJ') };
    const program = binder();
    const run = theRun(program, recordBinding(program, keys.k, 'K', DOC(11)), keys);
    const again = replayed(program, recordBinding(program, keys.j, 'J', DOC(12)), run.logic.track);
    const recorded = controlEntries(run.logic.track, 'moves', 'the run\'s track');
    expect(recorded.map((e) => e.value), `the run recorded jump at steps 300 and 520: ${recorded.map(named).join('; ')}`).toEqual([actionEntry(JUMP), actionEntry(JUMP)]);
    const replayedEntries = controlEntries(again.track, 'moves', 'the replay\'s track');
    const lost = recorded.find((e, i) => replayedEntries[i]?.t !== e.t || !same(replayedEntries[i]?.value, e.value));
    expect(lost ? `${named(lost)} is not on the replay's track, which holds ${replayedEntries.map(named).join('; ') || 'no entry of moves'}` : null, 'the replay holds the same entries').toBeNull();
    const [ran, read] = [reads(run.logic), reads(again)];
    const stepRead = [...new Set([...ran.keys(), ...read.keys()])].sort((a, b) => a - b).find((k) => ran.get(k) !== read.get(k));
    const entry = stepRead === undefined ? undefined : recorded.find((e) => e.step === stepRead || e.step === stepRead - 1);
    const differs = firstDifferingStep(run.logic, again);
    expect(
      differs === undefined && stepRead === undefined ? null
        : `playtest.replay: the run's track played again in a replica whose settings bind jump to J first differs in the full-state hash at step ${String(differs)}; at step ${String(stepRead)} the run read ${entry ? named(entry) : ran.get(stepRead ?? -1) ?? 'nothing'} and the replay read ${read.get(stepRead ?? -1) ?? 'nothing'}`,
      'the replay reaches the run\'s full-state hash at every checkpoint and at the end, reading each recorded action and never resolving a key again',
    ).toBeNull();
    expect(checkpointsOf(again, 'rules', 'the replay').length, 'the replay holds checkpoints to compare, one every 60 steps').toBeGreaterThanOrEqual(STEPS / 60 - 1);
  });

  it(`${AC} bindings that put K on jump and on fire in one context are refused at the step they're written, naming both actions`, () => {
    const table = codeTable();
    const k = keyCode(table, 'KeyK');
    const program = binder();
    const s = new Script();
    const shown = s.present(DOC(3), document(program));
    s.set('bind_jump', k, atStep(100));
    s.set('bind_fire', k, atStep(200));
    const f = s.press('KeyF', 'f', atStep(260));
    const pressed = s.press('KeyK', 'k', atStep(280));
    const evaluated = s.drawn(DOC(3), atStep(300));
    const r = runShow(scenario(store(program), DOC(3), s.calls), 'the settings screen putting K on jump at step 100 and on fire at step 200');
    presented(r[shown]!, 'the rebinding fixture');
    const issues = (Array.isArray(r[evaluated]!['issues']) ? r[evaluated]!['issues'] : []).filter(isObject);
    const raised = issues.filter((i) => i['code'] === 'actions.binding');
    expect(raised.length, `the binding is refused with one actions.binding issue; the issues at step 300: ${show(issues, 1500)}`).toBe(1);
    const text = JSON.stringify(raised[0]);
    expect(word('jump').test(text) && word('fire').test(text), `actions.binding names both actions, jump and fire: ${show(raised[0], 600)}`).toBe(true);
    expect([200, 201], `actions.binding names the step the binding was written, 200 (the step that reads the settings entry stamped at step 200): ${show(raised[0], 600)}`).toContain(raised[0]!['step']);
    const kept = appendedOf(r[f]!, 'the F press after the refusal');
    expect(kept.map((e) => e.value), `fire keeps its declared chord F after the refusal: ${kept.map(named).join('; ') || 'the F press writes nothing'}`).toEqual([actionEntry(FIRE)]);
    const still = appendedOf(r[pressed]!, 'the K press after the refusal');
    expect(still.map((e) => e.value), `K stays on jump alone after the refusal: ${still.map(named).join('; ') || 'the K press writes nothing'}`).toEqual([actionEntry(JUMP)]);
  });
});
