import { describe, expect, test } from 'vitest';
import { BINDINGS, HINT, JUMP, binderProgram, jumpSlot, promptPiece, stubProgram } from './fixtures.ts';
import {
  DOC, Script, appendedOf, arr, atStep, codeTable, criterion7, keyCode, logicOf, obj, prebuild, presented, putEvidence, regionsOf, runShow, scenario, show, useTemp,
  type JsonObject, type Layout, type Program,
} from './helpers.ts';

const AC7 = criterion7(`A prompt for \`jump\`, bound to the physical key W and the pad's south button, draws "Z" under AZERTY and "W" under US; after a south-button entry from the test pad at step 200 it draws the south glyph of that pad's family, and after \`bindings\` moves jump to L at step 500 it draws "L"; prompt.agree passes over the 600 steps; and a prompt whose copy hard-codes "W" fails prompt.agree under AZERTY, naming the mark`);

prebuild('deep-show', 'deep-input');
const temp = useTemp();

const FAMILY = 'shapes';
const PAD_AT = 200;
const REBIND_AT = 500;
const STEPS = 600;

let binder: Program | null = null;
function theBinder(): Program {
  if (binder) return binder;
  const evidence = temp();
  const stub = stubProgram();
  putEvidence(evidence, stub.bytes);
  const s = new Script();
  const shown = s.present(DOC(1), promptPiece('prompt-stub', stub, { prompt: 'jump' }));
  const asked = s.regions(DOC(1), 'rules');
  const replies = runShow(scenario(evidence, DOC(1), s.calls, 'us'), 'the stub run that reads the region map');
  presented(replies[shown]!, 'the stub document');
  binder = binderProgram(regionsOf(replies[asked]!, 'rules', 'the stub run'));
  return binder;
}

interface PromptRun { padEntries: ReturnType<typeof appendedOf>; drawn: Record<number, unknown>; check: JsonObject | null; jumpBinding: unknown }
function playPrompt(layout: Layout, text: string | { prompt: string }, codeL: number, what: string): PromptRun {
  const program = theBinder();
  const evidence = temp();
  putEvidence(evidence, program.bytes);
  const doc = DOC(2);
  const s = new Script();
  const shown = s.present(doc, promptPiece('prompt', program, text));
  const pad = s.padPress('south', FAMILY, atStep(PAD_AT));
  s.set('bind_jump', codeL, atStep(REBIND_AT));
  const ran = s.logic(doc, STEPS, { check: 'prompt.agree', prompts: { [HINT]: 'jump' } });
  const at = [100, 300, 520];
  const evals = at.map((k) => s.drawn(doc, atStep(k)));
  const replies = runShow(scenario(evidence, doc, s.calls, layout), what);
  presented(replies[shown]!, `${what}: the document`);
  const run = logicOf(replies[ran]!, `${what}: the logic run`);
  const last = run.steps.find((st) => st.step === STEPS - 1)?.arrays['bindings'];
  const drawn: Record<number, unknown> = {};
  at.forEach((k, i) => { drawn[k] = obj(obj(replies[evals[i]!], `${what}: eval at step ${k}`)['texts'], `${what}: texts at step ${k}`)[HINT]; });
  return { padEntries: appendedOf(replies[pad]!, `${what}: the south press`), drawn, check: run.check, jumpBinding: Array.isArray(last) && last.length === BINDINGS ? last[jumpSlot()] : last };
}

describe('#541 criterion 7, redrafted for actions numbered by name (#6075)', () => {
  test(`${AC7} a prompt for jump draws its key's layout label, then the pad family's south glyph, then L after the rebind, and prompt.agree passes over 600 steps`, () => {
    const table = codeTable();
    const codeL = keyCode(table, 'KeyL');
    const glyph = table.families[FAMILY]?.['south'];
    expect(typeof glyph === 'string' && glyph !== '', `the code table's ${FAMILY} family has a south glyph: ${show(table.families)}`).toBe(true);
    for (const [layout, label] of [['us', 'W'], ['azerty', 'Z']] as [Layout, string][]) {
      const what = `under ${layout}`;
      const r = playPrompt(layout, { prompt: 'jump' }, codeL, what);
      const jumps = r.padEntries.filter((e) => e.control === 'moves');
      expect(jumps.map((e) => ({ step: e.step, value: e.value, writer: e.writer, serial: (e.serial ?? 0) > 0 })), `${what}: the south press writes jump's index by name (${JUMP}) at step ${PAD_AT} as your gesture`).toEqual([{ step: PAD_AT, value: { action: JUMP, repeat: 0 }, writer: 'you', serial: true }]);
      expect(r.jumpBinding, `${what}: the rules write L's code into jump's slot ${jumpSlot()} of bindings`).toBe(codeL);
      expect(r.drawn[100], `${what}: the prompt draws ${label} at step 100`).toBe(label);
      expect(r.drawn[300], `${what}: after the south entry at step ${PAD_AT} the prompt draws the ${FAMILY} south glyph`).toBe(glyph);
      expect(r.drawn[520], `${what}: after bindings moves jump to L at step ${REBIND_AT} the prompt draws L`).toBe('L');
      expect(r.check?.['kind'], `${what}: the logic run reports prompt.agree: ${show(r.check)}`).toBe('prompt.agree');
      expect(r.check?.['verdict'], `${what}: prompt.agree passes over ${STEPS} steps: ${show(r.check, 2500)}`).toBe('PASS');
    }
  });

  test(`${AC7} a prompt whose copy hard-codes W fails prompt.agree under AZERTY, naming the mark`, () => {
    const codeL = keyCode(codeTable(), 'KeyL');
    const r = playPrompt('azerty', 'W', codeL, 'the hard-coded W under azerty');
    expect(r.check?.['verdict'], `prompt.agree fails a copy that hard-codes W: ${show(r.check, 2500)}`).toBe('FAIL');
    const named = arr(r.check?.['failures'], 'prompt.agree failures').map((f) => obj(f, 'a failure')['item']);
    expect(named, `prompt.agree names the mark ${HINT}: ${show(r.check, 2500)}`).toContain(HINT);
  });
});
