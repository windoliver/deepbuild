import { after, test } from 'node:test';
import {
  Gltf, ITEM, TEST_MS, asImported, droppedProblems, glbJson, holds, imported, judgeFails, judgePasses, namingPrimitive, none, refusedProblems, replies,
  sceneCall, tidy, triangleCountProblems, warningProblems,
} from './helpers.mjs';

const AC2 = 'AC2 #1994.9d376ac6';

after(tidy);

const CUBE_CORNERS = Array.from({ length: 8 }, (_, at) => [(at & 1) - 0.5, ((at >> 1) & 1) - 0.5, ((at >> 2) & 1) - 0.5]);
const CUBE_TRIANGLES = [0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3];
const SEGMENT_ENDS = [[-1, -1, 0], [1, -1, 0], [1, -1, 0], [1, 1, 0], [1, 1, 0], [-1, 1, 0], [-1, 1, 0], [-1, -1, 0]];
const POINTS = Array.from({ length: 10 }, (_, at) => [at / 4 - 1.125, 2, 0]);
const LISTED = [{ primitive: '0/1', input: 'mode/lines' }, { primitive: '0/2', input: 'mode/points' }];

function trianglesLinesPointsGlb() {
  const file = new Gltf();
  const primitives = [
    { attributes: { POSITION: file.positions(CUBE_CORNERS) }, indices: file.indices(CUBE_TRIANGLES), mode: 4 },
    { attributes: { POSITION: file.positions(SEGMENT_ENDS) }, mode: 1 },
    { attributes: { POSITION: file.positions(POINTS) }, mode: 0 },
  ];
  return file.glb({ meshes: [{ primitives }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] });
}

function linesOnlyGlb() {
  const file = new Gltf();
  return file.glb({ meshes: [{ primitives: [{ attributes: { POSITION: file.positions(SEGMENT_ENDS) }, mode: 1 }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }] });
}

const answered = (dropped, warnings) => ({
  frames: [{ frame: 0 }],
  imports: [{ item: ITEM, sha256: '', materials: [], textures: [], ...(dropped ? { dropped } : {}) }],
  receipt: { decoded_bytes: 0, maps: [], ...(warnings ? { warnings } : {}) },
});

test(`${AC2} a .glb with one mesh of three primitives (12 triangles, 4 line segments, 10 points) imports the triangles and lists exactly 2 entries in dropped, mode/lines and mode/points, each naming its primitive, with a warning on the item`, { timeout: TEST_MS }, () => {
  const glb = trianglesLinesPointsGlb();
  const { meshes, accessors } = glbJson(glb);
  const [triangles, lines, points] = meshes[0].primitives;
  holds(meshes.length === 1 && meshes[0].primitives.length === 3, 'the file holds one mesh of three primitives');
  holds(triangles.mode === 4 && accessors[triangles.indices].count === 36, 'primitive 0 is 12 triangles');
  holds(lines.mode === 1 && accessors[lines.attributes.POSITION].count === 8, 'primitive 1 is 4 line segments');
  holds(points.mode === 0 && accessors[points.attributes.POSITION].count === 10, 'primitive 2 is 10 points');

  const who = 'the file of 12 triangles, 4 line segments and 10 points';
  const mesh = asImported([[{ positions: CUBE_CORNERS, indices: CUBE_TRIANGLES }]]);
  const judged = (got, reply) => [...triangleCountProblems(got, 0, 12, who), ...droppedProblems(reply, LISTED, who), ...warningProblems(reply, who)];
  judgePasses(judged(mesh, answered(LISTED, [{ item: ITEM, what: 'mode/lines' }, { item: ITEM, what: 'mode/points' }])), 'an import that keeps the triangles, lists the lines and the points and warns on the item');
  judgeFails(judged(mesh, answered([])), 'dropped lists 0 entries, not exactly 2', 'an import that skips the lines and the points without listing them');
  judgeFails(judged(mesh, answered(undefined, [{ item: ITEM, what: 'mode' }])), 'has no dropped list', 'a reply with no dropped field');
  judgeFails(judged(mesh, answered(LISTED)), 'no warning on the item', 'an import that lists them with no warning');
  judgeFails(judged(asImported([[]]), answered(LISTED, [{ item: ITEM, what: 'mode' }])), 'imports 0 triangles for node 0, not 12', 'an import that keeps no triangle');
  judgeFails(judged(mesh, answered([...LISTED, { primitive: '0/0', input: 'mode/triangles' }], [{ item: ITEM, what: 'mode' }])), 'dropped lists 3 entries, not exactly 2', 'an import that lists a third entry');

  const got = imported(glb, 'triangles-lines-points');
  const { replies: [reply] } = replies([sceneCall(glb, 'triangles-lines-points')]);
  none(judged(got, reply), who);
});

test(`${AC2} a .glb whose only primitive is lines is refused with mode_unread, naming the primitive`, { timeout: TEST_MS }, () => {
  const glb = linesOnlyGlb();
  const { meshes } = glbJson(glb);
  holds(meshes.length === 1 && meshes[0].primitives.length === 1 && meshes[0].primitives[0].mode === 1, 'the file\'s only primitive is lines');

  const who = 'the file whose only primitive is lines';
  const judged = (reply) => refusedProblems(reply, 'mode_unread', namingPrimitive(0, 0), who);
  judgePasses(judged({ code: 'mode_unread', reason: `items/${ITEM}/params/sha256: primitive 0/0 is lines` }), 'a refusal with mode_unread that names the primitive');
  judgeFails(judged(answered([])), 'is not refused', 'an import that admits the lines-only file as an empty mesh');
  judgeFails(judged({ code: 'out_of_range', reason: `items/${ITEM}/params/sha256: mode_unread, primitive 0/0` }), 'not with mode_unread', 'a refusal under another code');
  judgeFails(judged({ code: 'mode_unread', reason: `items/${ITEM}/params/sha256` }), 'without naming the primitive 0/0', 'a refusal that names no primitive');

  const { replies: [reply] } = replies([sceneCall(glb, 'lines-only')]);
  none(judged(reply), who);
});
