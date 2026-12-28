import { describe, expect, it } from 'vitest';
import { DOC, MS, SESSION, Script, binOf, prebuild, presented, putEvidence, runShow, scenario, toPanel, useTemp, type Pt } from '../900/helpers.ts';
import { GRID_PAGE, gridAt, gridItems } from './fixtures.ts';
import { AC, TIMEOUT, arr, figure, obj, pageCamera, shapesAsset, show, type JsonObject } from './helpers.ts';
import { enclave, shapeBytes } from './shapes.ts';

prebuild();
const temp = useTemp();
const D = DOC(7);
const RECT: [number, number, number, number] = [0, 0, 480, 480];

describe(`${AC[7]} a region with a hole that holds another region`, () => {
  it(`${AC[7]} a click inside the hole picks the enclave and one in the ring picks the outer region`, () => {
    const evidence = temp();
    const sha = putEvidence(evidence, shapeBytes(enclave()));
    const doc = figure('An enclave', GRID_PAGE, [pageCamera(GRID_PAGE), ...gridItems()], { ...shapesAsset(sha), camera: 'cam' });
    const view = { target: [GRID_PAGE[0] / 2, GRID_PAGE[1] / 2, 0], width: GRID_PAGE[0], rect: RECT };
    const at = (lon: number, lat: number): Pt => toPanel(view, gridAt([lon, lat]));
    const s = new Script();
    const shown = s.present(D, doc);
    s.scope();
    const pointers = { 'the hole': at(1.5, 1.5), 'the ring\'s west': at(0.5, 1.5), 'the ring\'s north': at(1.5, 2.5) };
    const asks: JsonObject[] = Object.values(pointers).map((pointer, i) => ({ call: 'ask', at: s.now + (i + 1) * 200 * MS, panel: 'p1', session: SESSION, words: 'which one', pointer }));
    const read: JsonObject = { call: 'messages', at: s.now + 2000 * MS, session: SESSION };
    const replies = runShow(binOf(), scenario(evidence, [D], [...s.calls, ...asks, read], { rect: RECT }), 'AC7 the enclave');
    presented(replies[shown]!, 'AC7 the enclave');
    const messages = arr(replies[replies.length - 1]!['messages'], 'the session\'s messages');
    const picked = messages.map((m) => obj(obj(m, 'a message')['attachment'], 'its attachment')['handles']);
    expect(picked, `what ${Object.keys(pointers).join(', ')} pick: ${show(messages)}`).toEqual([[`doc:${D}#land#enclave`], [`doc:${D}#land#outer`], [`doc:${D}#land#outer`]]);
  }, TIMEOUT);
});
