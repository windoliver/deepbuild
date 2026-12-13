import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { facingPerPolygon } from './convert.ts';
import { CUBE, TIMEOUT, convertIn, convertTools, installLwoTool, openWorld, sha256, show, shown, stored, storedGlbs } from './helpers.ts';

const ID = '#5130.89e0eb72';
const SOURCE = 'cube.lwo';
const HONEST = 'lwo-reversed@1.0.0';
const PLANTED = 'lwo-kept-clockwise@1.0.0';
const LAYER = /\bcube\b|\blayer\s*#?\s*[01]\b/i;
const POLYGON = /\bpolygons?\s*#?\s*\d+/i;

describe(`${ID} convert.glb holds an LWO's triangles to the facing of their source polygons once z is negated`, () => {
  it(`${ID} the LWO cube fixture converts to a .glb whose every triangle faces the way its source polygon does once z is negated; a planted convert that keeps the file's clockwise winding fails, naming the layer and a polygon`, async () => {
    const cube = readFileSync(CUBE);
    const w = await openWorld([{ name: SOURCE, bytes: cube }]);
    let armed = false;
    const honest = await installLwoTool(w, HONEST, () => 'reversed');
    expect(honest.code, `deep install of ${HONEST}, which reads from: lwo and reverses each polygon after negating z, joins convert: ${shown(honest)}`).toBe(0);
    const planted = await installLwoTool(w, PLANTED, () => (armed ? 'kept' : 'reversed'));
    expect(planted.code, `deep install of ${PLANTED}, which answers qualification as ${HONEST} does, joins convert: ${shown(planted)}`).toBe(0);
    expect(await convertTools(w), 'deep_job lists both LWO tools as tools of convert').toEqual(expect.arrayContaining([HONEST, PLANTED]));

    const done = await convertIn(w, HONEST, SOURCE);
    expect(done.value.status, `the convert of ${SOURCE} on ${HONEST} answers done: ${done.text.slice(0, 2000)}`).toBe('done');
    const sha = String(done.value.outputs?.mesh?.sha256 ?? '');
    const glb = stored(w, sha);
    expect(glb && sha256(glb), `the kept mesh ${sha} is in the evidence store`).toBe(sha);
    const reading = facingPerPolygon(cube, glb!);
    expect(reading.polygons.length, `the cube's one layer holds 6 polygons: ${show(reading.polygons)}`).toBe(6);
    expect(reading.stray, 'every triangle of the .glb lies on one source polygon of the layer cube with z negated').toEqual([]);
    for (const p of reading.polygons) {
      expect(p.triangles, `the layer ${p.layer}'s polygon ${p.polygon} is two triangles in the .glb`).toBe(2);
      expect(Math.abs(p.area - p.want), `the layer ${p.layer}'s polygon ${p.polygon}'s triangles cover its area ${p.want}: ${p.area}`).toBeLessThan(1e-6);
      expect(p.findings, `every triangle of the layer ${p.layer}'s polygon ${p.polygon} faces its way once z is negated`).toEqual([]);
    }

    armed = true;
    const qualified = w.tools[PLANTED]!.wrote.length;
    const before = storedGlbs(w);
    const ran = await convertIn(w, PLANTED, SOURCE);
    const wrote = w.tools[PLANTED]!.wrote.slice(qualified).filter((x) => x.file.equals(cube));
    expect(wrote.length, `the planted ${PLANTED} ran on ${SOURCE} and wrote one .glb: ${ran.text.slice(0, 1500)}`).toBe(1);
    const twin = facingPerPolygon(cube, wrote[0]!.mesh);
    expect(twin.stray, 'the planted .glb lies on the same polygons').toEqual([]);
    expect(twin.polygons.every((p) => p.triangles === 2 && p.findings.length === 2), `the planted .glb's every triangle faces against its source polygon once z is negated: ${show(twin.polygons)}`).toBe(true);
    expect(ran.value.status, `the convert of ${SOURCE} on the planted ${PLANTED} fails: ${ran.text.slice(0, 2000)}`).toBe('failed');
    expect(ran.value.check, 'the failing check is convert.glb').toBe('convert.glb');
    const reason = String(ran.value.reason ?? '');
    expect(reason, 'the failure names the layer, cube').toMatch(LAYER);
    expect(reason, 'the failure names a polygon by its number').toMatch(POLYGON);
    expect(ran.value.outputs, 'the failed convert keeps no output').toBeUndefined();
    expect(storedGlbs(w), 'the failed convert adds no .glb to the evidence store').toEqual(before);
  }, TIMEOUT);
});
