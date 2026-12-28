import { describe, expect, it } from 'vitest';
import { DOC, Script, appendedOf, binOf, isObject, prebuild, presented, pxFromCenter, runShow, scenario, useTemp, viewOf, type Pt } from '../900/helpers.ts';
import { albersInverse, lonApart, type Albers, type Xy } from './closed-forms.ts';
import { AC, TIMEOUT, arr, figure, pageCamera, projection, show, type JsonObject } from './helpers.ts';

prebuild();
const temp = useTemp();
const D = DOC(8);
const PAGE: Xy = [960, 600];
const RECT: [number, number, number, number] = [0, 0, 480, 300];
const ALBERS: Albers = { center: [105, 36], parallels: [25, 47], scale: 0.1, at: [480, 300] };
const CLICKS: Pt[] = [[150.5, 90.5], [321.5, 201.5]];
const EASE_S = 0.4;

function mapDoc(): JsonObject {
  const sea: JsonObject = { id: 'sea', kind: 'rect@1', name: 'Sea', role: 'part', params: { box: [0, 0, ...PAGE], paint: { fill: { role: 'muted' } } } };
  return figure('An Albers map you can point at', PAGE, [pageCamera(PAGE), projection({ kind: 'albers', ...ALBERS }), sea], {
    camera: 'cam', transport: { span: '6s', frame_rate: [60, 1] }, requires: { modules: { geo: '^1', input: '^1' } },
    controls: {
      aim: { kind: 'point', class: 'document', label: 'Point at the map', role: 'application', on: { geo: 'map' } },
      jump: { class: 'viewer', role: 'button', verb: 'camera.goto', label: 'Go to the point', goto: { to: 'aim', ease: EASE_S } },
    },
  });
}

describe(`${AC[8]} a point control on an Albers map`, () => {
  for (const click of CLICKS) {
    it(`${AC[8]} a click at pixel center (${click.join(', ')}) reports the inverse of its position within 1e-9°, and camera.goto centers the view on it within 0.5 px`, () => {
      const s = new Script();
      const shown = s.present(D, mapDoc());
      const before = s.scope();
      const [down, up] = s.click(click);
      const after = s.scope(EASE_S * 1000 + 300);
      const replies = runShow(binOf(), scenario(temp(), [D], s.calls, { rect: RECT }), 'AC8 the click');
      presented(replies[shown]!, 'AC8 the Albers map');

      const start = viewOf(replies[before]!, 'AC8 before the click');
      const k = start.width / start.rect[2]!;
      const page: Xy = [start.target[0]! + (click[0] - start.rect[0]! - start.rect[2]! / 2) * k, start.target[1]! + (click[1] - start.rect[1]! - start.rect[3]! / 2) * k];
      const want = albersInverse(ALBERS, page);
      const entry = [down, up].flatMap((i) => appendedOf(replies[i]!, 'AC8 the click')).find((e) => e['control'] === 'aim');
      expect(entry, `the click writes an entry of aim: ${show([replies[down], replies[up]])}`).toBeDefined();
      const value = entry!['value'];
      const geo = arr(isObject(value) ? value['geo'] : undefined, 'the entry\'s geo').map(Number);
      expect(Math.max(lonApart(geo[0]!, want[0]), Math.abs(geo[1]! - want[1])), `the click reports ${show(geo)}, want ${show(want)}, off by (°)`).toBeLessThanOrEqual(1e-9);

      expect(pxFromCenter(start, page), 'the clicked point starts away from the view\'s center').toBeGreaterThan(50);
      expect(pxFromCenter(viewOf(replies[after]!, 'AC8 after the goto'), page), 'the goto centers the view on the clicked point (px off)').toBeLessThanOrEqual(0.5);
    }, TIMEOUT);
  }
});
