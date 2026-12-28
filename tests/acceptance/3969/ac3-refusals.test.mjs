import test from 'node:test';
import { CAMERA_POSITION, CELLS, documentWithCells } from './fixtures.mjs';
import { CRITERION, brief, errorsOf, must, namesItem, noticesOf, putInEvidenceStore, showAnswers, withTemporaryFolder } from './helpers.mjs';

const ID = CRITERION[3];
const CAMERA_ANCHOR = 'world.cells_camera_anchor';
const HYSTERESIS = 'world.cells_hysteresis';
const whatTheCheckSaid = (reply) => `outcome ${brief(reply?.outcome)}, errors ${brief(errorsOf(reply).map(({ code, ids, what }) => ({ code, ids, what })), 500)}, notices ${brief(noticesOf(reply).map(({ code, ids, what }) => ({ code, ids, what })), 500)}`;

function mustBeRefusedWith(reply, code, otherCode, document) {
  const refusal = errorsOf(reply).find((issue) => issue.code === code && namesItem(issue, CELLS));
  must(refusal !== undefined && reply.outcome === 'refused', `${ID}: ${document} isn't refused at check with ${code} naming the item ${CELLS}: the check answered ${whatTheCheckSaid(reply)}`);
  must(!errorsOf(reply).some((issue) => issue.code === otherCode), `${ID}: ${document} is also refused with ${otherCode}, a refusal of another field: ${whatTheCheckSaid(reply)}`);
}
function mustCheckClean(reply, document) {
  must(reply.outcome === 'presented' && errorsOf(reply).length === 0 && !noticesOf(reply).some((notice) => notice.code === 'unknown_kind'), `${ID}: ${document} doesn't check clean, so a refusal of its twin shows nothing about the one field that differs: the check answered ${whatTheCheckSaid(reply)}`);
}
const CONTROL = 'the same document with anchor on the walker\'s vec3 array, load_radius 1 and unload_radius 2';

test(`${ID} a document wiring anchor to camera position is refused at check with world.cells_camera_anchor`, { timeout: 10 * 60_000 }, async () => {
  await withTemporaryFolder((evidence) => {
    const put = (bytes) => putInEvidenceStore(evidence, bytes);
    const [wired, control] = showAnswers(evidence, [documentWithCells(put, { anchor: CAMERA_POSITION }), documentWithCells(put)]);
    mustBeRefusedWith(wired, CAMERA_ANCHOR, HYSTERESIS, `a document whose world.cells@1 item has anchor "${CAMERA_POSITION}", its camera@1 item's position,`);
    mustCheckClean(control, CONTROL);
  });
});

test(`${ID} unload_radius == load_radius is refused with world.cells_hysteresis`, { timeout: 10 * 60_000 }, async () => {
  await withTemporaryFolder((evidence) => {
    const put = (bytes) => putInEvidenceStore(evidence, bytes);
    const [equal, control] = showAnswers(evidence, [documentWithCells(put, { load: 2, unload: 2 }), documentWithCells(put)]);
    mustBeRefusedWith(equal, HYSTERESIS, CAMERA_ANCHOR, 'a document whose world.cells@1 item has load_radius 2 and unload_radius 2');
    mustCheckClean(control, CONTROL);
  });
});
