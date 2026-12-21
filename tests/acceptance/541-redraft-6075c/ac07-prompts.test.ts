import { describe, expect, it } from 'vitest';
import { PROMPTED, WRITTEN_ORDER, indexByName, promptPiece, rebinderProgram, stubProgram } from './fixtures.ts';
import {
  Script, arr, atStep, codeTable, criterion, drawnText, isObject, keyCode, obj, prebuild, presented, putEvidence, regionsOf, runShow, scenario, show, str, useTemp,
  type JsonObject, type JsonValue, type Layout, type Program, type Region,
} from './helpers.ts';

const AC7 = `AC7 ${criterion('#541.c3425b24', 'A prompt for `jump`, bound to the physical key W and the pad\'s south button, draws "Z" under AZERTY and "W" under US; after a south-button entry from the test pad at step 200 it draws the south glyph of that pad\'s family, and after `bindings` moves jump to L at step 500 it draws "L"; prompt.agree passes over the 600 steps; and a prompt whose copy hard-codes "W" fails prompt.agree under AZERTY, naming the mark')}`;

const FAMILY = 'shapes';
const PAD_AT = 200;
const STEPS = 600;
const LOOKS = { beforePad: 100, afterPad: 300, afterRebind: 550 } as const;

prebuild('deep-show', 'deep-input');
const temp = useTemp();

function regionMap(evidence: string): Region[] {
  const stub = stubProgram();
  putEvidence(evidence, stub.bytes);
  const s = new Script();
  const shown = s.present(promptPiece(stub, { prompt: PROMPTED }));
  const asked = s.regions('rules');
  const replies = runShow(scenario(evidence, s.calls, 'us'), 'the region map run');
  presented(replies[shown]!, 'the prompt piece with a stub program');
  return regionsOf(replies[asked]!, 'rules', 'the region map run');
}

interface PromptRun { drawn: Record<keyof typeof LOOKS, string | null>; check: JsonObject; pad: JsonObject }
function playPrompt(layout: Layout, text: string | { prompt: string }): PromptRun {
  const evidence = temp();
  const codes = codeTable();
  const program: Program = rebinderProgram(regionMap(evidence), keyCode(codes, 'KeyL'));
  putEvidence(evidence, program.bytes);
  const s = new Script();
  const shown = s.present(promptPiece(program, text));
  const pad = s.padPress('south', FAMILY, atStep(PAD_AT));
  const ran = s.logic(STEPS, { check: 'prompt.agree', prompts: { hint: PROMPTED } });
  const looks = Object.fromEntries(Object.entries(LOOKS).map(([k, step]) => [k, s.drawn(atStep(step))])) as Record<keyof typeof LOOKS, number>;
  const what = `under ${layout}`;
  const replies = runShow(scenario(evidence, s.calls, layout), what);
  presented(replies[shown]!, `${what}: the prompt piece`);
  const logic = replies[ran]!;
  expect(logic['code'], `${what}: the logic call answers, not refuses: ${show(logic, 1500)}`).toBeUndefined();
  const drawn = Object.fromEntries(Object.entries(looks).map(([k, i]) => [k, drawnText(replies[i]!, 'hint', `${what} at step ${LOOKS[k as keyof typeof LOOKS]}`)])) as PromptRun['drawn'];
  return { drawn, check: obj(logic['check'], `${what}: the logic call's prompt.agree check (${show(logic, 1200)})`), pad: replies[pad]! };
}

function southEntry(reply: JsonObject, what: string): void {
  const jump = indexByName(WRITTEN_ORDER, PROMPTED);
  const appended = arr(reply['appended'], `${what}: the south press's appended entries (${show(reply, 800)})`).filter(isObject);
  const values = appended.map((e) => e['value'] as JsonValue);
  expect(values.some((v) => isObject(v) && v['action'] === jump && v['repeat'] === 0), `${what}: the south button writes jump's entry, its index ${jump} by name among ${WRITTEN_ORDER.join(', ')}; appended ${show(appended, 800)}`).toBe(true);
}

describe('#541 prompts follow the action\'s current binding', () => {
  for (const [layout, label] of [['us', 'W'], ['azerty', 'Z']] as const) {
    it(`${AC7} under ${layout} a prompt for jump draws "${label}", the south glyph of the pad's family after its entry at step ${PAD_AT}, "L" after bindings moves jump at step 500, and prompt.agree passes over ${STEPS} steps`, () => {
      const run = playPrompt(layout, { prompt: PROMPTED });
      const glyph = str(codeTable().families[FAMILY]?.['south'], `the code table's ${FAMILY} family's south glyph`);
      southEntry(run.pad, `under ${layout}`);
      expect(run.drawn, `under ${layout}: the prompt hint draws the label of jump's binding at steps ${Object.values(LOOKS).join(', ')}`).toEqual({ beforePad: label, afterPad: glyph, afterRebind: 'L' });
      expect(run.check['verdict'], `under ${layout}: prompt.agree over ${STEPS} steps; it answered ${show(run.check, 1500)}`).toBe('PASS');
    });
  }

  it(`${AC7} a prompt whose copy hard-codes "W" fails prompt.agree under AZERTY, naming the mark`, () => {
    const run = playPrompt('azerty', 'W');
    expect(run.check['verdict'], `prompt.agree on a hard-coded "W" under AZERTY; it answered ${show(run.check, 1500)}`).toBe('FAIL');
    const failures = arr(run.check['failures'], 'prompt.agree failures').filter(isObject);
    expect(failures.some((f) => f['item'] === 'hint' && f['action'] === PROMPTED), `prompt.agree names the mark hint and its action jump; failures ${show(failures, 1500)}`).toBe(true);
  });
});
