import { describe, expect, it } from 'vitest';
import { boxStl } from './fixtures.ts';
import { largestExtent, readGlb } from './gltf.ts';
import { AC2, MESH, TIMEOUT, convertIn, heldOrBlocked, openWorld, output, show, stored, storedGlbs, type World } from './helpers.ts';

const BRACKET = 'bracket-in.stl';
const INCHES = 120 / 25.4;
const EXPECT = { size: 0.12 };

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= openWorld([{ name: BRACKET, bytes: boxStl([INCHES, 1, 0.25]) }]);
  return opened;
}

describe(`${AC2} expect.size catches a file read in the wrong unit, names the fitting unit and never rescales`, () => {
  it(`${AC2} an STL of a 120 mm bracket drawn in inches, converted with its default units and expect.size 0.12 m, fails convert.units naming 0.0047 m against 0.12 m and inches, and writes no asset`, async () => {
    const w = await world();
    heldOrBlocked(w, MESH.tool);
    const before = storedGlbs(w);
    const ran = await convertIn(w, MESH.tool, { from: 'stl', to: 'glb', expect: EXPECT }, BRACKET);
    expect(ran.value.status, `the convert of ${BRACKET} with expect.size 0.12 m fails: ${ran.text.slice(0, 1500)}`).toBe('failed');
    expect(ran.value.check, `the convert is failed by convert.units: ${ran.text.slice(0, 1500)}`).toBe('convert.units');
    const reason = String(ran.value.reason ?? '');
    expect(reason, 'the failure names the measured size 0.0047 m').toMatch(/\b0\.0047\d*\s*m\b/);
    expect(reason, 'the failure names the expected size 0.12 m').toMatch(/\b0\.120*\s*m\b/);
    expect(reason, 'the failure names inches as the unit that fits').toMatch(/\binch(es)?\b|\bunits?:?\s*[`"']?in\b|[`"']in[`"']/i);
    expect(output(ran, 'mesh').sha256, `the failed convert answers no mesh: ${show(ran.value.outputs)}`).toBeUndefined();
    expect(storedGlbs(w), 'the failed convert writes no .glb into the evidence store').toEqual(before);
  }, TIMEOUT);

  it(`${AC2} the same STL with units in passes with a largest extent of 0.12 m within 1e-6 relative`, async () => {
    const w = await world();
    heldOrBlocked(w, MESH.tool);
    const ran = await convertIn(w, MESH.tool, { from: 'stl', to: 'glb', units: 'in', expect: EXPECT }, BRACKET);
    expect(ran.value.status, `the convert of ${BRACKET} with units in is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const glb = stored(w, output(ran, 'mesh').sha256);
    expect(glb, `the evidence store holds the .glb under outputs.mesh.sha256 (${show(ran.value.outputs)})`).not.toBeNull();
    const extent = largestExtent(readGlb(glb!));
    expect(Math.abs(extent - 0.12) / 0.12, `the converted bracket's largest extent ${extent} m is 0.12 m within 1e-6 relative`).toBeLessThanOrEqual(1e-6);
  }, TIMEOUT);
});
