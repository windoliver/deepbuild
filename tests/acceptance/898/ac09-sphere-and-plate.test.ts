import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { drawnOf } from '../2014/helpers.ts';
import { finalOf, frameAt, framesOf, inset, look, px, requireGpu, runGpu, strip, useBins, view3d, writeJson, type Cam } from '../506/helpers.ts';
import { DOC, Script, binOf, prebuild, presented, putEvidence, runShow, scenario, useTemp } from '../900/helpers.ts';
import { R_KM, triangleArea, triangleDistanceFromOrigin, type LonLat, type V3, type Xy } from './closed-forms.ts';
import { globe } from './fixtures.ts';
import { AC, COLORS, TIMEOUT, accepted, answers, arr, figure, land, none, num, obj, picture, places, projection, putShapes, realms, regionsParams, shapesAsset, show, useDir, useRender, withId, type Image, type JsonObject } from './helpers.ts';
import { mesh, onePolygon, shapeBytes } from './shapes.ts';

prebuild();
const render = useRender();
const bins = useBins(['deep-gpu']);
const dir = useDir();
const temp = useTemp();
const D = DOC(9);

function built(evidence: string, document: JsonObject, items: string[], what: string): JsonObject {
  const s = new Script();
  const shown = s.present(D, strip(document));
  const replies = runShow(binOf(), scenario(evidence, [D], [...s.calls, { call: 'geometry', doc: D, items, at: s.now + 1_000_000 }]), what);
  presented(replies[shown]!, what);
  return replies[replies.length - 1]!;
}
function positionsOf(reply: JsonObject, what: string): Record<string, V3> {
  const row = arr(reply['items'], `${what}: the geometry reply's items`).map((r) => obj(r, 'an item')).find((r) => r['id'] === 'places');
  expect(row, `${what}: the geometry reply has places: ${show(reply)}`).toBeDefined();
  return Object.fromEntries(Object.entries(obj(row!['rows'], `${what}: the places' rows`)).map(([key, r]) => {
    const place = obj(obj(r, key)['place'], `${what}: ${key}'s place`);
    return [key, (['x', 'y', 'z'] as const).map((axis) => num(place[axis], `${what}: ${key}'s ${axis}`)) as V3];
  }));
}
const apartBy = (got: V3 | undefined, want: V3): number => (got ? Math.max(...got.map((v, i) => Math.abs(v - want[i]!))) : Infinity);

const SPHERE_CAM: Cam = { kind: 'orthographic', position: [2, 1.5, 4], target: [0, 0, 0], viewWidth: 3, size: [480, 360] };
const PX_PER_M = SPHERE_CAM.size[0] / 3;

const PLATE_M = 1000;
const M_PER_KM = 100;
const EXAGGERATE = 1.5;
const coneHeight = (x: number, z: number): number => 0.4 * Math.max(0, 500 - Math.hypot(x, z));
const CONE: JsonObject = { kind: 'plate@1', params: { terrain: { height: '0.4 * max(0, 500 - length(position))', size: [PLATE_M, PLATE_M], spacing: 10, tile: 500, lod_levels: 1 } } };
const onPlate = (x: number, z: number): LonLat => [x, -z].map((m) => ((m / M_PER_KM / R_KM) * 180) / Math.PI) as LonLat;
const ABOVE: Cam = { kind: 'orthographic', position: [0, 450, 0], target: [0, 0, 0], viewWidth: PLATE_M, size: [500, 500] };
const FIELD: Xy[] = [[-150, 240], [180, 210], [230, -120], [-40, -250], [-260, -180]];

describe(`${AC[9]} places and regions on a sphere and on a terrain plate`, () => {
  it(`${AC[9]} on a sphere of radius 1 m, (90°E, 0°) lands at (1, 0, 0) and the north pole at (0, 1, 0) within 1e-6 m, and a region strays at most 0.5 px from the sphere`, () => {
    const evidence = temp();
    const cell = mesh({ columns: 1, rows: 1, west: 0, south: 0, cell: 30, steps: 10 });
    const sha = putEvidence(evidence, shapeBytes(cell));
    const document = globe('A globe', SPHERE_CAM, { sphere: { radius: 1 } }, { places: places('places', { origin: [0, 0], east: [90, 0], pole: [0, 90] }), realms: realms(), land: land() }, shapesAsset(sha));
    const reply = built(evidence, document, ['places', 'land'], 'AC9 the globe');
    const at = positionsOf(reply, 'AC9 the globe');
    const want: Record<string, V3> = { origin: [0, 0, 1], east: [1, 0, 0], pole: [0, 1, 0] };
    none(Object.entries(want).flatMap(([key, w]) => (apartBy(at[key], w) <= 1e-6 ? [] : [`${key} lands at ${show(at[key])}, want ${show(w)}`])), 'the places on the sphere');

    const { tris } = drawnOf(reply, 'land', 'AC9 the region on the globe');
    const area = tris.reduce((s, [a, b, c]) => s + triangleArea(a!, b!, c!), 0);
    const sphere = (Math.PI / 6) * Math.sin(Math.PI / 6);
    expect(Math.abs(area / sphere - 1), `the region's surface covers ${area.toFixed(4)} m² of the cell's ${sphere.toFixed(4)} m²`).toBeLessThan(0.01);
    const stray = Math.max(...tris.flatMap(([a, b, c]) => [1 - triangleDistanceFromOrigin(a!, b!, c!), ...[a!, b!, c!].map((v) => Math.hypot(...v) - 1)]));
    expect(stray * PX_PER_M, 'the region\'s farthest stray from the sphere, px at the test view').toBeLessThanOrEqual(0.5);
  }, TIMEOUT);

  it(`${AC[9]} on a terrain plate shaped as a cone, a place's y equals the plate's height there × exaggerate within 1 mm`, () => {
    const spots: Record<string, Xy> = { near: [30, 40], north: [120, -160], west: [-240, 70] };
    const document = globe('A cone', ABOVE, { plate: { plate: 'cone', scale: M_PER_KM, exaggerate: EXAGGERATE } }, { cone: CONE, places: places('places', Object.fromEntries(Object.entries(spots).map(([k, [x, z]]) => [k, onPlate(x, z)]))) });
    const at = positionsOf(built(temp(), document, ['places'], 'AC9 the cone'), 'AC9 the cone');
    none(Object.entries(spots).flatMap(([key, [x, z]]) => {
      const want: V3 = [x, coneHeight(x, z) * EXAGGERATE, z];
      return apartBy(at[key], want) <= 1e-3 ? [] : [`${key} lands at ${show(at[key])}, want ${show(want)}`];
    }), 'the places on the cone');
  }, TIMEOUT);

  it(`${AC[9]} regions cast on the plate by a projected inset, seen from straight above, sit within 1 px of the 2D map's edges`, () => {
    requireGpu();
    const store = dir();
    const sha = putShapes(store, shapeBytes(onePolygon('field', FIELD.map(([x, z]) => onPlate(x, z)))));
    const cast = inset({
      size: [800, 800], px_per_unit: 2, content: { land: { kind: 'marks@1', order: 'a0', role: 'data', params: regionsParams() } },
      project: { onto: 'cone', from: 'down', depth: 'auto', fade: { edge: 0, angle: 75 } },
    });
    const document = globe('A cast field', ABOVE, { plate: { plate: 'cone', scale: M_PER_KM, exaggerate: 1 } }, { cone: CONE, realms: realms('tint', 'beacon'), cast }, shapesAsset(sha));
    const [reply] = runGpu(bins('deep-gpu'), store, [view3d({ doc: writeJson(store, 'cast.json', document), look: look(), size: ABOVE.size, assets: { [sha]: join(store, sha) } })]);
    const above = finalOf(store, frameAt(framesOf(reply!, 'the cone from above'), 0, 'the cone from above'), 'the cone from above');

    const scale = (M_PER_KM * ABOVE.size[0]) / PLATE_M;
    const flat = withId('doc-898-flat', figure('The field on a 2D map', ABOVE.size, [projection({ kind: 'equirectangular', center: [0, 0], scale, at: [ABOVE.size[0] / 2, ABOVE.size[1] / 2] }), realms('tint', 'beacon'), land()], shapesAsset(sha)));
    const out = join(store, 'flat.png');
    const tinted: JsonObject = { light: { ground: [...COLORS.ground], ink: [...COLORS.ink], tint: [0xf5, 0x9a, 0x3c], beacon: [0x2c, 0x8f, 0xd6] } };
    accepted(answers(render(), 'raster', [{ out, doc: flat, look: tinted, t: 0, view: { zoom: 1 }, store }])[0], 'the 2D map');
    const map = picture(out);
    expect([above.width, above.height, map.width, map.height], 'both pictures cover the same 1,000 m at 2 m a pixel').toEqual([500, 500, 500, 500]);

    const inField = (im: Image, x: number, y: number): boolean => { const [r, , b] = px(im as never, x, y); return r - b > 92; };
    const beside = [-1, 0, 1];
    let covered = 0;
    const off: string[] = [];
    for (let y = 1; y < 499; y++) for (let x = 1; x < 499; x++) {
      const here = inField(above as never, x, y);
      if (here) covered++;
      if (here !== inField(map, x, y) && !beside.some((dy) => beside.some((dx) => inField(map, x + dx, y + dy) === here))) off.push(`(${x}, ${y})`);
    }
    expect(covered, 'the cast field is drawn').toBeGreaterThan(30_000);
    expect(off.slice(0, 12), `${off.length} pixels of the cast field sit more than 1 px from the 2D map's edge`).toEqual([]);
  }, TIMEOUT);
});
