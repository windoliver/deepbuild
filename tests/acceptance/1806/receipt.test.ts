import { afterAll, describe, expect, it } from 'vitest';
import {
  answerFromDeep, App, askAt, awaitRecord, answersTo, CHOICE, cleanup, finishWorld, ID, MINUTE, PLANT, quote, SECOND, sleep, world, type Ask, type World,
} from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function twoOpen(): Promise<World> {
  const w = await world([
    { key: 'first', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 },
    { key: 'second', title: 'Search index', question: 'Which store keeps the search index?', ...CHOICE, due: 2 * 86_400_000 },
  ]);
  worlds.push(w);
  return w;
}

async function receiptAfter5s(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const w = await twoOpen();
  const ask = w.asks.first!;
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  try {
    await app.opened(ask);
    await app.armed(ask);
    const answered = await app.answer(ask, 'files');
    const at = Date.now();
    await sleep(Math.max(0, at + 5 * SECOND - Date.now()));
    const address = await app.address();
    const card = await app.card();
    const who = `the receipt of ${ask.handle} ("${ask.question}", answered Plain files on its card at log_pos ${answered.log_pos})`;
    if (address !== askAt(ask)) failures.push(`${who} isn't in the tree 5 s after the answer with no input: the window moved to ${String(address)}`);
    else if (!card) failures.push(`${who} isn't in the tree 5 s after the answer with no input: its page draws no question-card`);
    else if (!card.texts.some((t) => t.includes('Plain files'))) failures.push(`${who} isn't in the tree 5 s after the answer with no input: the card reads ${quote(card.texts)}`);
  } finally {
    await app.stop();
  }
  return { ask, failures };
}

const TIME = (ts: number): RegExp => {
  const d = new Date(ts);
  const h = d.getUTCHours();
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return new RegExp(`\\b0?${h}:${m}\\b`);
};
async function answeredFromDeep(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const w = await twoOpen();
  const ask = w.asks.first!;
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  try {
    await app.opened(ask);
    await app.armed(ask);
    await answerFromDeep(w, ask, 'files');
    const answered = await awaitRecord(w, (all) => answersTo(all, ask)[0], `deep inbox answer's answer to ${ask.handle}`, MINUTE);
    const at = Date.now();
    const when = TIME(answered.ts);
    const reads = async (): Promise<string[]> => {
      const card = await app.card();
      const address = await app.address();
      const who = `${ask.handle} ("${ask.question}"), answered Plain files from deep inbox at ${new Date(answered.ts).toISOString().slice(11, 16)} UTC`;
      if (address !== askAt(ask)) return [`${who}: its card left your page; the window moved to ${String(address)}`];
      if (!card) return [`${who}: its page draws no question-card`];
      const out: string[] = [];
      if (!card.texts.some((t) => t.includes('Plain files'))) out.push(`${who}: the card doesn't say what it was answered with (Plain files); it reads ${quote(card.texts)}`);
      if (!card.texts.some((t) => when.test(t))) out.push(`${who}: the card doesn't say when it was answered (${when.source}); it reads ${quote(card.texts)}`);
      if (!card.texts.some((t) => /\bdeep\b|\bCLI\b|\bterminal\b|\binbox\b/.test(t))) out.push(`${who}: the card doesn't say who answered it (from deep inbox); it reads ${quote(card.texts)}`);
      return out;
    };
    let seen = await reads();
    while (seen.length && Date.now() < at + 3 * SECOND) { await sleep(250); seen = await reads(); }
    failures.push(...seen);
    if (!seen.length) {
      await sleep(Math.max(0, at + 5 * SECOND - Date.now()));
      failures.push(...(await reads()).map((f) => `5 s after the answer, with no input: ${f}`));
    }
  } finally {
    await app.stop();
  }
  return { ask, failures };
}

let cleanReceipt: Promise<{ ask: Ask; failures: string[] }> | undefined;
let cleanElsewhere: Promise<{ ask: Ask; failures: string[] }> | undefined;

describe(`#1806 AC2 ${ID.receipt}`, () => {
  it(`${ID.receipt} after an answer on the card, its receipt is still in the tree 5 s later with no input, though another ask is open`, async () => {
    const { failures } = await (cleanReceipt ??= receiptAfter5s());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.receipt} a planted shell that removes the card when its ask closes (${PLANT.dropsClosedCard}) fails, naming the receipt`, async () => {
    const before = (await (cleanReceipt ??= receiptAfter5s())).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await receiptAfter5s(PLANT.dropsClosedCard);
    const caught = planted.failures.filter((f) => f.includes(`the receipt of ${planted.ask.handle}`));
    expect(caught, `the shell that removes the closed card wasn't caught, naming the receipt of ${planted.ask.handle}`).not.toEqual([]);
  }, 300 * MINUTE);
});

describe(`#1806 AC11 ${ID.elsewhere}`, () => {
  it(`${ID.elsewhere} a card on your page whose ask is answered from deep shows who answered, when and with what, and stays until you move`, async () => {
    const { failures } = await (cleanElsewhere ??= answeredFromDeep());
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.elsewhere} a planted card that reads only closed (${PLANT.readsOnlyClosed}) fails`, async () => {
    const before = (await (cleanElsewhere ??= answeredFromDeep())).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await answeredFromDeep(PLANT.readsOnlyClosed);
    const caught = planted.failures.filter((f) => f.includes(planted.ask.handle) && /who answered|when it was answered|what it was answered with/.test(f));
    expect(caught, `the card that reads only closed wasn't caught on ${planted.ask.handle}`).not.toEqual([]);
  }, 300 * MINUTE);
});
