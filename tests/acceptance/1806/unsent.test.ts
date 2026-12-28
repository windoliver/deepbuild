import { afterAll, describe, expect, it } from 'vitest';
import { answersTo, App, axFlat, axTexts, CHOICE, cleanup, cutOnAnswer, eventsOf, finishWorld, ID, MINUTE, PLANT, quote, SECOND, sleep, world, type Ask, type Cut, type World } from './helpers.ts';

const NOT_SENT = /\b(wasn['’]t|was not|isn['’]t|is not|hasn['’]t been|has not been|not) (been )?sent\b|\b(didn['’]t|did not|couldn['’]t|could not) (go|send|reach|get)\b/i;
const AGAIN = /\bagain\b|\bretry\b|\bresend\b/i;
const DEBUG_FORM = /\b(Io|Protocol|Refused|Older|Os|Custom|Some|None)\s*[({]|\bkind:\s*[A-Z]|\bcode:\s*-?\d|\{\s*"|\[\s*"|\\"|\b[A-Z][a-z]+[A-Z]\w*\s*\{/;

const worlds: World[] = [];
const cuts: Cut[] = [];
afterAll(async () => {
  for (const c of cuts.splice(0)) await c.close().catch(() => undefined);
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function hubStopsMidAnswer(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const w = await world([
    { key: 'store', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 },
    { key: 'other', title: 'Search index', question: 'Which store keeps the search index?', ...CHOICE, due: 2 * 86_400_000 },
  ]);
  worlds.push(w);
  const ask = w.asks.store!;
  const cut = await cutOnAnswer(w);
  cuts.push(cut);
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  const who = `${ask.handle} ("${ask.question}"), answered Plain files on its card with the hub stopped mid-answer`;
  try {
    await app.opened(ask);
    await app.armed(ask);
    const pressed = await app.press('card-option:files');
    if (!pressed.found) failures.push(`${who}: the card has no card-option:files to press`);
    const by = Date.now() + 15 * SECOND;
    while (!cut.cut && Date.now() < by) await sleep(100);
    if (!cut.cut) failures.push(`${who}: the app sent no ask.answer in 15 s, so the hub was never stopped mid-answer`);
    let texts: string[] = [];
    const judge = (): string[] => {
      const out: string[] = [];
      if (!texts.some((t) => NOT_SENT.test(t))) out.push(`${who}: the card doesn't read that the answer wasn't sent; it reads ${quote(texts)}`);
      if (!texts.some((t) => AGAIN.test(t))) out.push(`${who}: the card doesn't read that the answer can be sent again; it reads ${quote(texts)}`);
      for (const t of texts.filter((x) => DEBUG_FORM.test(x))) out.push(`${who}: the card prints the error's debug form or JSON: "${t.slice(0, 200)}"`);
      return out;
    };
    let seen: string[] = ['not read'];
    const until = Date.now() + 10 * SECOND;
    while (seen.length && Date.now() < until) {
      const page = (await app.nodes()).find((n) => n.identifier === `ask/${ask.ulid}`);
      texts = page ? axTexts(axFlat(page)) : (await app.card())?.texts ?? [];
      seen = judge();
      if (seen.length) await sleep(300);
    }
    failures.push(...seen);
    if (answersTo(await eventsOf(w), ask).length) failures.push(`${who}: the hub recorded the answer, so it wasn't stopped mid-answer`);
  } finally {
    await app.stop();
  }
  return { ask, failures };
}

let clean: Promise<{ ask: Ask; failures: string[] }> | undefined;
const cleanRun = (): Promise<{ ask: Ask; failures: string[] }> => (clean ??= hubStopsMidAnswer());

describe(`#1806 AC7 ${ID.unsent}`, () => {
  it(`${ID.unsent} with the hub stopped mid-answer, the card reads in plain words that the answer wasn't sent and can be sent again`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.unsent} a planted card that prints the error's debug form (${PLANT.debugForm}) fails, naming the string`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await hubStopsMidAnswer(PLANT.debugForm);
    const caught = planted.failures.filter((f) => f.includes('debug form') && /: ".+"$/.test(f));
    expect(caught, 'the card that prints the error\'s debug form wasn\'t caught, naming the string').not.toEqual([]);
  }, 300 * MINUTE);
});
