import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  App, askAt, axFlat, axTexts, blocked, cleanup, finishWorld, holdTheAnswerOnItsWay, hubsRefusal, ID, inconclusive, MINUTE, quote, realWindowAccess, reasonOf, screensDir, SECOND,
  sha256, sleep, SUITE, TWO_CHOICES, world, worldWhoseHubRefusesTheAppsAnswers, type HeldAnswer, type World,
} from './helpers.ts';

interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));
const worlds: World[] = [];
const held: HeldAnswer[] = [];
afterAll(async () => {
  for (const h of held.splice(0)) await h.close().catch(() => undefined);
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function receiptAfterAnAnswer(dir: string, files: Record<string, string>, failures: string[]): Promise<void> {
  const w = await world(TWO_CHOICES);
  worlds.push(w);
  const ask = w.asks.store!;
  const app = await App.launch(w, { theme: 'light' });
  try {
    await app.opened(ask);
    await app.armed(ask);
    await app.answer(ask, 'files');
    await sleep(1500);
    const card = await app.card();
    if ((await app.address()) !== askAt(ask) || !card?.texts.some((t) => t.includes('Plain files'))) failures.push(`no receipt of ${ask.handle} to picture: the window is on ${String(await app.address())} and the card reads ${quote(card?.texts ?? [])}`);
    else files['receipt-after-answer.png'] = await app.capture(join(dir, 'receipt-after-answer.png'));
  } finally {
    await app.stop();
  }
}

async function cardAfterARefusedSend(dir: string, files: Record<string, string>, failures: string[]): Promise<void> {
  const w = await worldWhoseHubRefusesTheAppsAnswers();
  worlds.push(w);
  const ask = w.asks.store!;
  const hold = await holdTheAnswerOnItsWay(w, 0);
  held.push(hold);
  const app = await App.launch(w, { theme: 'light' });
  try {
    await app.opened(ask);
    await app.armed(ask);
    await app.press('card-option:files');
    const why = reasonOf(await hubsRefusal(hold, ask), ask.handle);
    const shown = await app.until(async () => {
      const page = (await app.nodes()).find((n) => n.identifier === askAt(ask));
      const value = (await app.card())?.value;
      return !!page && axTexts(axFlat(page)).some((t) => t.includes(why)) && (value === 'presented' || value === 'armed');
    }, 15 * SECOND);
    if (!shown) failures.push(`no card of ${ask.handle} after the hub refused its answer ("${why}") to picture: the window is on ${String(await app.address())} and the card reads ${quote((await app.card())?.texts ?? [])}`);
    else files['card-after-refused-send.png'] = await app.capture(join(dir, 'card-after-refused-send.png'));
  } finally {
    await app.stop();
  }
}

describe(`#1844 AC3 ${ID.shown}`, () => {
  it(`${ID.shown} Shown to you: the real app's receipt after an answer and its card after a refused send, at the reference window, judged only by the recorded taste call`, async () => {
    await realWindowAccess(true);
    const dir = screensDir();
    const files: Record<string, string> = {};
    const failures: string[] = [];
    await receiptAfterAnAnswer(dir, files, failures);
    await cardAfterARefusedSend(dir, files, failures);
    expect(failures, `each state is right before its picture is taken: ${failures.join('\n')}`).toEqual([]);
    writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ issue: 1844, files: Object.keys(files).sort() }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(dir, 'run.json')));
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    if (!taste.verdict) inconclusive(`no taste call is recorded in TASTE.json for the pictures in ${dir}`);
    if (sorted(taste.files ?? {}) !== sorted(files)) inconclusive(`TASTE.json's call is on other pictures than this run's: it names ${sorted(taste.files ?? {})}, this run wrote ${sorted(files)}`);
    if (taste.verdict !== 'looks_right' && taste.verdict !== 'looks_wrong') blocked(`TASTE.json's verdict is ${JSON.stringify(taste.verdict)}, not looks_right or looks_wrong`);
    expect(taste.verdict, `the recorded taste call says they look wrong: ${taste.note ?? ''}`).toBe('looks_right');
  }, 300 * MINUTE);
});
