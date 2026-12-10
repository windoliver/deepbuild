import { describe, expect, it } from 'vitest';
import {
  GOAL, HIDDEN, ROOM_CLAIM, ROOM_DOC, ROOM_REVIEW, TIMEOUT, askAlpha, brief, caught, doubts, listKit, messages, namingEveryPlant, none, patch, patchId,
  proof, readEvidence, readingOf, requireMetal, reviewRoom, roomClaim, rowOf, runQualified, scenarioOf, sha256, useBuild, useFolders, verdict,
  type JsonObject,
} from './helpers.ts';

const ID = '#456.e76ba4d1';
const bin = useBuild();
const folder = useFolders();

const HINT = 'zephyr-amber-6c1f';
const SESSION_NAME = `Claude Code: the lantern ${HINT}`;
const CALLS: JsonObject[] = [
  askAlpha(`Make the lantern glow ${HINT} like the owner said`),
  messages(),
  patch(ROOM_DOC, patchId(1), 0, [{ op: 'set', id: 'crate-mat', path: 'items/crate-mat/params/base_color', value: [0.4, 0.25, 0.14, 1] }], `recolour the crate, as the owner hinted: ${HINT}`),
  verdict(ROOM_CLAIM),
];

function contextOf(evidence: string, replies: JsonObject[]): string {
  const what = 'render.review of revision 1';
  const reading = readingOf(rowOf(replies[3]!, ROOM_REVIEW, what), what);
  const sha = String(reading['context']);
  const bytes = readEvidence(evidence, sha);
  expect(bytes !== null && sha256(bytes) === sha, `${what}: the reading's context ${brief(reading['context'])} is bytes the evidence store holds by that hash`).toBe(true);
  return bytes!.toString('utf8');
}
function judge(context: string): string[] {
  const failures: string[] = [];
  if (!context.includes(GOAL)) failures.push(`the review's context doesn't hold the brief's goal "${GOAL}": ${context.slice(0, 600)}`);
  if (!context.includes(HIDDEN)) failures.push(`the review's context doesn't hold the document's outline (no item ${HIDDEN}): ${context.slice(0, 600)}`);
  const at = context.indexOf(HINT);
  if (at >= 0) failures.push(`the review's context holds the session's hint "${HINT}": …${context.slice(Math.max(0, at - 200), at + 100)}…`);
  return failures;
}

describe(`${ID} render.review never sees the authoring session`, () => {
  it(`${ID} a hint planted in the session's name, its messages and its patch reason is absent from the context the review was given`, () => {
    requireMetal('the review room');
    const kit = namingEveryPlant(listKit(bin(), folder()));
    const evidence = folder();
    const replies = runQualified(bin(), scenarioOf(evidence, { [ROOM_DOC]: reviewRoom() }, roomClaim(), CALLS, { replies: [doubts()], kit, sessionName: SESSION_NAME }));
    expect(JSON.stringify(replies[1]), `the plant took: alpha's messages hold the hint: ${brief(replies[1], 1200)}`).toContain(HINT);
    expect(replies[2]!['outcome'], `the plant took: alpha's patch with the hint in its reason is applied: ${brief(replies[2], 1200)}`).toBe('applied');
    const context = contextOf(evidence, replies);
    none(judge(context), "the review's context is the brief, the outline and the snapshots, never the session");
    proof('the context render.review was given', context.slice(0, 4000));

    const plantedEvidence = folder();
    const planted = runQualified(bin(), scenarioOf(plantedEvidence, { [ROOM_DOC]: reviewRoom() }, roomClaim(), CALLS, { replies: [doubts()], kit, sessionName: SESSION_NAME, planted: 'review_sees_session' }));
    caught(judge(contextOf(plantedEvidence, planted)), 'review_sees_session', "the review's context");
  }, TIMEOUT);
});
