import { afterAll, describe, expect, it } from 'vitest';
import {
  ARM_MS, askAddress, BATCH, BATCH_ASK, BATCH_DECLINE, BODY, blocked, byId, CARD, cardValue, cleanup, COMPACT, drawnWords, flat, HEADER, ID, inside, MIN,
  openOn, optionsOf, PLANT, replicaAt, said, seeAll, waitArmed, windowBox, type SNode, type Snapshot,
} from './helpers.ts';

afterAll(() => cleanup(), MIN);

const placeOf = (nodes: SNode[]): Map<string, number> => new Map(nodes.map((n) => [`${n.role}|${typeof n.id === 'string' ? n.id : n.name ?? ''}`, n.bounds[1]!]));
const holdStill = (s: Snapshot): string | undefined => drawnWords(s).find((w) => /hold still/i.test(w));

function stayVisible(s: Snapshot, when: string): string[] {
  const out: string[] = [];
  const win = windowBox(s);
  const header = byId(s, HEADER);
  if (!header) out.push(`${when}, the card draws no ${HEADER}`);
  else if (!inside(header.bounds, win)) out.push(`${when}, the card's header ${said(header.bounds)} isn't wholly inside the ${COMPACT.join('x')} window ${said(win)}`);
  const options = optionsOf(s);
  if (options.length < 2) out.push(`${when}, the card draws ${options.length} option buttons, not the batch's approve and decline`);
  for (const o of options) if (!inside(o.bounds, win)) out.push(`${when}, the option ${String(o.id)} ${said(o.bounds)} isn't wholly inside the ${COMPACT.join('x')} window ${said(win)}`);
  return out;
}

async function compactBatch(plant?: string): Promise<string[]> {
  const r = await replicaAt(BATCH, COMPACT, plant);
  const failures: string[] = [];
  try {
    await openOn(r, askAddress(BATCH_ASK));
    const first = (await seeAll(r)).snapshot;
    if (first.window.size[0] !== COMPACT[0] || first.window.size[1] !== COMPACT[1]) blocked(`the replica's window is ${said(first.window.size)}, not ${COMPACT.join('x')}`);
    if (!byId(first, CARD)) blocked(`${askAddress(BATCH_ASK)} draws no question card`);
    await r.wait(ARM_MS + 100);
    const atArm = (await seeAll(r)).snapshot;
    if (cardValue(atArm) !== 'armed') failures.push(`${ARM_MS + 100} ms after the 4-step batch card showed on the ${COMPACT.join('x')} window it reads ${cardValue(atArm)}, not armed`);
    failures.push(...stayVisible(atArm, 'before the body scrolls'));
    const body = byId(atArm, BODY);
    if (!body) failures.push(`the card draws no ${BODY}, the evidence body that scrolls`);
    else {
      const header = byId(atArm, HEADER)?.bounds;
      const options = new Map(optionsOf(atArm).map((o) => [String(o.id), o.bounds[1]!]));
      const before = placeOf(flat(body).slice(1));
      await r.must('scrolling the card\'s evidence body down', { call: 'act', locator: { id: BODY }, act: { kind: 'scroll', dy: 300 } });
      await r.wait(200);
      const scrolled = (await seeAll(r)).snapshot;
      failures.push(...stayVisible(scrolled, 'after the body scrolled 300 pt'));
      const headerNow = byId(scrolled, HEADER)?.bounds;
      if (header && headerNow && headerNow[1] !== header[1]) failures.push(`the card's header moved from y ${header[1]} to ${headerNow[1]} when the body scrolled: it isn't sticky`);
      for (const o of optionsOf(scrolled)) if (options.has(String(o.id)) && options.get(String(o.id)) !== o.bounds[1]) failures.push(`the option ${String(o.id)} moved from y ${options.get(String(o.id))} to ${o.bounds[1]} when the body scrolled: the footer isn't sticky`);
      const after = byId(scrolled, BODY);
      const moved = after ? [...placeOf(flat(after).slice(1))].some(([k, y]) => before.has(k) && y < before.get(k)!) : false;
      if (!moved) failures.push(`a scroll of 300 pt on ${BODY} moved nothing inside it: the 4-step batch's evidence doesn't scroll`);
    }
    const rearmed = await waitArmed(r, 1000);
    if (rearmed !== 'armed') failures.push(`1 s after the scroll the card reads ${rearmed}, not armed`);
    const hubBefore = (await seeAll(r)).hub.length;
    await r.click({ id: BATCH_DECLINE }, `a click on ${BATCH_DECLINE}`);
    await r.wait(300);
    const pressed = await seeAll(r);
    const still = holdStill(pressed.snapshot);
    if (still) failures.push(`a click on ${BATCH_DECLINE} of the armed card on the ${COMPACT.join('x')} window drew "${still}"`);
    const answered = pressed.hub.slice(hubBefore).filter((c) => c.method === 'ask.answer');
    if (!answered.length) failures.push(`a click on ${BATCH_DECLINE} of the card on the ${COMPACT.join('x')} window sent the hub no ask.answer: the press was never taken`);
    for (const c of answered) if (c.error) failures.push(`the hub refused the batch's decline: ${said(c.error)}`);
  } finally {
    await r.stop();
  }
  return failures;
}

let clean: Promise<string[]> | undefined;
const cleanRun = (): Promise<string[]> => (clean ??= compactBatch());

describe(`AC2 ${ID.compact} On an 800x600 window a 4-step batch authority card scrolls its body, keeps header and options visible and arms`, () => {
  it('AC2 on an 800x600 window the 4-step batch card arms after 500 ms, its body scrolls under a sticky header and option footer, and a press is taken with no "Hold still"', async () => {
    const failures = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it(`AC2 wrong program: a card kept at a fixed 560 pt minimum height (${PLANT.fixedHeight}) never arms on the 800x600 window`, async () => {
    const before = await cleanRun();
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await compactBatch(PLANT.fixedHeight);
    expect(planted.filter((f) => /not armed/.test(f)), `the planted ${PLANT.fixedHeight} card wasn't caught failing to arm: ${planted.join('\n')}`).not.toEqual([]);
  }, 30 * MIN);
});
