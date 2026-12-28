import { describe, expect, it } from 'vitest';
import {
  AC, FULL, LIGHT_EDGE, TIMEOUT, brief, counter, docId, entriesOf, errorsOf, flowRun, label, lampFilm, namesEdge, obj, plain, presented, show, sourcedFilm,
  useBuilds, useFolders, type JsonObject,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [BOUND, TYPED, PX, CLEAN] = [docId(4), docId(40), docId(41), docId(42)];
const LABEL = 'light_label';

const labelled = (text: JsonObject | string): JsonObject => sourcedFilm('The lamp, its light labelled', [label(LABEL, text, [420, 60], 'c0')]);
const COUNTER = counter(LIGHT_EDGE);
const unsourced = (reply: JsonObject): JsonObject[] => entriesOf(reply).filter((i) => i['code'] === 'number_unsourced');
const namesLabel = (i: JsonObject): boolean => (Array.isArray(i['ids']) && i['ids'].includes(LABEL)) || String(i['path'] ?? '').startsWith(`items/${LABEL}`);

describe(`${AC[4]} labels on the bands are bound values`, () => {
  it(`${AC[4]} a band label bound to the light edge reads "6 W", and honest numbers raise nothing on it`, () => {
    const [shown, read] = flowRun(bin(FULL), folder(), [BOUND], {}, [show(BOUND, labelled(COUNTER)), { call: 'eval', doc: BOUND, t: 0, texts: true }]);
    presented(shown!, 'the lamp with its light labelled');
    expect(unsourced(shown!), 'the bound label raises no number_unsourced').toEqual([]);
    expect(read!['outcome'], `the frame is evaluated: ${brief(read!, 800)}`).toBe('evaluated');
    expect(plain(String(obj(read!['texts'], 'the frame\'s texts')[LABEL])), 'the label bound to the light edge reads 6 W').toBe('6 W');
  }, TIMEOUT);

  it(`${AC[4]} a planted label typed as "6 W" fails honest numbers, naming the item`, () => {
    const [typed] = flowRun(bin(FULL), folder(), [TYPED], {}, [show(TYPED, labelled('6 W'))]);
    expect(unsourced(typed!).some(namesLabel), `the label typed as "6 W" fails honest numbers, naming ${LABEL}: ${brief(typed!['issues'], 2500)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[4]} a planted band whose width is typed in px instead of read from its value fails, naming the edge`, () => {
    const [clean, typed] = flowRun(bin(FULL), folder(), [CLEAN, PX], {}, [show(CLEAN, lampFilm('The lamp')), show(PX, lampFilm('The lamp, its light band typed 12 px', undefined, { typedWidth: 12 }))]);
    presented(clean!, 'the control: the lamp graph with no width typed');
    expect(errorsOf(entriesOf(clean!)).map((e) => brief(e, 600)), 'the control raises no error').toEqual([]);
    const naming = errorsOf(entriesOf(typed!)).filter((e) => namesEdge(e, LIGHT_EDGE, 0));
    expect(naming.length, `the band typed 12 px wide fails, an error naming the edge ${LIGHT_EDGE}: ${brief(typed!, 2500)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
