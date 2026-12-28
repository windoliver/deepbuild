import { describe, expect, it } from 'vitest';
import { HANDLE_MTL, HANDLE_OBJ, curveName, png, type Json } from './fixtures.ts';
import { AC3, MESH, TIMEOUT, convertIn, convertTools, fromB64, heldOrBlocked, installStandIn, openWorld, output, show, stored, type World } from './helpers.ts';
import { readingWithoutCurve } from './twins.ts';

const SIDE = ['handle.mtl', 'grip.png'];
const STUB = { tool: 'stub-reader@1.0.0', path: '/stub-reader' };

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= openWorld([
    { name: 'handle.obj', bytes: Buffer.from(HANDLE_OBJ) },
    { name: 'handle.mtl', bytes: Buffer.from(HANDLE_MTL) },
    { name: 'grip.png', bytes: png(4, 4, 'grip') },
  ]);
  return opened;
}

const segments = (row: Json): string[] => String(row.path ?? '').split(/[/#:]/);

describe(`${AC3} the receipt lists each source entry once, and a tool whose reading leaves one out fails qualification`, () => {
  it(`${AC3} an OBJ with one mesh, the two materials of its MTL, one texture and one free-form curve converts with five contents rows, the curve dropped and the other four kept`, async () => {
    const w = await world();
    heldOrBlocked(w, MESH.tool);
    const ran = await convertIn(w, MESH.tool, { from: 'obj', to: 'glb', side: SIDE }, 'handle.obj', SIDE);
    expect(ran.value.status, `the convert of handle.obj is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const receipt = stored(w, output(ran, 'receipt').sha256);
    const written = receipt ? JSON.parse(receipt.toString('utf8')) as Json : {};
    const rows = (written.contents ?? ran.value.receipt?.contents) as Json[] | undefined;
    expect(Array.isArray(rows), `the convert's receipt holds contents: ${show(written)} ${show(ran.value.receipt)}`).toBe(true);
    expect(rows!.length, `the receipt's contents have five rows: ${show(rows, 2000)}`).toBe(5);
    expect(new Set(rows!.map((r) => r.path)).size, `each source entry has exactly one row: ${show(rows, 2000)}`).toBe(5);
    const dropped = rows!.filter((r) => r.state === 'dropped');
    expect(dropped.length, `one row is dropped: ${show(rows, 2000)}`).toBe(1);
    expect(segments(dropped[0]!).includes('rail') || /curv/i.test(String(dropped[0]!.kind)), `the dropped row is the free-form curve rail: ${show(dropped)}`).toBe(true);
    expect(typeof dropped[0]!.why === 'string' && dropped[0]!.why.length > 0, `the dropped curve's row says why: ${show(dropped)}`).toBe(true);
    for (const name of ['handle', 'steel', 'rubber', 'grip.png']) {
      const kept = rows!.filter((r) => r.state === 'kept' && segments(r).includes(name));
      expect(kept.length, `${name} has one kept row: ${show(rows, 2000)}`).toBe(1);
    }
  }, TIMEOUT);

  it(`${AC3} a stub tool whose reading of the OBJ fixture leaves the curve out fails qualification on that fixture, naming the curve, and doesn't join convert`, async () => {
    const w = await world();
    heldOrBlocked(w, MESH.tool);
    const received: Json[] = [];
    const leavesCurveOut = readingWithoutCurve();
    const ran = await installStandIn(w, 'test/stub-reader', [{
      tool: STUB.tool, path: STUB.path,
      params: { type: 'object', properties: { from: { enum: ['obj'] } }, required: ['from'] },
      route: async (body, forward) => { received.push(body); return leavesCurveOut(body, (b) => forward(b, MESH.path)); },
    }]);
    const said = `${ran.stdout}\n${ran.stderr}`;
    expect(ran.code, `deep install of the stub tool is refused: exit ${ran.code}, ${said.slice(-1500)}`).not.toBe(0);
    const fixtures = received.map((b) => fromB64(b.inputs?.file).toString('utf8')).filter((text) => /^\s*curv\s/m.test(text));
    expect(fixtures.length, `qualification ran the stub on an OBJ fixture holding a free-form curve (it was sent ${received.length} files)`).toBeGreaterThan(0);
    const curve = curveName(fixtures[0]!) ?? 'curv';
    expect(said, 'the refusal is the qualification on a fixture').toMatch(/qualification[^\n]*fixture/i);
    expect(said, `the refusal names the curve ${curve} that the stub's reading left out`).toContain(curve);
    expect(await convertTools(w), `${STUB.tool} doesn't join convert`).not.toContain(STUB.tool);
  }, TIMEOUT);
});
