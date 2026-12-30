import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { binderFor, savesWith } from './bound.ts';
import { boundControls, FIRE, JUMP, KEY_CODE, profileRecord, slotOf } from './fixtures.ts';
import {
  actionEntry, appendedOf, atStep, checkpointsOf, controlEntries, criterion, DOC, ints, isObject, logicOf, named, prebuild, presented, runShow, same, scenario,
  Script, show, useTemp, word, type Entry, type JsonObject, type LogicRun,
} from './helpers.ts';

const AC = criterion(6, `A profile record entered at step 0 binds \`jump\` to K: a K press at step 300 writes jump's index; the settings screen binds jump to L at step 500, after which an L press writes jump and a K press writes nothing; the run replays in a fresh replica whose app settings bind jump to J with the same entries and full-state hashes; a planted control that records the physical key and resolves it on replay from the settings current then resolves the K press at step 300 to nothing and fails \`playtest.replay\`, naming the entry; and bindings that put K on jump and on fire in one context are refused at the step they're written, naming both actions`);

const STEPS = 600;

prebuild('deep-show');
const temp = useTemp();

const jumpOn = (code: string): JsonObject => profileRecord({ [slotOf(JUMP)]: KEY_CODE[code]! });
const moves = (entries: Entry[]): Entry[] => entries.filter((e) => e.control === 'moves');

function replayAgrees(record: LogicRun, replay: LogicRun): void {
  const was = controlEntries(record.track, 'moves', 'the record\'s track');
  const now = controlEntries(replay.track, 'moves', 'the replay\'s track');
  const key = (e: Entry): string => `${e.t}:${show(e.value)}`;
  const lost = was.find((e) => !now.some((n) => key(n) === key(e)));
  expect(lost, `playtest.replay: the replay in a fresh replica resolves ${lost ? named(lost) : ''} to nothing; it reads ${now.map(named).join('; ') || 'no entry'}`).toBeUndefined();
  const extra = now.find((e) => !was.some((n) => key(n) === key(e)));
  expect(extra, `playtest.replay: the replay writes ${extra ? named(extra) : ''}, which the record lacks`).toBeUndefined();
  const a = checkpointsOf(record, 'rules', 'the record');
  const b = checkpointsOf(replay, 'rules', 'the replay');
  expect(a.length, 'the record keeps the checkpoints its every-60-steps item asks for').toBeGreaterThan(0);
  expect(same(b, a), `playtest.replay: the replay's full-state hashes ${show(b, 900)} are the record's ${show(a, 900)}`).toBe(true);
  const differs = replay.steps.find((s, i) => !same(s.hash, record.steps[i]?.hash));
  expect(differs?.step, 'playtest.replay: every step of the replay hashes as the record\'s does').toBeUndefined();
}

describe('#541 criterion 6, redrafted for actions numbered by name (#6075)', () => {
  it(`${AC}: K from the profile record writes jump's index by name, L from the settings screen replaces it, and the run replays under a J setting with the same entries and full-state hashes`, () => {
    expect([FIRE, JUMP], 'fire and jump as code-point order numbers them, though jump is written first').toEqual([0, 1]);
    const evidence = temp();
    const doc = DOC(6);
    const { document } = binderFor(evidence, doc, boundControls({ keys: ['KeyW'] }));
    const s = new Script();
    const shown = s.present(doc, document);
    const k300 = s.press('KeyK', 'k', atStep(300));
    s.set('bind_jump', KEY_CODE['KeyL']!, atStep(500));
    const l520 = s.press('KeyL', 'l', atStep(520));
    const k540 = s.press('KeyK', 'k', atStep(540));
    const recorded = s.logic(doc, STEPS);
    const replies = runShow(scenario(evidence, doc, s.calls, { savesDir: savesWith(join(temp(), 'saves'), jumpOn('KeyK')) }), 'the rebinding fixture');
    presented(replies[shown]!, 'the rebinding fixture');
    const record = logicOf(replies[recorded]!, 'the record');
    expect(ints(record, 0, 'rules.bindings', 'the record')[slotOf(JUMP)], 'step 0 fills jump\'s first slot from the profile record with K').toBe(KEY_CODE['KeyK']);
    expect(ints(record, 500, 'rules.bindings', 'the record')[slotOf(JUMP)], 'the settings screen fills jump\'s first slot with L at step 500').toBe(KEY_CODE['KeyL']);

    const first = moves(appendedOf(replies[k300]!, 'the K press at step 300'));
    expect(first.length, `the K press at step 300 writes one entry, got ${first.map(named).join('; ') || 'none'}`).toBe(1);
    expect(same(first[0]!.value, actionEntry(JUMP)), `${named(first[0]!)} holds jump's index ${JUMP}`).toBe(true);
    expect(ints(record, 300, 'rules.first', 'the record'), 'the logic item reads jump\'s index at step 300').toEqual([0, JUMP, 0, 0]);
    const second = moves(appendedOf(replies[l520]!, 'the L press at step 520'));
    expect(second.length, `the L press at step 520 writes one entry, got ${second.map(named).join('; ') || 'none'}`).toBe(1);
    expect(same(second[0]!.value, actionEntry(JUMP)), `${named(second[0]!)} holds jump's index ${JUMP}`).toBe(true);
    const third = moves(appendedOf(replies[k540]!, 'the K press at step 540'));
    expect(third.map(named), 'the K press at step 540, after jump moved to L, writes nothing').toEqual([]);

    const again = new Script();
    const reshown = again.present(doc, document);
    const replayed = again.logic(doc, STEPS, { track: record.track });
    const replayReplies = runShow(scenario(evidence, doc, again.calls, { savesDir: savesWith(join(temp(), 'saves'), jumpOn('KeyJ')) }), 'the replay in a fresh replica');
    presented(replayReplies[reshown]!, 'the rebinding fixture in the replay');
    replayAgrees(record, logicOf(replayReplies[replayed]!, 'the replay'));
  });

  it(`${AC}: the settings screen putting K on fire beside jump is refused at the step it's written, naming both actions, and keeps fire's declared chord`, () => {
    const evidence = temp();
    const doc = DOC(16);
    const { document } = binderFor(evidence, doc, boundControls({ keys: ['KeyW'] }));
    const s = new Script();
    const shown = s.present(doc, document);
    s.set('bind_fire', KEY_CODE['KeyK']!, atStep(500));
    const looked = s.drawn(doc, atStep(510));
    const f520 = s.press('KeyF', 'f', atStep(520));
    const k540 = s.press('KeyK', 'k', atStep(540));
    const replies = runShow(scenario(evidence, doc, s.calls, { savesDir: savesWith(join(temp(), 'saves'), jumpOn('KeyK')) }), 'the clashing-binding fixture');
    presented(replies[shown]!, 'the clashing-binding fixture');
    const issues = (Array.isArray(replies[looked]!['issues']) ? replies[looked]!['issues'] : []).filter(isObject) as JsonObject[];
    const binding = issues.filter((i) => i['code'] === 'actions.binding');
    expect(binding.length, `the frame after step 500 raises actions.binding: ${show(issues, 2000)}`).toBeGreaterThan(0);
    const text = show(binding[0], 4000);
    expect(word('jump').test(text) && word('fire').test(text), `actions.binding names both jump and fire: ${text}`).toBe(true);
    expect(binding[0]!['step'], `actions.binding names step 500, where the clash was written: ${text}`).toBe(500);
    const fire = moves(appendedOf(replies[f520]!, 'the F press at step 520'));
    expect(fire.length === 1 && same(fire[0]!.value, actionEntry(FIRE)), `F still writes fire's index ${FIRE}: ${fire.map(named).join('; ') || 'none'}`).toBe(true);
    const jump = moves(appendedOf(replies[k540]!, 'the K press at step 540'));
    expect(jump.length === 1 && same(jump[0]!.value, actionEntry(JUMP)), `K still writes jump's index ${JUMP}: ${jump.map(named).join('; ') || 'none'}`).toBe(true);
  });
});
