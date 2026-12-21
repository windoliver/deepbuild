import { DAY_SKY, doc3, sunItem, toScreen, type Cam, type V3 } from '../506/helpers.ts';
import { f64Column, strColumn } from '../1370/helpers.ts';
import { COVER, coneHeight, coverFigure, onPlate, type LonLat } from '../1371/fixtures.ts';
import { arr, num, obj, type JsonObject, type JsonValue } from '../1371/helpers.ts';

export const THEMATIC_PAGE: [number, number] = [260, 120];
export const THEMATIC_ZOOM = 4;
export const thematicFigure = (sha: string): JsonObject => ({ ...coverFigure(sha), size: [...THEMATIC_PAGE] });

type Pinhole = Extract<Cam, { kind: 'perspective' }>;
export const VIEW: Pinhole = { kind: 'perspective', position: [0, 1100, 1500], target: [0, 40, 80], fov: 42, size: [1280, 800] };
export const DRAPE_SUN = 45;
export const MARGIN = 32;
export const KEY_MARGIN = 160;

const PLATE_M = 1000;
const M_PER_KM = 100;
const plateCorners = (heightAt: (x: number, z: number) => number): Record<string, V3> => Object.fromEntries([-1, 1].flatMap((sx) => [-1, 1].map((sz): [string, V3] => {
  const [x, z] = [(sx * PLATE_M) / 2, (sz * PLATE_M) / 2];
  return [`the plate's corner (${x}, ${z})`, [x, heightAt(x, z), z]];
})));

export function drapedPoints(): Record<string, V3> {
  const points: Record<string, V3> = { ...plateCorners(coneHeight), "the cone's peak": [0, coneHeight(0, 0), 0] };
  for (const lon of [COVER.west, COVER.west + COVER.width * COVER.step]) for (const lat of [COVER.north, COVER.north - COVER.height * COVER.step]) {
    const [x, z] = onPlate([lon, lat]);
    points[`the grid's corner (${lon}°, ${lat}°)`] = [x, coneHeight(x, z), z];
  }
  return points;
}

interface Place { key: string; at: LonLat; people: number }
const PLACES: Place[] = [
  { key: 'hill', at: [-0.03, 0.025], people: 2400 },
  { key: 'ford', at: [0, 0.03], people: 900 },
  { key: 'mill', at: [0.028, 0.018], people: 3000 },
  { key: 'quay', at: [-0.018, -0.004], people: 1500 },
  { key: 'moor', at: [0.012, 0.002], people: 450 },
  { key: 'dene', at: [-0.026, -0.028], people: 120 },
  { key: 'wold', at: [0.006, -0.022], people: NaN },
];
const PEOPLE_DOMAIN: [number, number] = [0, 3000];
const HEIGHT_RANGE_M: [number, number] = [0, 240];
const KEY_AT: LonLat = [0.026, -0.026];
const KEY_VALUES = [500, 1000, 2000];
const trueHeight = (people: number): number => (people * HEIGHT_RANGE_M[1]) / PEOPLE_DOMAIN[1];
const standing = (at: LonLat, people: number): [V3, V3] => {
  const [x, z] = onPlate(at);
  return [[x, 0, z], [x, trueHeight(people), z]];
};

export function spikePoints(): Record<string, V3> {
  const points: Record<string, V3> = plateCorners(() => 0);
  for (const { key, at, people } of PLACES.filter((p) => Number.isFinite(p.people))) {
    const [base, top] = standing(at, people);
    points[`${key}'s spike base`] = base;
    points[`${key}'s spike top`] = top;
  }
  return points;
}

export function keyPoints(): Record<string, V3> {
  return Object.fromEntries(KEY_VALUES.flatMap((value) => {
    const [base, top] = standing(KEY_AT, value);
    return [[`the key's ${value} spike base`, base], [`the key's ${value} spike top`, top]];
  }));
}

export function outOfFrame(cam: Cam, points: Record<string, V3>, margin: number): string[] {
  return Object.entries(points).flatMap(([name, p]) => {
    const s = toScreen(cam, p);
    const inside = s.depth > 0 && s.x >= margin && s.x <= cam.size[0] - margin && s.y >= margin && s.y <= cam.size[1] - margin;
    return inside ? [] : [`${name} lands at (${s.x.toFixed(0)}, ${s.y.toFixed(0)}) px, not ${margin} px inside the ${cam.size.join(' × ')} frame`];
  });
}

export function glyphsOffPage(answer: JsonObject, [width, height]: [number, number]): string[] {
  return Object.entries(obj(answer['texts'], 'the raster answer: texts')).flatMap(([id, text]) =>
    arr(obj(text, `texts.${id}`)['glyphs'] ?? [], `texts.${id}.glyphs`).flatMap((g: JsonValue, i) => {
      const glyph = obj(g, `texts.${id}.glyphs[${i}]`);
      const [, , , , e, f] = arr(glyph['transform'], `texts.${id}.glyphs[${i}].transform`).map((v) => num(v, `texts.${id}.glyphs[${i}].transform`));
      const right = e! + num(glyph['advance'], `texts.${id}.glyphs[${i}].advance`);
      return e! >= 0 && right <= width && f! >= 0 && f! <= height ? [] : [`${id}'s glyph ${i} spans x ${e!.toFixed(1)}–${right.toFixed(1)} at y ${f!.toFixed(1)}, past the ${width} × ${height} page`];
    }));
}

const cameraOf = (c: Pinhole): JsonObject => ({
  kind: 'camera@1', params: { projection: 'perspective', position: [...c.position], target: [...c.target], fov: c.fov, near: 1, far: 5000 },
});
const geo: JsonObject = { lon: 'lon', lat: 'lat', scale: 'geo' };

export const peopleSpikesDoc = (): JsonObject => doc3('doc-1371-redraft-spikes', 'People by place as spikes, with their key', VIEW.size, {
  cam: cameraOf(VIEW), sky: DAY_SKY, sun: sunItem(3, 50),
  ground: { kind: 'plate@1', params: { terrain: { height: '0', size: [PLATE_M, PLATE_M], spacing: 10, tile: 500, lod_levels: 1 }, paint: { fill: { role: 'card' } } } },
  map: { kind: 'projection@1', params: { kind: 'equirectangular', center: [0, 0], scale: M_PER_KM, placement: { plate: { plate: 'ground', scale: M_PER_KM, exaggerate: 1 } } }, at: { pos: [0, 0, 0] } },
  heights: { kind: 'scale@1', params: { type: 'linear', domain: [...PEOPLE_DOMAIN], range: [...HEIGHT_RANGE_M], zero: true } },
  spikes: {
    kind: 'marks@1', params: {
      mark: 'box', n: PLACES.length, key: 'place',
      columns: {
        place: strColumn(PLACES.map((p) => p.key)), lon: f64Column(PLACES.map((p) => p.at[0])), lat: f64Column(PLACES.map((p) => p.at[1])),
        people: f64Column(PLACES.map((p) => p.people), { unit: 'people' }),
      },
      encode: { x: geo, y: geo },
      height: { column: 'people', scale: 'heights', key: { at: [...KEY_AT], values: [...KEY_VALUES] } },
      paint: { fill: { role: 'beacon' } },
    },
  },
}, {
  description: 'People by place as spikes on a flat plate, with their key, a fixture the #1371 AC9 redraft draws for the taste call.',
  seed: 1371, requires: { modules: { scene3d: '^1', marks2d: '^1', effects: '^1', geo: '^1' } },
});
