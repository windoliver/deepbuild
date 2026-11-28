import { afterAll, describe, expect, it } from 'vitest';
import {
  answersSent, blocked, byId, CHANGED, cleanup, FILE, ID, inconclusive, makeWorld, MIN, norm, PLANT, READ_TO_THE_END, readToTheEnd, Replica, said,
  shownLines, WIDE, windowWords, YES,
} from './helpers.ts';

afterAll(cleanup, 5 * MIN);

interface YesRun { failures: string[]; premise?: string }

async function yesRun(plant?: string): Promise<YesRun> {
  const w = await makeWorld(WIDE);
  const lines = w.proposed.changed;
  if (lines.length !== CHANGED) blocked(`the fixture's diff of ${FILE} has ${lines.length} changed lines, not ${CHANGED}`);
  const ask = w.proposed.ask;
  const card = `the card for ${ask} (the sync ${w.proposed.name})`;
  const option = `card-option:${YES}`;
  const r = await Replica.on(w, plant);
  const out: string[] = [];
  try {
    await r.open(`ask/${ask.slice('ask:'.length)}`);
    await r.wait(1500);
    let x = await r.look();
    const seen = new Set(shownLines(x.s, lines).keys());
    const never = CHANGED - seen.size;
    if (never === 0) return { failures: [], premise: `${card} shows all ${CHANGED} lines of ${FILE} at once, so no line is left unshown to hold the yes on` };
    const yes = byId(x.s, option);
    if (!yes) return { failures: [`${card} draws no yes (${option})`] };
    if (yes.value === 'armed') out.push(`${card} armed its yes with ${never} lines of ${FILE} never shown`);
    await r.press({ id: option }, `a press on ${card}'s yes`);
    await r.wait(300);
    x = await r.look();
    const early = answersSent(x.hub, ask);
    if (early.length) return { failures: [...out, `${card} took a yes with ${never} lines of ${FILE} never shown: ${said(early)}`] };
    if (!READ_TO_THE_END.test(windowWords(x.s))) out.push(`a press on ${card}'s yes with ${never} lines of ${FILE} never shown doesn't say to read to the end; the window reads ${said(windowWords(x.s).split('\n').filter(Boolean).slice(0, 20), 600)}`);
    const read = await readToTheEnd(r, lines, { open: true, area: 'question-card', seen });
    const missing = lines.filter((c) => !read.shown.has(c.index));
    if (missing.length) return { failures: [...out, `${card}, read to its end, never shows ${missing.length} lines of ${FILE}: ${missing.map((c) => `line ${c.line} "${norm(c.text).slice(0, 30)}"`).join(', ')}`] };
    await r.wait(1500);
    x = await r.look();
    if (byId(x.s, option)?.value !== 'armed') return { failures: [...out, `${card} never armed its yes once every line of ${FILE} was shown: it reads ${said(byId(x.s, option)?.value)}`] };
    await r.press({ id: option }, `a press on ${card}'s armed yes`);
    await r.wait(300);
    x = await r.look();
    const sent = answersSent(x.hub, ask);
    if (sent.length !== 1 || sent[0]!.option !== YES) out.push(`${card}, armed, must take one yes (${YES}); the app sent ${said(sent)}`);
    return { failures: out };
  } finally {
    await r.stop();
  }
}

describe(`AC3 ${ID.yes} the yes waits for every line of the diff`, () => {
  it(`AC3 ${ID.yes}: with lines of ${FILE} never shown, the yes on the sync's question card is refused, saying to read to the end; once every line was shown it arms and takes one yes`, async () => {
    const run = await yesRun();
    if (run.premise) inconclusive(run.premise);
    expect(run.failures).toEqual([]);
  }, 60 * MIN);

  it(`AC3 ${ID.yes} wrong program: a planted card that arms at once fails, naming the file`, async () => {
    const run = await yesRun(PLANT.cardArmsAtOnce);
    expect(run.failures.find((f) => f.includes(`lines of ${FILE} never shown`) && /armed its yes|took a yes/.test(f)), `the planted card (${PLANT.cardArmsAtOnce}) wasn't caught naming ${FILE}: ${run.premise ?? run.failures.join(' | ')}`).toBeDefined();
  }, 60 * MIN);
});
