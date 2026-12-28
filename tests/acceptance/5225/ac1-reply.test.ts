import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { panelOfMany, scratch, showBinary } from '../4215/core.mjs';
import { AC, load, measuredWholeRevision, openMeasuredSide } from './reply.mjs';

const RATIO = 2;
let open: { side: { close(): Promise<void> }; space: { remove(): void } }[] = [];
afterEach(async () => { for (const o of open.splice(0)) { await o.side.close(); o.space.remove(); } });
beforeAll(() => { showBinary(); }, 900_000);

async function answerBytesWith(count: number) {
  const space = scratch();
  const side = openMeasuredSide();
  open.push({ side, space });
  await panelOfMany(side, space.evidence, count);
  await measuredWholeRevision(side, 1, 1);
  const measured = await measuredWholeRevision(side, 1, 2);
  const reading = { documents: count, answer_bytes: measured.bytes, presented_layers: measured.layers, rev: measured.answer.reply.rev, load: load() };
  console.log(`${AC[1]} reading: ${JSON.stringify(reading)}`);
  return reading;
}

describe(`${AC[1]} a whole revision's answer does not follow the documents on its panel`, () => {
  it(`${AC[1]} with 256 documents on the panel, the canvas core's answer line to a whole revision of one of them is at most ${RATIO} times its answer line with one document on the panel, in bytes`, async () => {
    const one = await answerBytesWith(1);
    const many = await answerBytesWith(256);
    expect(many.answer_bytes, `the answer line to a whole revision of document 1 with 256 documents on the panel (${many.answer_bytes} bytes, ${many.presented_layers} presented layers) against ${RATIO} times its answer line with one (${one.answer_bytes} bytes, ${one.presented_layers} presented layers)`).toBeLessThanOrEqual(RATIO * one.answer_bytes);
  }, 1_800_000);
});
