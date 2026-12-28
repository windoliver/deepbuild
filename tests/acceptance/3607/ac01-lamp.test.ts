import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { issuesOf, none, obj, presented, show, str, useTemp, type JsonObject } from '../535/helpers.ts';
import {
  AC, DIAGRAM, LADDER, LAMP, LAMP_ON, LAMP_PARAMS, WIRING, arrowOf, derivedId, diagramOf, docId, documentOf, drawn, evalAt, index, junctions, posOf, posPath,
  showOf, showRun, symbolOf, valuesAt, wiringProblems,
} from './helpers.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();
const BEFORE = [0, LAMP_ON - 1];
const AFTER = [LAMP_ON + 1, 40];
const [SW, LAMP_AT] = [index(LAMP.circuit, 'sw'), index(LAMP.circuit, 'lamp')];
const plain = (t: string): string => t.replace(/[\s  ]+/g, ' ').trim();

const PARTS = ['mains', 'sw', 'lamp'];
function shownTwice(): { first: JsonObject[]; second: JsonObject[] } {
  const once = (): JsonObject[] => {
    const evidence = temp();
    const doc = docId(1);
    return showRun(evidence, [doc], [
      showOf(doc, documentOf(LAMP, evidence, LAMP_PARAMS)), { call: 'provided', doc }, evalAt(doc, LAMP, 0, PARTS.map((p) => posPath(symbolOf(LAMP, p)))),
    ], 'the lamp circuit');
  };
  return { first: once(), second: once() };
}
const unclocked = (reply: JsonObject): string => JSON.stringify((Array.isArray(reply['provided']) ? reply['provided'] : []).map((r) => {
  const { ms: _ms, ...rest } = r as JsonObject;
  return rest;
}));

describe(`${AC[1]} the lamp circuit's diagram`, () => {
  it(`${AC[1]} a 230 V source, a switch and a 60 W lamp expand into three symbols, three wires and no junction, to the same bytes twice, laid out by ladder with the source leftmost`, () => {
    const { first: [shown, provided, frame], second: [again, providedAgain] } = shownTwice();
    presented(shown!, 'the lamp circuit');
    const d = diagramOf(shown!, 'the lamp circuit');
    expect(JSON.stringify(diagramOf(again!, 'the lamp circuit, again').row), 'the expansion is the same bytes in a second process').toBe(JSON.stringify(d.row));
    expect(unclocked(providedAgain!), 'what the providers wrote is the same bytes in a second process').toBe(unclocked(provided!));
    expect(obj(d.params['layout'], `${WIRING}.params.layout`)['algo'], `${WIRING} is laid out by ${LADDER}`).toBe(LADDER);
    expect([d.symbols.length, d.wires.length, junctions(d).length], 'three symbols, three wires, no junction').toEqual([3, 3, 0]);
    none(wiringProblems(LAMP, d, 'the lamp circuit'), 'one symbol a part, each wire joining the two terminals of one circuit node');
    expect(d.wires.map((w) => [w.a, w.aPort, w.b, w.bPort]).sort(), 'each wire runs from the source\'s first terminal round to its second').toEqual([
      ['lamp', 'to', 'mains', 'to'], ['mains', 'from', 'sw', 'from'], ['sw', 'to', 'lamp', 'from'],
    ].sort());
    const values = valuesAt(frame!, 'the lamp circuit at 0 s');
    const [source, ...rest] = PARTS.map((p) => posOf(values, symbolOf(LAMP, p), 'the lamp circuit at 0 s')[0]);
    expect(rest.filter((x) => !(source! < x)), `the source is leftmost: its x ${String(source)} is left of every other symbol's ${show(rest)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} with the switch's input at 0 the switch draws open, the lamp unlit and no wire an arrow; from the first step after it turns on, the switch draws closed, the lamp lit, all three wires an arrow, and the value beside the lamp reads 0.26 A, bound to the circuit`, () => {
    const evidence = temp();
    const doc = docId(3);
    const steps = [...BEFORE, ...AFTER];
    const ids = [derivedId('open', SW), derivedId('closed', SW), derivedId('lit', LAMP_AT), ...[0, 1, 2].map((w) => derivedId('arrow', w))];
    const [shown, ...frames] = showRun(evidence, [doc], [
      showOf(doc, documentOf(LAMP, evidence, LAMP_PARAMS)),
      ...steps.map((k) => evalAt(doc, LAMP, k, ids.map((id) => `items/${id}/adjust/opacity`), { texts: true })),
    ], 'the lamp circuit through its switch');
    presented(shown!, 'the lamp circuit');
    const d = diagramOf(shown!, 'the lamp circuit');
    const value = derivedId('value', LAMP_AT);
    expect(typeof obj(obj(d.derived[value], value)['params'], `${value}.params`)['text'], `the value beside the lamp, ${value}, is a bound value, not typed text`).not.toBe('string');
    expect(issuesOf(shown!).filter((i) => i['code'] === 'number_unsourced'), 'honest numbers finds every number drawn bound').toEqual([]);
    const wrong: string[] = [];
    steps.forEach((k, j) => {
      const on = k >= LAMP_ON;
      const values = valuesAt(frames[j]!, `step ${k}`);
      const states = { open: drawn(values, derivedId('open', SW), `step ${k}`), closed: drawn(values, derivedId('closed', SW), `step ${k}`), lit: drawn(values, derivedId('lit', LAMP_AT), `step ${k}`) };
      if (JSON.stringify(states) !== JSON.stringify({ open: !on, closed: on, lit: on })) wrong.push(`step ${k}: the switch and lamp draw ${show(states)}`);
      const arrows = d.wires.filter((w) => drawn(values, arrowOf(w), `step ${k}`)).map((w) => w.id);
      if (arrows.length !== (on ? 3 : 0)) wrong.push(`step ${k}: arrows on ${show(arrows)}`);
      const read = obj(frames[j]!['texts'], `texts at step ${k}`)[value];
      const text = on || read !== undefined ? plain(str(read, `${value}'s text at step ${k}`)) : null;
      if (on ? text !== '0.26 A' : text === '0.26 A') wrong.push(`step ${k}: the value beside the lamp reads "${String(text)}"${on ? ', not "0.26 A"' : ' with the lamp off'}`);
    });
    none(wrong, `${DIAGRAM} open at steps ${BEFORE.join(', ')} and closed at steps ${AFTER.join(', ')}`);
  }, TIMEOUT);
});
