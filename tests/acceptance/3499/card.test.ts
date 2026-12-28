import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { AC1, AC5, LANE_WAIT_MS, MERGE_BASE_WORDS, PLANT, SUITE, held, list, naming, on, run, sha256, show, shownDir, tail, tasteReading, type LaneRun, type Taste } from './helpers.ts';

let before: LaneRun;
let after: LaneRun;
const beforeLines = (): string[] => on(before.dump, 'card').filter((text) => text.includes(MERGE_BASE_WORDS));
const afterLines = (): string[] => {
  const was = on(before.dump, 'card');
  return on(after.dump, 'card').filter((text) => !was.includes(text));
};

beforeAll(async () => {
  before = await run(PLANT.mergeBaseCard);
  show(PLANT.mergeBaseCard, before, [`DEEP_HUB_PLANT=${PLANT.mergeBaseCard}: the batched taste card says the merge base's "${MERGE_BASE_WORDS}" for a change that hasn't landed`]);
  after = await run();
  show('change', after, ['the lane run with no plant: the batched taste card as this change draws it']);
}, LANE_WAIT_MS); // deadline: two lane runs build the replica and draw their runs, and a hang fails here

describe('the batched taste card says the task starts again, never another attempt', () => {
  it(`${AC1}: with attempt on the list, the merge base's "starts another attempt" fails the lane, naming the string and what to say instead, and the change's card passes`, () => {
    const read = list();
    const instead = read.detail_only.attempt!;
    const lines = beforeLines();
    expect(lines, `no card string holds "${MERGE_BASE_WORDS}": the run draws no batched taste card, or the plant was never drawn\n${tail(before.output)}`).not.toEqual([]);
    expect(before.status, `the lane passed the batched taste card saying "${MERGE_BASE_WORDS}"\n${tail(before.output)}`).not.toBe(0);
    for (const line of lines) {
      expect(naming(before.output, line, instead), `no output line names "${line}" with "${instead}", what a plain surface says for "attempt"\n${tail(before.output)}`).not.toEqual([]);
    }
    expect(on(after.dump, 'card').filter((text) => text.includes(MERGE_BASE_WORDS)), `the change's card still says "${MERGE_BASE_WORDS}"`).toEqual([]);
    const changed = afterLines();
    expect(changed, "the change's card draws no line in place of the merge base's").not.toEqual([]);
    const words = { ...read.words, ...read.detail_only };
    expect(changed.flatMap((line) => held(line, words).map((word) => `"${line}" holds "${word}"`)), "the change's card line holds a word of the list").toEqual([]);
    expect(after.status, `the lane failed the run with no plant\n${tail(after.output)}`).toBe(0);
  });

  it(`${AC5}: the card's line before and after is shown, and reads INCONCLUSIVE unless a recorded taste call on exactly these two files says it reads right`, () => {
    const was = beforeLines();
    const now = afterLines();
    expect(was, `no card string holds "${MERGE_BASE_WORDS}", so there is no before to show`).not.toEqual([]);
    expect(now, 'the card draws no new line, so there is no after to show').not.toEqual([]);
    const files = { 'before.txt': `${was.join('\n')}\n`, 'after.txt': `${now.join('\n')}\n` };
    const dir = shownDir();
    const got: Record<string, string> = {};
    for (const [name, text] of Object.entries(files)) {
      writeFileSync(join(dir, name), text);
      got[name] = sha256(text);
    }
    console.log(['AC5: the batched taste card\'s line, before and after, in', dir, 'before.txt:', files['before.txt'], 'after.txt:', files['after.txt'], ...Object.entries(got).map(([name, hash]) => `  ${name}  ${hash}`)].join('\n'));
    const file = join(SUITE, 'TASTE.json');
    if (!existsSync(file)) expect.fail('INCONCLUSIVE: tests/acceptance/3499/TASTE.json is not there, so no taste call is recorded; this is not a pass');
    const reading = tasteReading(JSON.parse(readFileSync(file, 'utf8')) as Taste, got);
    if (reading.inconclusive) expect.fail(`INCONCLUSIVE: ${reading.inconclusive}; this is not a pass`);
    expect(reading.fails, reading.fails).toBeUndefined();
  });
});
