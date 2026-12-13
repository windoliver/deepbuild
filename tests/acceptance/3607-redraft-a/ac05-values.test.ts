import { describe, expect, it } from 'vitest';
import { TIMEOUT, arr, isObject, obj, onHost, show, str, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { INTERFACE, circuitLib, layout, nums, playbackCall, played, refPiece } from '../3604/helpers.ts';
import { circuitProgram, writesOf } from '../3604/programs.ts';
import { binOf, issuesOf, namesItem, once, presented, putEvidence, runShow, scenario, showCall, useTemp } from '../535/helpers.ts';
import { LAMP_DRAWS, METERED, METERED_VALUES, RATE, UNITS, index } from './circuits.ts';
import { AC, DIAGRAM, DOC, LOGIC, PACK, PACK_AT, PACK_ENTRY, atStep, brokenOut, derivedOf, diagramDoc, expectPackOnDisk, plain, typedText, valueOf } from './helpers.ts';

const temp = useTemp();
const STEPS = [10, 30] as const;
const LAMP_LABEL = valueOf(index(METERED.circuit, 'lamp'));
const LABELS = Object.entries(METERED_VALUES).map(([part, quantity]) => ({ id: valueOf(index(METERED.circuit, part)), unit: UNITS[quantity] }));
const unsourced = (reply: JsonObject): JsonObject[] => issuesOf(reply).filter((i) => i['code'] === 'number_unsourced');

const built = once(() => {
  const L = circuitLib();
  layout(writesOf(METERED));
  return { L, program: circuitProgram(METERED, INTERFACE) };
});
const lampDoc = (id: string): JsonObject => diagramDoc(id, METERED, built().program, built().L.ref, { draws: LAMP_DRAWS, values: METERED_VALUES });
function runWithPack(docs: string[], calls: JsonObject[], what: string): JsonObject[] {
  const { L, program } = built();
  const evidence = temp();
  putEvidence(evidence, program.bytes);
  putEvidence(evidence, Buffer.from(L.assets[L.ref.asset]!, 'base64'));
  const [packs, ...replies] = runShow(binOf(), { ...scenario(evidence, docs, [{ call: 'packs' }, ...calls]), packs: [PACK_ENTRY] }, what);
  const row = arr(packs!['packs'], `${what}: packs`).filter(isObject).find((r) => r['pack'] === PACK.id && String(r['version']) === PACK.version);
  expect(row?.['state'], `${what}: ${PACK_AT} installs from packs/circuit-2.1.0: ${show(row ?? packs!)}`).toBe('installed');
  return replies;
}
const evalAt = (doc: string, k: number): JsonObject => ({ call: 'eval', doc, t: atStep(k, RATE), texts: true, track: METERED.track as unknown as JsonValue });
const clean = once(() => {
  const id = DOC(1);
  const [shown, ...evals] = runWithPack([id], [showCall(id, lampDoc(id)), ...STEPS.map((k) => evalAt(id, k))], 'the metered lamp\'s diagram');
  presented(shown!, 'the metered lamp\'s diagram');
  return { shown: shown!, texts: evals.map((r, j) => {
    expect(r['outcome'], `the frame at step ${STEPS[j]} is evaluated: ${show(r)}`).toBe('evaluated');
    return obj(r['texts'], `the texts drawn at step ${STEPS[j]}`);
  }) };
});

describe(`${AC[5]} a value label is a bound value, and a typed one fails honest numbers`, () => {
  it(`${AC[5]} every value label of the diagram is a text@1 whose text is a bound value reading the frame's solve, and honest numbers raises nothing`, () => {
    expectPackOnDisk();
    const [play] = onHost([playbackCall(refPiece(built().L, [METERED]), METERED, [...STEPS], STEPS[1] + 1)]);
    const logic = played(play!, LOGIC);
    const amps = STEPS.map((k) => `${nums(logic.get(k), 'i_rms')[index(METERED.circuit, 'lamp')]!.toFixed(2)} A`);
    expect(amps, 'the circuit gives the lamp no current before its switch turns on and 6/23 A after').toEqual(['0.00 A', '0.26 A']);

    const { shown, texts } = clean();
    const derived = derivedOf(shown, 'the metered lamp\'s diagram');
    const labels = Object.keys(derived).filter((id) => id.startsWith(`${DIAGRAM}.value.`)).sort();
    expect(labels, 'the diagram draws one value label for each part its values name').toEqual(LABELS.map((l) => l.id).sort());
    expect(labels.map((id) => { const text = obj(derived[id]!['params'], `${id}.params`)['text']; return [id, derived[id]!['kind'], isObject(text) && 'counter' in text]; }), 'each value label is a text@1 whose text is a counter, a bound value, never a string')
      .toEqual(labels.map((id) => [id, 'text@1', true]));
    expect(unsourced(shown), `honest numbers raises nothing on the diagram: ${show(issuesOf(shown) as unknown as JsonValue)}`).toEqual([]);

    const read = (j: number, id: string): string => plain(str(texts[j]![id], `the text ${id} draws at step ${STEPS[j]}`));
    expect(STEPS.map((_, j) => read(j, LAMP_LABEL)), 'the lamp\'s label shows its current as the circuit solves it at that frame, in A to 2 places').toEqual(amps);
    const shownLabels = LABELS.flatMap((l) => STEPS.map((step, j) => ({ ...l, step, text: read(j, l.id) })));
    expect(shownLabels.filter((l) => !new RegExp(`\\d ${l.unit}$`).test(l.text)), 'every value label shows a number with its unit, A, W, V or kWh').toEqual([]);
    const moved = ['mains', 'sw'].map((p) => valueOf(index(METERED.circuit, p)));
    expect(moved.filter((id) => read(0, id) === read(1, id)).map((id) => [id, read(0, id)]), 'the source\'s power and the volts across the switch change when the switch turns on, as the solve does').toEqual([]);
  }, TIMEOUT);

  it(`${AC[5]} the lamp's value label typed as "0.26 A" fails honest numbers, naming the item`, () => {
    expectPackOnDisk();
    const { shown } = clean();
    expect(unsourced(shown), 'the diagram with its bound labels raises no number_unsourced').toEqual([]);
    const id = DOC(2);
    const typed = brokenOut(lampDoc(id), derivedOf(shown, 'the metered lamp\'s diagram'), { [LAMP_LABEL]: typedText('0.26 A') });
    const [reply] = runWithPack([id], [showCall(id, typed)], 'the diagram with the lamp\'s label typed');
    expect(unsourced(reply!).some((i) => namesItem(i, LAMP_LABEL)), `the typed "0.26 A" fails honest numbers, naming ${LAMP_LABEL}: ${show(issuesOf(reply!) as unknown as JsonValue)}`).toBe(true);
  }, TIMEOUT);
});
