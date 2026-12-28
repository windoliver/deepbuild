import { describe, expect, it } from 'vitest';
import { TIMEOUT, isObject, logicBin, obj, prebuild, show, str, type JsonObject, type Program } from '../190/helpers.ts';
import { binOf, issuesOf, namesItem, once, presented, putEvidence, runShow, scenario, showCall, useTemp } from '../535/helpers.ts';
import { INTERFACE, circuitLib, layout, type CircuitLib } from '../3604/helpers.ts';
import { circuitProgram, writesOf } from '../3604/programs.ts';
import { BOARD, BOARD_SHAPE, LAMP, LAMP_ON_AT, LAMP_SHAPE, index, type Fix } from './circuits.ts';
import { DIAGRAM, DOC, PACK_ENTRY, asWritten, brokenOut, diagramDoc, diagramExpansion, timeOf, type Shape } from './documents.ts';

prebuild(() => { logicBin(); });
const temp = useTemp();

const AC5 = 'AC5 #3607.811d1cd9';
const LAMP_LABEL = `${DIAGRAM}.value.${index(LAMP.circuit, 'lamp')}`;
const OFF = LAMP_ON_AT - 10, ON = LAMP_ON_AT + 10;
const DOCS = { lamp: DOC(11), board: DOC(12), typed: DOC(13) };
const plain = (t: string): string => t.replace(/\s+/g, ' ').trim();

function staged(): { L: CircuitLib; programs: Map<Fix, Program>; ev: string } {
  const L = circuitLib();
  const programs = new Map([LAMP, BOARD].map((f) => { layout(writesOf(f)); return [f, circuitProgram(f, INTERFACE)] as const; }));
  const ev = temp();
  for (const p of programs.values()) putEvidence(ev, p.bytes);
  putEvidence(ev, Buffer.from(L.assets[L.ref.asset]!, 'base64'));
  return { L, programs, ev };
}
const docOf = (s: ReturnType<typeof staged>, id: string, f: Fix, shape: Shape) => diagramDoc({ id, fix: f, program: s.programs.get(f)!, ref: s.L.ref, shape });

function shown(s: ReturnType<typeof staged>, docs: Record<string, JsonObject>, more: JsonObject[], what: string): JsonObject[] {
  const calls = [{ call: 'packs' }, ...Object.entries(docs).map(([id, d]) => showCall(id, d)), ...more];
  const replies = runShow(binOf(), { ...scenario(s.ev, Object.keys(docs), calls), packs: [PACK_ENTRY] }, what);
  const row = ((replies[0]!['packs'] ?? []) as JsonObject[]).find((r) => r['pack'] === PACK_ENTRY['id'] && r['version'] === '2.1.0');
  expect(row?.['state'], `deep-show reads deepbuild/circuit 2.1.0 installed: ${show(replies[0])}`).toBe('installed');
  return replies.slice(1);
}

const cleanRun = once(() => {
  const s = staged();
  const evalAt = (k: number): JsonObject => ({ call: 'eval', doc: DOCS.lamp, t: timeOf(LAMP, k), texts: true, track: LAMP.track as unknown as JsonObject[] });
  const [lamp, board, off, on] = shown(s, { [DOCS.lamp]: docOf(s, DOCS.lamp, LAMP, LAMP_SHAPE), [DOCS.board]: docOf(s, DOCS.board, BOARD, BOARD_SHAPE) }, [evalAt(OFF), evalAt(ON)], 'the lamp\'s and the board\'s diagrams');
  return { lamp: lamp!, board: board!, off: off!, on: on! };
});

function unboundLabels(derived: Record<string, JsonObject>, f: Fix, shape: Shape, what: string): string[] {
  const labels = Object.keys(derived).filter((id) => id.startsWith(`${DIAGRAM}.value.`)).sort();
  expect(labels, `${what}: one value label for each part values names`).toEqual(Object.keys(shape.values).map((p) => `${DIAGRAM}.value.${index(f.circuit, p)}`).sort());
  return labels.filter((id) => {
    const item = derived[id]!;
    const text = isObject(item['params']) ? item['params']['text'] : undefined;
    return !(item['kind'] === 'text@1' && isObject(text) && isObject(text['counter']));
  }).map((id) => `${id}: ${show(derived[id]!)}`);
}

describe(`${AC5} every value label is a bound value, and a typed one fails honest numbers`, () => {
  it(`${AC5} each value label of the lamp's and the board's diagrams is a text@1 whose text is a bound value, honest numbers raises no number_unsourced, and the lamp's label reads the frame's solve`, () => {
    const run = cleanRun();
    for (const [reply, f, shape, what] of [[run.lamp, LAMP, LAMP_SHAPE, 'the lamp\'s diagram'], [run.board, BOARD, BOARD_SHAPE, 'the board\'s diagram']] as const) {
      presented(reply, what);
      expect(unboundLabels(diagramExpansion(reply, what), f, shape, what), `${what}: each value label is a text@1 whose text is a counter, never a string`).toEqual([]);
      expect(issuesOf(reply).filter((i) => i['code'] === 'number_unsourced'), `${what}: honest numbers raises no number_unsourced`).toEqual([]);
    }
    const textAt = (r: JsonObject, k: number): string => {
      expect(r['outcome'], `the lamp's frame at step ${k} is evaluated: ${show(r)}`).toBe('evaluated');
      return plain(str(obj(r['texts'], `texts at step ${k}`)[LAMP_LABEL], `${LAMP_LABEL}'s text at step ${k}`));
    };
    const [off, on] = [textAt(run.off, OFF), textAt(run.on, ON)];
    console.log(`${AC5} ${LAMP_LABEL} reads "${off}" at step ${OFF} and "${on}" at step ${ON}`);
    expect(off, `with the switch open at step ${OFF} the lamp's label follows the solve, not a fixed 0.26 A`).not.toBe('0.26 A');
    expect(on, `with the switch closed at step ${ON} the lamp's label reads 0.26 A`).toBe('0.26 A');
  }, TIMEOUT);

  it(`${AC5} typed_label: the lamp's value label broken out with its text typed as "0.26 A" fails honest numbers, naming the item`, () => {
    const derived = diagramExpansion(cleanRun().lamp, 'the lamp\'s diagram');
    expect(derived[LAMP_LABEL], `the expansion derives ${LAMP_LABEL}: ${show(Object.keys(derived))}`).toBeDefined();
    const label = asWritten(derived[LAMP_LABEL]!);
    const typed = { ...label, params: { ...obj(label['params'], `${LAMP_LABEL}.params`), text: '0.26 A' } };
    const s = staged();
    const [reply] = shown(s, { [DOCS.typed]: brokenOut(docOf(s, DOCS.typed, LAMP, LAMP_SHAPE), { [LAMP_LABEL]: typed }) }, [], 'typed_label');
    const found = issuesOf(reply!).filter((i) => i['code'] === 'number_unsourced');
    expect(found.some((i) => namesItem(i, LAMP_LABEL)), `the typed "0.26 A" fails honest numbers, naming ${LAMP_LABEL}: ${show(issuesOf(reply!))}`).toBe(true);
  }, TIMEOUT);
});
