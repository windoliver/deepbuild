import { describe, it } from 'vitest';
import {
  AC, BOARD_SIZE, VIEW, benchBoard, cameraOf, cameraText, failsNaming, liveCall, liveRows, none, num, pan, requireMetal, runGpu, sameCamera,
  useDeepGpu, useDir, writePayload, type Planted, type Xy,
} from './helpers.ts';

const ID = AC[2];
const bin = useDeepGpu();
const dir = useDir();
const FRAMES = 12;
const STEP: Xy = [3, 2];
const BOARDS = [1_000, 10_000] as const;

function panCountFailures(out: string, planted?: Planted): string[] {
  const events = Array.from({ length: FRAMES - 1 }, (_, i) => pan(i + 2, STEP));
  const calls = BOARDS.map((items) => liveCall([{ session: VIEW, doc: writePayload(out, `board-${items}.json`, benchBoard(items)), size: BOARD_SIZE }], FRAMES, events, { report: ['hashes'] }));
  const replies = runGpu(bin(), out, calls, planted);
  const failures: string[] = [];
  BOARDS.forEach((items, b) => {
    const board = `the ${items}-mark board`;
    const rows = liveRows(replies[b]!, FRAMES, board);
    const first = rows.get(1)!;
    const built = num(first['evaluated'], `${board}: frame 1: evaluated`);
    const sent = num(first['uploaded_bytes'], `${board}: frame 1: uploaded_bytes`);
    if (built < items || sent <= 0) failures.push(`BLOCKED: ${board}'s first frame counted ${built} items evaluated and ${sent} mark bytes uploaded, so its counters count nothing`);
    for (let k = 2; k <= FRAMES; k++) {
      const row = rows.get(k)!;
      const want = { pan: [STEP[0] * (k - 1), STEP[1] * (k - 1)] as Xy, zoom: 1 };
      const got = cameraOf(row, `${board}: frame ${k}`);
      if (!sameCamera(got, want)) failures.push(`${board}'s pan frame ${k} reports camera ${cameraText(got)}, not ${cameraText(want)}`);
      if (row['drawn'] !== true) failures.push(`${board}'s pan frame ${k} drew nothing`);
      else if (row['pixel_hash'] === rows.get(k - 1)!['pixel_hash']) failures.push(`${board}'s pan frame ${k} shows frame ${k - 1}'s picture: the board didn't move`);
      const evaluated = num(row['evaluated'], `${board}: frame ${k}: evaluated`);
      const uploaded = num(row['uploaded_bytes'], `${board}: frame ${k}: uploaded_bytes`);
      if (evaluated !== 0) failures.push(`${board}'s pan frame ${k} evaluated ${evaluated} items, not 0`);
      if (uploaded !== 0) failures.push(`${board}'s pan frame ${k} uploaded ${uploaded} mark bytes, not 0`);
    }
  });
  return failures;
}

describe(`${ID} a pan is a transform over kept marks`, () => {
  it(`${ID} each pan frame on the 1,000- and the 10,000-mark board evaluates 0 items and uploads 0 mark bytes`, () => {
    requireMetal();
    none(panCountFailures(dir()), 'every pan frame evaluates nothing and uploads nothing');
  });

  it(`${ID} planted rebuilds_marks_each_frame fails naming the count it evaluated or uploaded`, () => {
    requireMetal();
    failsNaming(panCountFailures(dir(), 'rebuilds_marks_each_frame'), /pan frame \d+ (evaluated [1-9]\d* items|uploaded [1-9]\d* mark bytes)/, 'planted rebuilds_marks_each_frame');
  });
});
