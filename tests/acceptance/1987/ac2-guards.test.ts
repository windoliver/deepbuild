import { describe, expect, it } from 'vitest';
import { ARM_KINEMATICS, MISSING_PART, PRESENT_PART, colladaCubeCentimetresZUp, colladaRobotArm, kinematicsNames, kmzOf, ldrawLibrary, ldrawModelWithParts, mentionsKinematics, threeMfCube, type Json } from './fixtures.ts';
import { baseColors, readGlb } from './gltf.ts';
import { AC2, TIMEOUT, convertIn, convertTools, failedNaming, fromB64, heldOrBlocked, installStandIn, openWorld, receiptOf, sha256, show, storedGlbs, storedMesh, type World } from './helpers.ts';
import { DAE, LDRAW, THREE_MF, dropsKinematics } from './twins.ts';

const LIBRARY = ldrawLibrary();
const STUB = { tool: 'stub-collada@1.0.0', path: '/stub-collada' };

let opened: Promise<World> | undefined;
function world(): Promise<World> {
  opened ??= openWorld([
    { name: 'parts.ldr', bytes: ldrawModelWithParts([PRESENT_PART, MISSING_PART]) },
    { name: 'ldraw-library.zip', bytes: LIBRARY },
    { name: 'brick-missing.kmz', bytes: kmzOf(colladaCubeCentimetresZUp('fixture', '../images/brick.png')) },
    { name: 'cube-20mm.3mf', bytes: threeMfCube() },
    { name: 'cube-20mm-planted.3mf', bytes: threeMfCube('planted'), planted: 'copies-srgb' },
    { name: 'robot-arm.dae', bytes: colladaRobotArm() },
  ]);
  return opened;
}

const near = (got: number[], want: number[]) => want.every((v, i) => Math.abs((got[i] ?? NaN) - v) <= 1e-4);

describe(`${AC2} a missing part or image fails naming it, 3MF colors are linear, and what glTF can't hold is listed`, () => {
  it(`${AC2} an LDraw model naming a part the pinned parts library lacks fails naming the part, and a KMZ whose texture is missing from its zip fails naming the image, each writing no asset`, async () => {
    const w = await world();
    heldOrBlocked(w, LDRAW);
    heldOrBlocked(w, DAE);
    let before = storedGlbs(w);
    const part = await convertIn(w, LDRAW, { from: 'ldr', to: 'glb', parts: sha256(LIBRARY) }, 'parts.ldr', { library: ['ldraw-library.zip'] });
    failedNaming(w, part, [MISSING_PART], before);
    before = storedGlbs(w);
    const image = await convertIn(w, DAE, { from: 'kmz', to: 'glb' }, 'brick-missing.kmz');
    failedNaming(w, image, ['brick.png'], before);
  }, TIMEOUT);

  it(`${AC2} a 3MF with base materials #808080 and #FF0000 converts with linear base colors 0.2159 and (1, 0, 0), and a planted convert that copies the sRGB value fails naming the material`, async () => {
    const w = await world();
    heldOrBlocked(w, THREE_MF);
    const colors = baseColors(readGlb(storedMesh(w, await convertIn(w, THREE_MF, { from: '3mf', to: 'glb' }, 'cube-20mm.3mf'))));
    expect(colors.some((c) => near(c, [0.2159, 0.2159, 0.2159])), `a material's linear base color is 0.2159 for #808080 within 1e-4: ${show(colors)}`).toBe(true);
    expect(colors.some((c) => near(c, [1, 0, 0])), `a material's linear base color is (1, 0, 0) for #FF0000 within 1e-4: ${show(colors)}`).toBe(true);
    const before = storedGlbs(w);
    failedNaming(w, await convertIn(w, THREE_MF, { from: '3mf', to: 'glb' }, 'cube-20mm-planted.3mf'), ['Grey'], before);
  }, TIMEOUT);

  it(`${AC2} a Collada robot arm converts with its kinematics, which glTF can't hold, listed in the receipt and not kept`, async () => {
    const w = await world();
    heldOrBlocked(w, DAE);
    const ran = await convertIn(w, DAE, { from: 'dae', to: 'glb' }, 'robot-arm.dae');
    storedMesh(w, ran);
    const receipt = { ...ran.value.receipt, ...receiptOf(w, ran) } as Json;
    const names = kinematicsNames(colladaRobotArm().toString('utf8'));
    const rows = [receipt.contents, receipt.dropped].flatMap((l) => (Array.isArray(l) ? l : [])).filter((e) => mentionsKinematics(e, names));
    expect(rows.length, `the receipt lists the kinematics model ${ARM_KINEMATICS.model}: ${show(receipt, 3000)}`).toBeGreaterThan(0);
    expect(rows.filter((r) => typeof r === 'object' && r?.state === 'kept'), `no kinematics row is kept, since glTF can't hold it: ${show(rows)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC2} a stub tool that drops the Collada kinematics unlisted fails the convert kind's qualification on the kinematics fixture, naming it, and doesn't join convert`, async () => {
    const w = await world();
    heldOrBlocked(w, DAE);
    expect(w.paths[DAE], `the private runner's plug-in joins ${DAE} to convert`).toBeDefined();
    const received: Json[] = [];
    const drops = dropsKinematics();
    const ran = await installStandIn(w, 'test/stub-collada', [{
      tool: STUB.tool, path: STUB.path,
      params: { type: 'object', properties: { from: { enum: ['dae'] } }, required: ['from'] },
      route: async (body, forward) => { received.push(body); return drops(body, (b) => forward(b, w.paths[DAE])); },
    }]);
    const said = `${ran.stdout}\n${ran.stderr}`;
    expect(ran.code, `deep install of the stub tool is refused: exit ${ran.code}, ${said.slice(-1500)}`).not.toBe(0);
    const fixtures = received.map((b) => fromB64(b.inputs?.file).toString('utf8')).filter((text) => text.includes('<library_kinematics_models'));
    expect(fixtures.length, `qualification ran the stub on a Collada fixture holding kinematics (it was sent ${received.length} files)`).toBeGreaterThan(0);
    expect(said, 'the refusal is the qualification at a named fixture').toMatch(/qualification[^\n]*fixture\s+\S+/i);
    expect(mentionsKinematics(said, kinematicsNames(fixtures[0]!)), `the refusal names the kinematics the stub left out: ${said.slice(-1500)}`).toBe(true);
    expect(await convertTools(w), `${STUB.tool} doesn't join convert`).not.toContain(STUB.tool);
  }, TIMEOUT);
});
