import { describe, expect, it } from 'vitest';
import { TIMEOUT, logicBin, prebuild } from '../190/helpers.ts';
import { issuesOf, namesItem, none, obj, presented, show, useTemp, type JsonObject } from '../535/helpers.ts';
import { AC, LAMP, brokenOut, derivedId, diagramOf, docId, documentOf, index, showOf, showRun } from './helpers.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();
const VALUES: JsonObject = { draws: { lamp: 'lamp' }, values: { mains: 'p', lamp: 'i_rms' } };

describe(`${AC[5]} the diagram's value labels`, () => {
  it(`${AC[5]} every value label is a bound value, and a planted label typed as "0.26 A" fails honest numbers, naming the item`, () => {
    const evidence = temp();
    const [clean, typed] = [docId(30), docId(31)];
    const document = documentOf(LAMP, evidence, VALUES);
    const [shown] = showRun(evidence, [clean], [showOf(clean, document)], 'the lamp with two value labels');
    presented(shown!, 'the lamp with two value labels');
    const d = diagramOf(shown!, 'the lamp with two value labels');
    const labels = { mains: derivedId('value', index(LAMP.circuit, 'mains')), lamp: derivedId('value', index(LAMP.circuit, 'lamp')) };
    const wrong: string[] = [];
    for (const [part, id] of Object.entries(labels)) {
      const item = d.derived[id];
      const text = obj(item?.['params'] ?? {}, `${id}.params`)['text'];
      if (item?.['kind'] !== 'text@1' || typeof text === 'string' || text === undefined) wrong.push(`${part}'s value label ${id} is ${show(item ?? null, 600)}, not a text@1 whose text is a bound value`);
    }
    none(wrong, 'each value the diagram puts beside a part is a bound value');
    expect(issuesOf(shown!).filter((i) => i['code'] === 'number_unsourced'), 'honest numbers raises nothing on the bound labels').toEqual([]);

    const label = JSON.parse(JSON.stringify(d.derived[labels.lamp])) as JsonObject;
    label['params'] = { ...obj(label['params'], `${labels.lamp}.params`), text: '0.26 A' };
    const [planted] = showRun(evidence, [typed], [showOf(typed, brokenOut(document, { [labels.lamp]: label }))], 'the lamp with its label typed');
    const found = issuesOf(planted!).filter((i) => i['code'] === 'number_unsourced');
    expect(found.some((i) => namesItem(i, labels.lamp)), `the typed "0.26 A" fails honest numbers, naming ${labels.lamp}: ${show(issuesOf(planted!) as never, 2000)}`).toBe(true);
  }, TIMEOUT);
});
