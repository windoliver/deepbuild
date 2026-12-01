import { describe, expect, it } from 'vitest';
import {
  DOC, Script, actionEntry, appendedOf, arr, atStep, codeTable, criterion, isObject, keyCode, logicOf, named, none, obj, prebuild, presented, putEvidence, regionsOf, runShow,
  scenario, show, str, useTemp, word, type Codes, type JsonObject, type Layout, type Program,
} from './helpers.ts';
import { binderItem, boundControls, piece, promptItem } from './fixtures.ts';
import { binderProgram, stubProgram } from './programs.ts';

const CRITERION = "A prompt for `jump`, bound to the physical key W and the pad's south button, draws \"Z\" under AZERTY and \"W\" under US; after a south-button entry from the test pad at step 200 it draws the south glyph of that pad's family, and after `bindings` moves jump to L at step 500 it draws \"L\"; prompt.agree passes over the 600 steps; and a prompt whose copy hard-codes \"W\" fails prompt.agree under AZERTY, naming the mark";
const AC = criterion(7, CRITERION);

prebuild('deep-input', 'deep-show');
const temp = useTemp();

const JUMP = 0;
const STEPS = 600;
const SOUTH_AT = 200;
const REBOUND_AT = 500;
const BOUND: JsonObject = { keys: ['KeyW'], pad: ['south'] };
const PROMPT = { prompt: 'jump' };
const HARD_CODED = 'W';

const document = (program: Program, text: string | { prompt: string }): JsonObject => piece('prompt', boundControls(BOUND), [binderItem(program), promptItem(text)], [program]);
function binder(): Program {
  const evidence = temp();
  const stub = stubProgram();
  putEvidence(evidence, stub.bytes);
  const s = new Script();
  const shown = s.present(DOC(90), document(stub, PROMPT));
  const regions = s.regions(DOC(90), 'rules');
  const r = runShow(scenario(evidence, DOC(90), s.calls), 'the prompt fixture with a stub program, for its region map');
  presented(r[shown]!, 'the prompt fixture with a stub program');
  return binderProgram(regionsOf(r[regions]!, 'rules', 'the prompt fixture'));
}
function southGlyph(table: Codes): { family: string; glyph: string } {
  const family = Object.keys(table.families)[0];
  expect(family, 'the documented code table lists a pad family with its glyphs').toBeTruthy();
  const glyphs = table.families[family!]!;
  const glyph = glyphs['south'];
  expect(typeof glyph === 'string' && glyph.length > 0, `the ${family} family's table gives south a glyph, got ${show(glyph, 80)}`).toBe(true);
  expect(['east', 'west', 'north'].map((b) => glyphs[b]).includes(glyph), `the ${family} family's south glyph "${glyph}" is not another face button's`).toBe(false);
  expect(['W', 'Z', 'L'].includes(glyph!), `the ${family} family's south glyph "${glyph}" is not one of this fixture's key labels`).toBe(false);
  return { family: family!, glyph: glyph! };
}

interface Shown { start: string; afterSouth: string; afterRebind: string; check: JsonObject }
function played(layout: Layout, text: string | { prompt: string }, n: number): Shown {
  const table = codeTable();
  const l = keyCode(table, 'KeyL');
  const { family } = southGlyph(table);
  const program = binder();
  const evidence = temp();
  putEvidence(evidence, program.bytes);
  const s = new Script();
  const shown = s.present(DOC(n), document(program, text));
  const south = s.input({ type: 'pad', button: 'south', value: 1, family }, atStep(SOUTH_AT));
  s.input({ type: 'pad', button: 'south', value: 0, family }, atStep(SOUTH_AT + 6));
  s.set('bind_jump', l, atStep(REBOUND_AT));
  const drawn = [100, SOUTH_AT + 20, REBOUND_AT + 20].map((step) => s.drawn(DOC(n), atStep(step)));
  const logic = s.logic(DOC(n), STEPS, { check: 'prompt.agree', prompts: { hint: 'jump' } });
  const r = runShow(scenario(evidence, DOC(n), s.calls, { layout }), `the prompt fixture under the ${layout} layout`);
  presented(r[shown]!, 'the prompt fixture');
  const wrote = appendedOf(r[south]!, 'the south press at step 200');
  expect(wrote.map((e) => e.value), `the test pad's south button writes jump at step 200: ${wrote.map(named).join('; ') || 'nothing'}`).toEqual([actionEntry(JUMP)]);
  const texts = drawn.map((i, k) => str(obj(r[i]!['texts'], `eval's texts (${show(r[i], 500)})`)['hint'], `what the prompt draws at step ${[100, SOUTH_AT + 20, REBOUND_AT + 20][k]}`));
  const run = logicOf(r[logic]!, 'the prompt.agree run');
  expect(run.check?.['kind'], `the logic call ran prompt.agree: ${show(run.check, 600)}`).toBe('prompt.agree');
  return { start: texts[0]!, afterSouth: texts[1]!, afterRebind: texts[2]!, check: run.check! };
}

describe(`${AC} prompts draw the label of an action's current binding`, () => {
  it(`${AC} a prompt for jump draws "Z" under AZERTY and "W" under US, the south glyph of the pad's family after a south-button entry at step 200, and "L" after bindings moves jump to L at step 500; prompt.agree passes over the 600 steps`, () => {
    const { family, glyph } = southGlyph(codeTable());
    const azerty = played('azerty', PROMPT, 1);
    const us = played('us', PROMPT, 2);
    const failures: string[] = [];
    if (azerty.start !== 'Z') failures.push(`under AZERTY the prompt draws "${azerty.start}" at step 100, want "Z"`);
    if (us.start !== 'W') failures.push(`under US the prompt draws "${us.start}" at step 100, want "W"`);
    if (azerty.afterSouth !== glyph) failures.push(`after the south-button entry at step 200 the prompt draws "${azerty.afterSouth}" at step 220, want "${glyph}", south's glyph in the ${family} family's table`);
    if (azerty.afterRebind !== 'L') failures.push(`after bindings moved jump to L at step 500 the prompt draws "${azerty.afterRebind}" at step 520, want "L"`);
    none(failures, 'what the prompt for jump draws');
    for (const [name, run] of [['AZERTY', azerty], ['US', us]] as const) {
      expect(run.check['verdict'], `prompt.agree passes over the 600 steps under ${name}: ${show(run.check, 1200)}`).toBe('PASS');
      expect(arr(run.check['failures'], 'prompt.agree\'s failures'), `prompt.agree under ${name} lists no failure`).toEqual([]);
    }
  });

  it(`${AC} a prompt whose copy hard-codes "W" fails prompt.agree under AZERTY, naming the mark`, () => {
    const run = played('azerty', HARD_CODED, 3);
    expect(run.start, 'the hard-coded prompt draws its own copy').toBe(HARD_CODED);
    expect(run.check['verdict'], `prompt.agree fails the hard-coded prompt under AZERTY: ${show(run.check, 1200)}`).toBe('FAIL');
    const failures = arr(run.check['failures'], 'prompt.agree\'s failures').filter(isObject);
    const naming = failures.filter((f) => word('prompt.agree').test(JSON.stringify(f)) && word('hint').test(JSON.stringify(f)));
    expect(naming.length, `a prompt.agree failure names the mark hint; the failures: ${show(failures, 1200)}`).toBeGreaterThan(0);
  });
});
