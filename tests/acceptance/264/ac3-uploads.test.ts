import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, assetsOf, failsNaming, frameAt, framesOf, none, requireMetal, runGpu, show, useGpu, useTemp, view3dCall, writeJson,
  type Frame, type JsonValue, type Planted,
} from './helpers.ts';
import { FIELD_INPUT, FIELD_OP, FIELD_SIZE, fieldDoc, programAsset } from './fixtures.ts';
import { CHANGED, CHANGE_AT, FIELD, FIELD_WRITES, fieldAt, fieldProgram } from './programs.ts';

const gpu = useGpu();
const temp = useTemp();
const KEY = `${FIELD_OP}/${FIELD_INPUT}`;
const SEEK_FROM = CHANGE_AT + 10;

const rangesOf = (f: Frame): JsonValue | undefined => (f.uploads ? f.uploads[KEY] : undefined);
function uploadRun(planted?: Planted): { played: Frame[]; seeked: Frame[] } {
  requireMetal();
  const out = temp();
  const program = fieldProgram();
  const assets = assetsOf([programAsset(out, program)]);
  const doc = writeJson(out, 'field', fieldDoc(program, FIELD_WRITES));
  const what = `AC3 the field${planted ? ` (planted ${planted})` : ''}`;
  const replies = runGpu(gpu(), out, [
    view3dCall({ doc, size: FIELD_SIZE, frames: CHANGE_AT + 2, capture: [0, CHANGE_AT - 1, CHANGE_AT, CHANGE_AT + 1], counts: true, assets }),
    view3dCall({ doc, size: FIELD_SIZE, from: SEEK_FROM, frames: 2, seeks: [{ after: SEEK_FROM, to: CHANGE_AT }], capture: 'every', counts: true, assets }),
  ], what, planted);
  return { played: framesOf(replies[0]!, `${what}, played`), seeked: framesOf(replies[1]!, `${what}, seeked`) };
}
function judge(run: { played: Frame[]; seeked: Frame[] }): string[] {
  const failures: string[] = [];
  const whole = [[0, FIELD]];
  const played = frameAt(run.played, CHANGE_AT, 'played');
  const seeked = frameAt(run.seeked, CHANGE_AT, 'seeked');
  const first = frameAt(run.played, 0, 'played');
  const quiet = frameAt(run.played, CHANGE_AT + 1, 'played');
  const expected = CHANGED.map((j) => [j, j + 1]);
  if (show(rangesOf(first)) !== show(whole)) failures.push(`frame 0 uploads ${KEY} whole, ${show(whole)}: got ${show(rangesOf(first))}`);
  if (show(rangesOf(seeked)) !== show(whole)) failures.push(`frame ${CHANGE_AT} after the seek uploads ${KEY} whole, ${show(whole)}: got ${show(rangesOf(seeked))}`);
  if (show(rangesOf(played)) !== show(expected)) failures.push(`frame ${CHANGE_AT} played uploads only the words of elements ${CHANGED.join(', ')}, ${show(expected)}: got ${show(rangesOf(played))}`);
  const still = rangesOf(quiet);
  if (still !== undefined && show(still) !== '[]') failures.push(`frame ${CHANGE_AT + 1}, where no element changes, uploads nothing: got ${show(still)}`);
  if (played.hash === null || played.hash !== seeked.hash) failures.push(`frame ${CHANGE_AT} played (${played.hash}) doesn't equal frame ${CHANGE_AT} uploaded whole after a seek (${seeked.hash}) by pixel hash`);
  return failures;
}

describe(`${AC[3]} an array input uploads by the changed ranges`, () => {
  it(`${AC[3]} a step that changes 3 of 256 elements uploads only those words, and its frame equals the frame after a full upload by pixel hash`, () => {
    for (let j = 0; j < FIELD; j++) expect(fieldAt(j, CHANGE_AT) !== fieldAt(j, CHANGE_AT - 1), `the fixture: step ${CHANGE_AT} changes element ${j} ${CHANGED.includes(j) ? '' : 'not '}`).toBe(CHANGED.includes(j));
    const run = uploadRun();
    expect(frameAt(run.played, CHANGE_AT - 1, 'played').hash, `step ${CHANGE_AT} changes what's drawn`).not.toBe(frameAt(run.played, CHANGE_AT, 'played').hash);
    none(judge(run), 'the field\'s uploads');
  }, TIMEOUT);

  it(`${AC[3]} the planted array_skips_changed_ranges keeps the old values and fails, naming the frame`, () => {
    failsNaming(judge(uploadRun('array_skips_changed_ranges')), [new RegExp(`frame ${CHANGE_AT} played`)], 'array_skips_changed_ranges');
  }, TIMEOUT);
});
