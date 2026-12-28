import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { R_KM, greatCircleLat, type Xy } from './closed-forms.ts';
import { ROUTE, ROUTE_AT as AT, ROUTE_SCALE as SCALE, routeDoc } from './fixtures.ts';
import { AC, COLORS, LOOK, TIMEOUT, accepted, answers, apart, arr, figure, legs, none, num, obj, picture, pixel, plantedFails, projection, show, useDir, useRender, withId, type Image, type JsonObject } from './helpers.ts';

const render = useRender();
const dir = useDir();
const DEG = Math.PI / 180;
const MAX_STRAY_PX = 0.25;
const F32_SLACK_PX = 1e-3;
const ZOOM = 4;
const ROUTE_DOC = routeDoc();
const xOf = (lon: number): number => AT[0] + SCALE * R_KM * lon * DEG;
const yOf = (lat: number): number => AT[1] - SCALE * R_KM * lat * DEG;
const lonOf = (x: number): number => (x - AT[0]) / (SCALE * R_KM * DEG);
const APEX = greatCircleLat(...ROUTE, 0);

function piecesOf(document: JsonObject, item: string, zoom: number, planted?: string): Xy[][] {
  const [answer] = answers(render(), 'geometry', [{ doc: document, item, t: 0, look: LOOK, view: { zoom }, ...(planted ? { planted } : {}) }]);
  accepted(answer, `the geometry of ${item}${planted ? ` with the planted ${planted}` : ''}`);
  return arr(answer!['subpaths'], `${item}: subpaths`).map((s) => arr(obj(s, 'a subpath')['points'], `${item}: points`).map((p) => arr(p, 'a point').map((v) => num(v, 'a coordinate')) as Xy));
}
function strayFailures(planted?: string): string[] {
  const pieces = piecesOf(ROUTE_DOC, 'route', ZOOM, planted);
  if (pieces.length !== 1) return [`route draws ${pieces.length} pieces, want 1`];
  const points = pieces[0]!;
  const ends = [points[0]!, points[points.length - 1]!];
  const failures = ends.flatMap((p, i) => {
    const want: Xy = [xOf(ROUTE[i]![0]), yOf(60)];
    const off = Math.hypot(p[0] - want[0], p[1] - want[1]) * ZOOM;
    return off <= MAX_STRAY_PX ? [] : [`route's end ${i + 1} is ${off.toFixed(3)} px from ${show(ROUTE[i])}`];
  });
  let worst = 0, atLon = 0, apex = Infinity;
  points.slice(1).forEach((b, i) => {
    const a = points[i]!;
    const level = Math.cos(Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])));
    for (let k = 0; k <= 64; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / 64, y = a[1] + ((b[1] - a[1]) * k) / 64;
      const stray = Math.abs(y - yOf(greatCircleLat(...ROUTE, lonOf(x)))) * level * ZOOM;
      if (stray > worst) { worst = stray; atLon = lonOf(x); }
    }
    if (Math.min(a[0], b[0]) <= AT[0] && Math.max(a[0], b[0]) >= AT[0] && a[0] !== b[0]) {
      const y = a[1] + ((AT[0] - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
      apex = Math.abs(y - yOf(APEX)) * ZOOM;
    }
  });
  if (!(apex <= MAX_STRAY_PX)) failures.push(`route passes ${apex.toFixed(3)} px from 60.378°N at 0°`);
  if (!(worst <= MAX_STRAY_PX + F32_SLACK_PX)) failures.push(`route strays ${worst.toFixed(3)} px from the great circle at ${atLon.toFixed(2)}°`);
  return failures;
}
const inked = (im: Image, x: number, y: number): boolean => apart(pixel(im, x, y), COLORS.ground) > 60;

describe(`${AC[3]} great-circle lines follow the curve and are cut at the antimeridian`, () => {
  it(`${AC[3]} the line from (−10°, 60°) to (10°, 60°) passes through 60.378°N at 0° within 0.25 px, and drawn straight it fails, naming route`, () => {
    expect(APEX, 'the great circle\'s latitude at 0°').toBeCloseTo(60.378, 3);
    none(strayFailures(), 'the great-circle line');

    const out = join(dir(), 'route.png');
    const [answer] = answers(render(), 'raster', [{ out, doc: ROUTE_DOC, look: LOOK, t: 0, view: { zoom: ZOOM } }]);
    accepted(answer, 'the route\'s raster');
    const im = picture(out);
    const column = Math.round(AT[0] * ZOOM);
    const rows = Array.from({ length: im.height }, (_, y) => y).filter((y) => inked(im, column, y));
    expect(rows.length, 'the line\'s ink at 0° is the line\'s width').toBeGreaterThanOrEqual(3);
    const middle = rows.reduce((s, y) => s + y + 0.5, 0) / rows.length;
    expect(Math.abs(middle - yOf(APEX) * ZOOM), `the ink at 0° is centred on 60.378°N (rows ${show(rows)})`).toBeLessThanOrEqual(1);

    plantedFails(strayFailures('straight_geodesic'), 'route', 'straight_geodesic');
  }, TIMEOUT);

  it(`${AC[3]} a line from 170°E to 170°W on the equator draws two pieces cut at the antimeridian, with no pixel between them`, () => {
    const size: Xy = [840, 420];
    const middle: Xy = [420, 210];
    const scale = 0.02;
    const edge = (lon: number): number => middle[0] + scale * R_KM * lon * DEG;
    const document = withId('doc-898-dateline', figure('Across the antimeridian', size, [projection({ kind: 'equirectangular', center: [0, 0], scale, at: middle }), legs('dateline', [[[170, 0], [-170, 0]]])]));
    const spans = piecesOf(document, 'dateline', 1).map((p) => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0]))]).sort((a, b) => a[0]! - b[0]!);
    expect(spans.length, `the line draws two pieces: ${show(spans)}`).toBe(2);
    const want = [[edge(-180), edge(-170)], [edge(170), edge(180)]];
    none(spans.flatMap((s, i) => (apart(s, want[i]!) <= MAX_STRAY_PX ? [] : [`piece ${i + 1} spans ${show(s)} u, want ${show(want[i])}`])), 'each piece runs from its end to the antimeridian');

    const out = join(dir(), 'dateline.png');
    const [answer] = answers(render(), 'raster', [{ out, doc: document, look: LOOK, t: 0, view: { zoom: 1 } }]);
    accepted(answer, 'the dateline\'s raster');
    const im = picture(out);
    const columns = Array.from({ length: im.width }, (_, x) => x).filter((x) => Array.from({ length: im.height }, (_, y) => y).some((y) => inked(im, x, y)));
    expect(columns.some((x) => x < edge(-170)) && columns.some((x) => x > edge(170)), 'both pieces are drawn').toBe(true);
    expect(columns.filter((x) => x > edge(-170) + 1 && x + 1 < edge(170) - 1), 'no pixel is drawn across the map between the pieces').toEqual([]);
  }, TIMEOUT);
});
