import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { trianglesOf } from './glb.ts';
import { ASSET_TOOLS, TIMEOUT, convertIn, convertTools, installTools, openWorld, serve, sha256, show, shown, stored, storedGlbs } from './helpers.ts';
import { convertLwo, facingsOf, readLwo, type Facing } from './lwo.ts';

const AC1 = 'AC1 #5130.89e0eb72';
const CUBE = readFileSync(join(ASSET_TOOLS, 'fixtures', 'convert', 'cube.lwo'));
const SOURCE = 'fixture.lwo';
const HONEST = 'lwo-reversed@1.0.0';
const PLANTED = 'lwo-keeps-cw@1.0.0';
const PARAMS = { from: 'lwo', to: 'glb' };

const against = (facings: Facing[]) => facings.filter((f) => !(f.agreement > 0.999)).map((f) => `triangle ${f.triangle} (polygon ${f.polygon ?? 'none'}): ${f.agreement}`);
const along = (facings: Facing[]) => facings.filter((f) => !(f.agreement < -0.999)).map((f) => `triangle ${f.triangle} (polygon ${f.polygon ?? 'none'}): ${f.agreement}`);
const perPolygon = (facings: Facing[]) => facings.reduce<Record<string, number>>((n, f) => ({ ...n, [`${f.layer} ${f.polygon}`]: (n[`${f.layer} ${f.polygon}`] ?? 0) + 1 }), {});
const TWO_PER_QUAD = Object.fromEntries([0, 1, 2, 3, 4, 5].map((p) => [`cube ${p}`, 2]));

describe(`${AC1} an LWO's polygons face the same way in the .glb once z is negated`, () => {
  it(`${AC1} the LWO cube fixture converts to a .glb whose every triangle faces the way its source polygon does once z is negated; a planted convert that keeps the file's clockwise winding fails, naming the layer and a polygon`, async () => {
    const source = readLwo(CUBE);
    expect(source.layers.map((l) => [l.name, l.points.length, l.polygons.map((p) => p.points.length)]), 'the cube fixture holds one layer, cube, of 8 points and 6 quads').toEqual([['cube', 8, [4, 4, 4, 4, 4, 4]]]);
    const w = await openWorld([{ name: SOURCE, bytes: CUBE }]);
    let armed = false;
    const honest = serve(w, HONEST, (file) => convertLwo(file, false));
    const planted = serve(w, PLANTED, (file) => convertLwo(file, armed));
    const installed = await installTools(w, 'lwo', [honest, planted]);
    expect(installed.code, `deep install of the plug-in holding ${HONEST} and ${PLANTED}, each reading from: lwo, qualifies both on convert's LWO fixtures: ${shown(installed)}`).toBe(0);
    expect(await convertTools(w), `deep_job lists ${HONEST} and ${PLANTED} as tools of convert`).toEqual(expect.arrayContaining([HONEST, PLANTED]));
    armed = true;
    const plantedBefore = planted.wrote.length;

    const ran = await convertIn(w, HONEST, PARAMS, SOURCE);
    expect(ran.value.status, `the convert of the cube on ${HONEST} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const sha = String(ran.value.outputs?.mesh?.sha256 ?? '');
    const glb = stored(w, sha);
    expect(glb && sha256(glb), `the evidence store holds the honest convert's mesh ${sha} by its sha256`).toBe(sha);
    const honestFacings = facingsOf(trianglesOf(glb!), source);
    expect(honestFacings.length, `the honest .glb holds the cube's 12 triangles: ${show(honestFacings)}`).toBe(12);
    expect(perPolygon(honestFacings), 'each of the cube layer\'s 6 quads is 2 of the honest .glb\'s triangles').toEqual(TWO_PER_QUAD);
    expect(against(honestFacings), 'every triangle of the honest .glb faces the way its source polygon does once z is negated').toEqual([]);

    const before = storedGlbs(w);
    const failed = await convertIn(w, PLANTED, PARAMS, SOURCE);
    expect(planted.wrote.length, `the planted convert ran on the cube once it was armed and wrote one .glb: ${failed.text.slice(0, 1500)}`).toBe(plantedBefore + 1);
    const plantedFacings = facingsOf(trianglesOf(planted.wrote.at(-1)!), source);
    expect(perPolygon(plantedFacings), 'each of the cube layer\'s 6 quads is 2 of the planted .glb\'s triangles').toEqual(TWO_PER_QUAD);
    expect(along(plantedFacings), 'every triangle of the planted .glb faces against its source polygon once z is negated, as the file\'s clockwise winding kept gives').toEqual([]);
    expect(failed.value.status, `the convert of the cube on the planted ${PLANTED} fails: ${failed.text.slice(0, 1500)}`).toBe('failed');
    expect(failed.value.check, 'the failing check is convert.glb').toBe('convert.glb');
    const reason = String(failed.value.reason ?? '');
    expect(reason, 'the failure names the layer, cube or layer 0').toMatch(/\bcube\b|\blayer\s*#?\s*0\b/i);
    expect(reason, 'the failure names a polygon by its number').toMatch(/\bpolygons?\s*#?\s*\d+/i);
    expect(failed.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
