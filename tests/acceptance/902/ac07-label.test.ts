import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, brief, isObject, obj, presented, show, useBuilds, useFolders, type JsonObject } from '../405/helpers.ts';
import { AC, MECH_AT, mechRun } from './helpers.ts';
import { docId } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [BOUND, TYPED] = [docId(1), docId(2)];
const LABEL = 'diameter';
const words = (id: string, order: string, y: number, text: string): JsonObject => ({ id, kind: 'text@1', name: text, order, at: { pos: [20, y, 0] }, params: { text, size: 14 } });
const plain = (t: string): string => t.replace(/[\s\u00a0\u2009\u202f]+/g, ' ').trim();

function labelled(id: string, typed?: string): JsonObject {
  const label: JsonObject = typed !== undefined
    ? { text: typed, size: 28 }
    : { text: { counter: { source: 'pitch_diameter', tabular: true, format: { unit: 'mm', precision: 0, group: 'none' } } }, size: 28, box: { w: 160, h: 36 }, widest: '888 mm' };
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [240, 100, 0], view_width: 480 } },
    words('title', 'b0', 32, 'A spur gear and its pitch diameter'),
    { id: LABEL, kind: 'text@1', name: 'Pitch diameter', order: 'b1', at: { pos: [20, 100, 0] }, params: label },
    words('note', 'b2', 140, 'read from the gear the teeth are built from'),
    { id: 'gear20', kind: 'mech.gear@1', name: 'The gear', order: 'c0', params: { teeth: 20, module: 2, width: 6 } },
  ];
  return {
    format: 1, id, profile: 'film', title: 'Pitch diameter', description: 'A 20-tooth gear of module 2 mm and a label showing its pitch diameter, read from the gear.',
    size: [480, 200], seed: 902, camera: 'cam', transport: { span: '1s', frame_rate: [60, 1] }, packs: [MECH_AT],
    data: { pitch_diameter: { value: 0, source: 'story' } },
    drivers: { pitch_diameter: { target: 'data/pitch_diameter', expr: 'r * 2', vars: { r: 'gear20.pitch_radius' } } },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}
const unsourced = (reply: JsonObject): JsonObject[] => (Array.isArray(reply['issues']) ? reply['issues'].filter(isObject) : []).filter((i) => i['code'] === 'number_unsourced');
const namesLabel = (i: JsonObject): boolean => (Array.isArray(i['ids']) && i['ids'].includes(LABEL)) || String(i['path'] ?? '').startsWith(`items/${LABEL}`);

describe(`${AC[7]} a label reads the gear's own number`, () => {
  it(`${AC[7]} a label bound to a gear's pitch_radius × 2 reads 40 mm for the 20-tooth gear; a planted label typed as "40 mm" fails honest numbers, naming the item`, () => {
    const [bound, read, typed] = mechRun(bin(FULL), folder(), [BOUND, TYPED], {}, [
      show(BOUND, labelled(BOUND)), { call: 'eval', doc: BOUND, t: 0, texts: true }, show(TYPED, labelled(TYPED, '40 mm')),
    ]);
    presented(bound!, 'the gear and its bound label');
    expect(unsourced(bound!), 'the bound label raises no number_unsourced').toEqual([]);
    expect(read!['outcome'], `the frame is evaluated: ${brief(read!, 800)}`).toBe('evaluated');
    expect(plain(String(obj(read!['texts'], 'the frame\'s texts')[LABEL])), 'the label reads 40 mm').toBe('40 mm');
    expect(unsourced(typed!).some(namesLabel), `the label typed as "40 mm" fails honest numbers, naming ${LABEL}: ${brief(typed!['issues'], 2500)}`).toBe(true);
  }, TIMEOUT);
});
