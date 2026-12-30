import { describe, expect, it } from 'vitest';
import { binderFor } from './bound.ts';
import { boundControls, KEY_CODE, promptItem } from './fixtures.ts';
import { atStep, criterion, DOC, isObject, logicOf, obj, prebuild, presented, runShow, scenario, Script, show, useTemp, type JsonObject, type Layout } from './helpers.ts';

const AC = criterion(7, `A prompt for \`jump\`, bound to the physical key W and the pad's south button, draws "Z" under AZERTY and "W" under US; after a south-button entry from the test pad at step 200 it draws the south glyph of that pad's family, and after \`bindings\` moves jump to L at step 500 it draws "L"; prompt.agree passes over the 600 steps; and a prompt whose copy hard-codes "W" fails prompt.agree under AZERTY, naming the mark`);

const STEPS = 600;
const FAMILY = 'letters';
const SOUTH_GLYPH = 'A';

prebuild('deep-show');
const temp = useTemp();

const jump: JsonObject = { keys: ['KeyW'], pad: ['south'] };
const textOf = (reply: JsonObject, what: string): unknown => obj(reply['texts'], `${what}: the drawn texts (${show(reply, 600)})`)['hint'];

function prompted(layout: Layout, text: string | { prompt: string }, doc: string): { replies: JsonObject[]; at: Record<string, number> } {
  const evidence = temp();
  const { document } = binderFor(evidence, doc, boundControls(jump), [promptItem(text)]);
  const s = new Script();
  const at: Record<string, number> = {};
  at['shown'] = s.present(doc, document);
  at['start'] = s.drawn(doc, atStep(10));
  s.pad('south', FAMILY, atStep(200));
  at['pad'] = s.drawn(doc, atStep(210));
  s.set('bind_jump', KEY_CODE['KeyL']!, atStep(500));
  at['rebound'] = s.drawn(doc, atStep(510));
  at['agree'] = s.logic(doc, STEPS, { check: 'prompt.agree', prompts: { hint: 'jump' } });
  const replies = runShow(scenario(evidence, doc, s.calls, { layout }), `the prompt fixture under ${layout}`);
  presented(replies[at['shown']!]!, `the prompt fixture under ${layout}`);
  return { replies, at };
}

describe('#541 criterion 7, redrafted for actions numbered by name (#6075)', () => {
  it(`${AC}: the jump prompt draws Z under AZERTY and W under US, the pad family's south glyph after a south entry, L after the rebind, and prompt.agree passes`, () => {
    const azerty = prompted('azerty', { prompt: 'jump' }, DOC(7));
    const r = azerty.replies;
    expect(textOf(r[azerty.at['start']!]!, 'under AZERTY at step 10'), 'the jump prompt draws the W key\'s AZERTY label').toBe('Z');
    expect(textOf(r[azerty.at['pad']!]!, 'under AZERTY at step 210'), `after the south-button entry at step 200 the prompt draws the ${FAMILY} family's south glyph`).toBe(SOUTH_GLYPH);
    expect(textOf(r[azerty.at['rebound']!]!, 'under AZERTY at step 510'), 'after bindings move jump to L at step 500 the prompt draws L').toBe('L');
    const check = logicOf(r[azerty.at['agree']!]!, 'prompt.agree under AZERTY').check;
    expect(check?.['verdict'], `prompt.agree passes over the 600 steps: ${show(check, 2000)}`).toBe('PASS');
    const us = prompted('us', { prompt: 'jump' }, DOC(17));
    expect(textOf(us.replies[us.at['start']!]!, 'under US at step 10'), 'the jump prompt draws the W key\'s US label').toBe('W');
  });

  it(`${AC}: a prompt whose copy hard-codes W fails prompt.agree under AZERTY, naming the mark`, () => {
    const { replies, at } = prompted('azerty', 'W', DOC(27));
    const check = logicOf(replies[at['agree']!]!, 'prompt.agree on the hard-coded prompt').check;
    expect(check?.['verdict'], `prompt.agree fails the hard-coded W under AZERTY: ${show(check, 2000)}`).toBe('FAIL');
    const failures = (Array.isArray(check?.['failures']) ? check['failures'] : []).filter(isObject) as JsonObject[];
    expect(failures.some((f) => f['item'] === 'hint'), `a failure names the mark hint: ${show(failures, 1500)}`).toBe(true);
  });
});
