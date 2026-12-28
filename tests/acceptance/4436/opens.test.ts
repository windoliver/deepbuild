import { afterAll, describe, expect, it } from 'vitest';
import {
  askAddress, byId, CHOICE, cleanup, drawnWords, FIXTURE_ASKS, HINT, ID, MIN, pressSend, replicaOn, said, sendsIn, SHOP, typeInBox, valueOf,
} from './helpers.ts';

afterAll(cleanup, 60_000);

const RULE = 'turn sounds off';
const REASON = 'not yet, the store is still in flux';

async function draftedOpens(plant?: string): Promise<string[]> {
  const r = await replicaOn(SHOP, plant);
  const out: string[] = [];
  try {
    await typeInBox(r, RULE);
    await pressSend(r);
    const seen = await r.see();
    const box = valueOf(seen.snapshot, 'box-draft');
    if (box !== '') out.push(`after the drafted change was sent, box-draft holds ${said(box)}, not ""`);
    const opened = seen.address;
    if (!opened?.startsWith('ask/') || FIXTURE_ASKS.map(askAddress).includes(opened)) out.push(`after the drafted change was sent, the window shows ${said(opened)}, not the newly drafted ask's page`);
    if (!byId(seen.snapshot, 'question-card')) out.push('after the drafted change was sent, no question-card is drawn');
    const { hub } = await r.close();
    const says = sendsIn(hub ?? []).filter((c) => c.method === 'box.say');
    if (says.length !== 1 || says[0]!.params.words !== RULE) out.push(`Send made ${said(says)}, not one box.say with "${RULE}"`);
    return out;
  } finally {
    await r.stop();
  }
}

async function returnOnAsk(plant?: string): Promise<string[]> {
  const r = await replicaOn(askAddress(CHOICE), plant);
  const out: string[] = [];
  try {
    await r.waitValue('question-card', 'armed');
    await typeInBox(r, REASON);
    await r.press('enter');
    await r.wait(300);
    const seen = await r.see();
    if (!drawnWords(seen.snapshot).some((w) => w.includes(HINT))) out.push(`Return on the ask's page showed no "${HINT}": the window draws ${said(drawnWords(seen.snapshot).slice(-12))}`);
    const { hub } = await r.close();
    const answers = (hub ?? []).filter((c) => c.method === 'ask.answer');
    if (answers.length) out.push(`Return on the ask's page answered: ${said(answers)}`);
    return out;
  } finally {
    await r.stop();
  }
}

describe(`criterion 4 ${ID.opens} a drafted change opens its card; Return on an ask's page is never silent`, () => {
  it(`${ID.opens}: Send on "${RULE}" clears the box and opens the newly drafted question card with no further click`, async () => {
    expect(await draftedOpens()).toEqual([]);
  }, 20 * MIN);

  it(`${ID.opens} wrong program: a planted box that waits for "Open its card" fails, naming the box and the page`, async () => {
    const out = (await draftedOpens('draft-waits-for-click')).join('\n');
    expect(out).toMatch(/box-draft holds "turn sounds off", not ""/);
    expect(out).toMatch(/the window shows "project\/shop", not the newly drafted ask's page/);
  }, 20 * MIN);

  it(`${ID.opens}: Return on an armed ask's page shows "${HINT}" and answers nothing`, async () => {
    expect(await returnOnAsk()).toEqual([]);
  }, 20 * MIN);

  it(`${ID.opens} wrong program: a planted Return that does nothing on an ask's page fails, naming the missing hint`, async () => {
    expect((await returnOnAsk('return-silent-on-ask')).join('\n')).toMatch(/Return on the ask's page showed no "Click Send/);
  }, 20 * MIN);
});
