import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, Script, binOf, prebuild, presented, putEvidence, rowsOf, runShow, scenario, useTemp } from '../900/helpers.ts';
import { seeded } from './closed-forms.ts';
import { GRID_PAGE, SPAN_S, gridAt, gridItems, yearsPassing } from './fixtures.ts';
import { AC, COLORS, FRAME, LOOK, TIMEOUT, accepted, answers, apart, figure, none, pageCamera, picture, pixelAt, putShapes, shapesAsset, show, useDir, useRender, withId, type JsonObject } from './helpers.ts';
import { PROVINCES, provinceKey, provinces, realmOf, shapeBytes } from './shapes.ts';

prebuild();
const render = useRender();
const dir = useDir();
const temp = useTemp();
const SWITCH_FRAME = 60;
const FRAMES = SPAN_S * 60;
const movingGrid = (sha: string): JsonObject => figure('Nine provinces through two periods', GRID_PAGE, gridItems(), { ...shapesAsset(sha), ...yearsPassing });

describe(`${AC[6]} the center cell's realm changes at the first frame of period 2`, () => {
  it(`${AC[6]} the center cell shows B's role in the last frame of period 1 and A's in the first of period 2`, () => {
    const sha = putShapes(dir(), shapeBytes(provinces()));
    const doc = withId('doc-898-moving', movingGrid(sha));
    const frames = [0, SWITCH_FRAME - 1, SWITCH_FRAME, FRAMES - 1];
    const outs = frames.map((n) => join(dir(), `frame-${n}.png`));
    const replies = answers(render(), 'raster', frames.map((n, i) => ({ out: outs[i]!, doc, look: LOOK, t: n * FRAME, view: { zoom: 1 }, antialias: false, store: dir() })));
    none(frames.flatMap((n, i) => {
      accepted(replies[i], `frame ${n}`);
      const got = pixelAt(picture(outs[i]!), gridAt([1.5, 1.5]));
      const role = n < SWITCH_FRAME ? 'term_yellow' : 'term_blue';
      return apart(got, COLORS[role]) <= 1 ? [] : [`frame ${n}'s center cell is ${show(got)}, want ${role} ${show(COLORS[role])}`];
    }), 'the center cell\'s fill');
  }, TIMEOUT);

  it(`${AC[6]} seeking to any frame gives the evaluated data playing to it gives`, () => {
    const evidence = temp();
    const doc = movingGrid(putEvidence(evidence, shapeBytes(provinces())));
    const evaluated = (order: number[], what: string): Map<number, { hash: string; realms: Record<string, unknown> }> => {
      const s = new Script();
      const shown = s.present(DOC(898), { ...doc, items: { cam: { order: 'Zz', ...pageCamera(GRID_PAGE) }, ...(doc['items'] as JsonObject) }, camera: 'cam' });
      const asked = order.map((n) => s.eval(DOC(898), n * FRAME, { rows: { land: ['realm'] }, dataHash: true }));
      const replies = runShow(binOf(), scenario(evidence, [DOC(898)], s.calls), what);
      presented(replies[shown]!, what);
      return new Map(order.map((n, i) => {
        const reply = replies[asked[i]!]!;
        const realms = Object.fromEntries(rowsOf(reply, 'land', `${what}, frame ${n}`).map((r) => [String(r.key), r.values['realm']]));
        expect(typeof reply['data_hash'], `${what}, frame ${n}: data_hash`).toBe('string');
        return [n, { hash: String(reply['data_hash']), realms }];
      }));
    };
    const inOrder = Array.from({ length: FRAMES }, (_, n) => n);
    const random = seeded(6);
    const shuffled = inOrder.map((n) => [random(), n] as const).sort((a, b) => a[0] - b[0]).map(([, n]) => n);
    const played = evaluated(inOrder, 'AC6 playing');
    const sought = evaluated(shuffled, 'AC6 seeking');
    const want = [1, 2].map((period) => Object.fromEntries(PROVINCES.map(([c, r]) => [provinceKey(c, r), realmOf(c, r, period)])));
    none(inOrder.flatMap((n) => {
      const a = played.get(n)!, b = sought.get(n)!;
      const failures = a.hash === b.hash && show(a.realms) === show(b.realms) ? [] : [`frame ${n} evaluates to ${b.hash} when sought and ${a.hash} when played`];
      const realms = want[n < SWITCH_FRAME ? 0 : 1]!;
      return PROVINCES.every(([c, r]) => a.realms[provinceKey(c, r)] === realms[provinceKey(c, r)]) ? failures : [...failures, `frame ${n}'s realms are ${show(a.realms)}, want ${show(realms)}`];
    }), 'seeking equals playing');
    expect(played.get(SWITCH_FRAME - 1)!.hash, 'the switch changes the evaluated data').not.toBe(played.get(SWITCH_FRAME)!.hash);
  }, TIMEOUT);
});
