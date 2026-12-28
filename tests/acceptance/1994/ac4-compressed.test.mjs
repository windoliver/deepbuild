import { after, test } from 'node:test';
import { DRACO, Gltf, ITEM, TEST_MS, brief, codesOf, glbJson, holds, judgeFails, judgePasses, none, replies, reportOf, sceneCall, tidy } from './helpers.mjs';

const AC4 = 'AC4 #1994.89f040c1';

after(tidy);

function compressedGlb() {
  const file = new Gltf();
  const payload = file.view(Buffer.alloc(24, 0x5a));
  const position = file.accessor({ componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] });
  const indices = file.accessor({ componentType: 5123, count: 3, type: 'SCALAR' });
  const primitive = { attributes: { POSITION: position }, indices, extensions: { [DRACO]: { bufferView: payload, attributes: { POSITION: 0 } } } };
  return file.glb({ extensionsUsed: [DRACO], meshes: [{ primitives: [primitive] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] });
}

const namesTheExtension = (value) => /draco/i.test(JSON.stringify(value));

function compressedProblems(reply, who) {
  const problems = [];
  if (/sparse accessor/i.test(JSON.stringify(reply))) problems.push(`${who}: the words "sparse accessor" are in the reply: ${brief(reply)}`);
  const codes = codesOf(reply);
  if (codes.length) {
    if (!namesTheExtension(reply)) problems.push(`${who} is refused with the code ${codes.join(', ')}, which doesn't name the extension ${DRACO}: ${brief(reply)}`);
    return problems;
  }
  const dropped = reportOf(reply)?.dropped;
  if (!Array.isArray(dropped) || !dropped.some(namesTheExtension)) problems.push(`${who} is neither refused nor listed in dropped under a code that names the extension ${DRACO}: ${brief(reply)}`);
  return problems;
}

test(`${AC4} a .glb whose primitive carries a mesh compression extension the import can't read, with accessors that have no buffer view, is refused or listed under a code that names the extension, and the words "sparse accessor" appear nowhere in the reply`, { timeout: TEST_MS }, () => {
  const glb = compressedGlb();
  const { accessors, meshes } = glbJson(glb);
  holds(meshes[0].primitives[0].extensions?.[DRACO] !== undefined, `the file's primitive carries ${DRACO}`);
  holds(accessors.length === 2 && accessors.every((accessor) => accessor.bufferView === undefined && accessor.sparse === undefined), 'its accessors have no buffer view and no sparse block');

  const who = 'the file whose primitive is compressed';
  const listed = (dropped) => ({ frames: [{ frame: 0 }], imports: [{ item: ITEM, sha256: '', materials: [], textures: [], dropped }], receipt: { decoded_bytes: 0, maps: [] } });
  judgePasses(compressedProblems({ code: 'mesh_compressed', reason: `items/${ITEM}/params/sha256: primitive 0/0 carries ${DRACO}` }, who), 'a refusal that names the extension');
  judgePasses(compressedProblems(listed([{ primitive: '0/0', input: DRACO }]), who), 'a dropped entry that names the extension');
  judgeFails(compressedProblems({ code: 'out_of_range', reason: `items/${ITEM}/params/sha256: a sparse accessor` }, who), 'the words "sparse accessor" are in the reply', 'an import that reports the compressed primitive as a sparse accessor');
  judgeFails(compressedProblems({ code: 'out_of_range', reason: `items/${ITEM}/params/sha256: a sparse accessor` }, who), 'doesn\'t name the extension', 'an import that reports the compressed primitive as a sparse accessor');
  judgeFails(compressedProblems(listed([]), who), 'is neither refused nor listed', 'an import that admits the file and lists nothing');
  judgeFails(compressedProblems({ frames: [{ frame: 0 }] }, who), 'is neither refused nor listed', 'a reply with no dropped field');
  judgeFails(compressedProblems({ code: 'mesh_compressed', reason: `${DRACO}: read as a Sparse Accessor` }, who), 'the words "sparse accessor" are in the reply', 'a refusal that names the extension and still says sparse accessor');

  const { replies: [reply] } = replies([sceneCall(glb, 'compressed')]);
  none(compressedProblems(reply, who), who);
});
