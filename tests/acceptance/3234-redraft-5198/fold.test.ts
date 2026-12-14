import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ACCEPT, ARM_AFTER_MS, armedEarly, askOf, cleanup, frameOf, ID, isArmed, leftOf, makeWorld, MIN, named, openAsk, optionOf, pictureNodes,
  pixelJudge, PLANT, press, REFERENCE, replicaAt, said, scrollPictures, sent, Trace, waitFor, wordsOf, type Frame, type World,
} from './helpers.ts';

afterAll(cleanup, 60_000);
let world: World;
beforeAll(async () => {
  world = await makeWorld([
    { key: 'header', title: 'Header layout', asks: [{ key: 'four', question: 'Does the new header look right on all four pages?', pictures: [[800, 700], [800, 700], [800, 700], [800, 700]] }] },
  ]);
}, 30 * MIN);

interface FoldRun { failures: string[]; below: string[] }
async function foldRun(plant?: string): Promise<FoldRun> {
  const ask = askOf(world, 'four');
  const card = `the card for ${ask.handle} ("${ask.question}")`;
  const trace = new Trace(ask.pictures, pixelJudge(world, ask.pictures));
  const out: string[] = [];
  let below: string[] = [];
  let armedAt: number | undefined;
  const add = (f: Frame): void => {
    trace.add(f);
    if (armedAt !== undefined || !isArmed(optionOf(f.s, ACCEPT))) return;
    armedAt = trace.samples.length - 1;
    out.push(...armedEarly(trace, armedAt, card));
  };
  const r = await replicaAt(world, REFERENCE, plant);
  try {
    add(await openAsk(r, ask.handle, REFERENCE));
    await r.wait(ARM_AFTER_MS + 200);
    let f = await frameOf(r);
    add(f);
    if (!pictureNodes(f.s, ask.pictures).length) return { failures: [`${card} draws none of its four pictures (no node picture:<sha256> for ${named(ask.pictures.map((p) => p.sha))})`], below };
    below = ask.pictures.filter((p) => trace.never(p.sha)).map((p) => p.sha);
    const shown = ask.pictures.filter((p) => trace.shown(p.sha));
    if (shown.length !== 2 || below.length !== 2) out.push(`the fixture's premise doesn't hold: ${card} must draw two of its four pictures whole in the drive's frame and two below the fold; it shows ${named(shown.map((p) => p.sha)) || 'none'} and draws ${below.length} never whole`);
    const option = optionOf(f.s, ACCEPT);
    if (!option) return { failures: [...out, `${card} draws no accepting option (card-option:${ACCEPT})`], below };
    const left = leftOf(f.s, option);
    if (left?.[0] !== 2 || left[1] !== 4) out.push(`${card}'s accepting option must read that 2 of 4 are not shown yet; it reads ${JSON.stringify(wordsOf(f.s, option))}`);
    const before = sent(f.hub, ask.handle).length;
    await press(r, { id: `card-option:${ACCEPT}` }, `a press on ${card}'s accepting option before its pictures were shown`);
    await r.wait(300);
    f = await frameOf(r);
    add(f);
    if (sent(f.hub, ask.handle).length !== before) out.push(`a press on ${card}'s accepting option with 2 of 4 pictures not shown wrote an answer: ${said(sent(f.hub, ask.handle))}`);
    await scrollPictures(r, trace, add, () => ask.pictures.every((p) => trace.shown(p.sha)));
    const missing = ask.pictures.filter((p) => !trace.shown(p.sha));
    if (missing.length) return { failures: [...out, `the wheel over ${card}'s pictures never drew ${missing.map((p) => `${p.sha} (${trace.last(p.sha)?.shows ?? 'no node'})`).join(', ')} whole in the drive's frame at half its size or more for the arming interval`], below };
    const x = await waitFor(r, (s) => isArmed(optionOf(s, ACCEPT)));
    if (!isArmed(optionOf(x.s, ACCEPT))) return { failures: [...out, `${card}'s accepting option never armed after all four pictures were shown: it reads ${said(optionOf(x.s, ACCEPT)?.value)} "${wordsOf(x.s, optionOf(x.s, ACCEPT))}"`], below };
    await press(r, { id: `card-option:${ACCEPT}` }, `a press on ${card}'s accepting option, armed`);
    await r.wait(300);
    const answers = sent((await frameOf(r)).hub, ask.handle);
    if (answers.length !== 1 || answers[0]!.option !== ACCEPT) out.push(`${card}, armed, must take one answer with ${ACCEPT}; the app sent ${said(answers)}`);
  } finally {
    await r.stop();
  }
  return { failures: out, below };
}

describe(`AC1 ${ID.fold} the accepting option waits for the pictures below the fold, judged by the drive's frame`, () => {
  it(`AC1 ${ID.fold} and AC3 ${ID.suites}: in a replica, a taste ask with four pictures, two below the fold, presents its accepting option not armed reading that 2 of 4 are not shown yet; a press on it writes nothing; once both are scrolled into view for the arming interval it arms and the answer is taken`, async () => {
    expect((await foldRun()).failures).toEqual([]);
  }, 30 * MIN);

  it(`AC1 ${ID.fold} and AC3 ${ID.suites} wrong program: a planted card that arms at presentation fails, naming the two hashes`, async () => {
    const run = await foldRun(PLANT.armsAtPresentation);
    const caught = run.failures.find((f) => f.includes('armed with pictures not shown: '));
    expect(caught, `the planted card (README, Plants: ${PLANT.armsAtPresentation}) wasn't caught: ${run.failures.join(' | ')}`).toBeDefined();
    expect(run.below.length, 'two pictures sat below the fold').toBe(2);
    expect(caught!.split('armed with pictures not shown: ')[1]!.split(', ').sort(), 'the failure names the two hashes below the fold').toEqual([...run.below].sort());
  }, 30 * MIN);
});
