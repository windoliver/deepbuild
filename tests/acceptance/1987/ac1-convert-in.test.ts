import { describe, expect, it } from 'vitest';
import { colladaCubeCentimetresZUp, kmzOf, ldrawBox, ldrawLibrary, threeMfCube, type Box } from './fixtures.ts';
import { bounds, boundsOff, readGlb, validate, worldPoints } from './gltf.ts';
import { AC1, TIMEOUT, convertIn, failedNaming, heldOrBlocked, openWorld, sha256, show, storedGlbs, storedMesh, type Outcome, type World } from './helpers.ts';
import { DAE, LDRAW, THREE_MF } from './twins.ts';

const LIBRARY = ldrawLibrary();
const LDRAW_PARAMS = { from: 'ldr', to: 'glb', parts: sha256(LIBRARY) };

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= openWorld([
    { name: 'cube-cm-zup.dae', bytes: colladaCubeCentimetresZUp() },
    { name: 'cube-cm-zup.kmz', bytes: kmzOf(colladaCubeCentimetresZUp()) },
    { name: 'cube-cm-zup-planted.dae', bytes: colladaCubeCentimetresZUp('planted'), planted: 'ignores-unit' },
    { name: 'cube-20mm.3mf', bytes: threeMfCube() },
    { name: 'box.ldr', bytes: ldrawBox() },
    { name: 'box-planted.ldr', bytes: ldrawBox('planted'), planted: 'keeps-minus-y' },
    { name: 'ldraw-library.zip', bytes: LIBRARY },
  ]);
  return opened;
}

async function convertsWithBounds(o: Outcome, w: World, file: string, want: Box): Promise<void> {
  const glb = storedMesh(w, o);
  const report = await validate(glb);
  expect(report.errors, `the Khronos validator finds no error in the .glb converted from ${file}: ${show(report.messages, 1500)}`).toBe(0);
  const got = bounds(worldPoints(readGlb(glb)));
  expect(boundsOff(got, want), `the .glb from ${file} has +Y up and the bounds ${show(want)} within 1e-6 relative (it has ${show(got)})`).toEqual([]);
}

describe(`${AC1} Collada, KMZ, 3MF and LDraw convert to a .glb in metres with +Y up from their own units and up axis`, () => {
  it(`${AC1} a Collada cube of 100 units with unit meter 0.01 and Z_UP, and the same file zipped as a KMZ, each convert to a valid .glb 1 m on a side with +Y up, and a planted convert that ignores the unit makes a 100 m cube and fails naming the file`, async () => {
    const w = await world();
    heldOrBlocked(w, DAE);
    const cube: Box = { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
    await convertsWithBounds(await convertIn(w, DAE, { from: 'dae', to: 'glb' }, 'cube-cm-zup.dae'), w, 'cube-cm-zup.dae', cube);
    await convertsWithBounds(await convertIn(w, DAE, { from: 'kmz', to: 'glb' }, 'cube-cm-zup.kmz'), w, 'cube-cm-zup.kmz', cube);
    const before = storedGlbs(w);
    const planted = await convertIn(w, DAE, { from: 'dae', to: 'glb' }, 'cube-cm-zup-planted.dae');
    failedNaming(w, planted, ['cube-cm-zup-planted.dae', w.sources['cube-cm-zup-planted.dae']!], before);
  }, TIMEOUT);

  it(`${AC1} a 3MF cube of 20 mm converts to a valid .glb 0.02 m on a side with +Y up`, async () => {
    const w = await world();
    heldOrBlocked(w, THREE_MF);
    await convertsWithBounds(await convertIn(w, THREE_MF, { from: '3mf', to: 'glb' }, 'cube-20mm.3mf'), w, 'cube-20mm.3mf', { min: [0, 0, -0.02], max: [0.02, 0.02, 0] });
  }, TIMEOUT);

  it(`${AC1} an LDraw box spanning x 0 to 50, y -20 to 0 and z -10 to 10 units converts at 0.4 mm a unit with -Y up turned to +Y, and a planted convert that keeps -Y as up puts the box below y = 0 and fails naming the file`, async () => {
    const w = await world();
    heldOrBlocked(w, LDRAW);
    const ran = await convertIn(w, LDRAW, LDRAW_PARAMS, 'box.ldr', { library: ['ldraw-library.zip'] });
    await convertsWithBounds(ran, w, 'box.ldr', { min: [0, 0, -0.004], max: [0.02, 0.008, 0.004] });
    const before = storedGlbs(w);
    const planted = await convertIn(w, LDRAW, LDRAW_PARAMS, 'box-planted.ldr', { library: ['ldraw-library.zip'] });
    failedNaming(w, planted, ['box-planted.ldr', w.sources['box-planted.ldr']!], before);
  }, TIMEOUT);
});
