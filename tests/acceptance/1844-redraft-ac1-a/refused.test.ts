import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO, run } from '../16/helpers.ts';
import {
  answersTo, App, askAt, blocked, cleanup, eventsOf, finishWorld, holdTheAnswerOnItsWay, inconclusive, MINUTE, quote, reasonOf, SECOND, sleep,
  worldWhoseHubRefusesTheAppsAnswers, type Ask, type HeldAnswer, type World,
} from '../1844/helpers.ts';

const ID = '#1844.9469992e';
const PLANT = 'refused-keeps-answered';
const HOLD_MS = 4 * SECOND;
const WATCH_MS = HOLD_MS + 16 * SECOND;
const KEPT_AFTER_MS = 2 * SECOND;
const LONGEST_GAP_MS = 450;
const ANSWERED = /\bAnswered\b/;
const HERE = new URL('.', import.meta.url).pathname;
const BIN = join(tmpdir(), `da1844r1a-bin-${userInfo().uid}-${createHash('sha256').update(REPO).digest('hex').slice(0, 8)}`);

interface Read { at: number; end: number; prevAt: number; card: string | null; texts: string[] }
interface Reading { ask: Ask; failures: string[]; unsure: string[] }

let compiled: Promise<string> | undefined;
function cardWatcher(): Promise<string> {
  compiled ??= (async () => {
    if (process.platform !== 'darwin') blocked(`the app draws on macOS only; this is ${process.platform}`);
    mkdirSync(BIN, { recursive: true });
    const source = join(HERE, 'watch.swift');
    const out = join(BIN, `watch-${createHash('sha256').update(readFileSync(source)).digest('hex').slice(0, 12)}`);
    if (!existsSync(out)) {
      const r = await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out], { timeoutMs: 10 * MINUTE });
      if (r.code !== 0) blocked(`watch.swift didn't compile: ${r.stderr.slice(-400)}`);
    }
    return out;
  })();
  return compiled;
}

async function watchTheCard(pid: number, page: string, ms: number): Promise<Read[]> {
  const r = await run(await cardWatcher(), [String(pid), page, String(ms)], { timeoutMs: ms + MINUTE });
  if (r.code !== 0) blocked(`the watch of ${page}'s card failed: ${r.stderr.slice(-300)}`);
  return JSON.parse(r.stdout) as Read[];
}

async function refusalWords(held: HeldAnswer, ask: Ask): Promise<string> {
  const by = Date.now() + MINUTE;
  while (held.replied === null && Date.now() < by) await sleep(100);
  if (held.asked === null) blocked(`the app sent no ask.answer for ${ask.handle} in 60 s after the press`);
  if (held.replied === null) blocked(`the hub gave no reply to ${ask.handle}'s ask.answer in 60 s`);
  const error = held.reply?.error as { remediation?: unknown } | undefined;
  if (!error) blocked(`the hub took ${ask.handle}'s answer (${JSON.stringify(held.reply?.result ?? null).slice(0, 200)}), so nothing here refused it`);
  const words = typeof error!.remediation === 'string' ? error!.remediation.trim() : '';
  if (!words) blocked(`the hub's refusal of ${ask.handle}'s answer has no remediation, so it gives no words to look for: ${JSON.stringify(error).slice(0, 300)}`);
  return words;
}

const flat = (texts: string[]): string => texts.join(' ').replace(/\s+/g, ' ').trim().toLowerCase();
const readsAnswered = (r: Read): boolean => r.texts.some((t) => ANSWERED.test(t));
const answeredTexts = (r: Read): string => quote(r.texts.filter((t) => ANSWERED.test(t)));
const inForceFrom = (reads: Read[], t: number): Read[] => reads.slice(Math.max(0, reads.findLastIndex((r) => r.at <= t)));

const worlds: World[] = [];
const holds: HeldAnswer[] = [];
afterAll(async () => {
  for (const h of holds.splice(0)) await h.close().catch(() => undefined);
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function answerTheHubRefuses(plant?: string): Promise<Reading> {
  const w = await worldWhoseHubRefusesTheAppsAnswers();
  worlds.push(w);
  const ask = w.asks.store!;
  const hold = await holdTheAnswerOnItsWay(w, HOLD_MS);
  holds.push(hold);
  await cardWatcher();
  const app = await App.launch(w, plant ? { plant } : {});
  const who = `${ask.handle} ("${ask.question}"), answered Plain files on its card and refused by the hub`;
  const failures: string[] = [];
  const unsure: string[] = [];
  try {
    await app.opened(ask);
    await app.armed(ask);
    const watchedUntil = Date.now() + WATCH_MS;
    const watching = watchTheCard(app.pid, askAt(ask), WATCH_MS);
    await sleep(500);
    const pressedAt = Date.now();
    if (!(await app.press('card-option:files')).found) blocked(`${ask.handle}'s card has no card-option:files to press`);
    const why = reasonOf(await refusalWords(hold, ask), ask.handle);
    const refusedAt = hold.replied!;
    if (refusedAt + 2 * KEPT_AFTER_MS > watchedUntil) blocked(`the hub refused ${ask.handle}'s answer ${Math.round((refusedAt - pressedAt) / SECOND)} s after the press, too late for the ${WATCH_MS / SECOND} s watch to read the card after it`);
    const reads = await watching;
    const first = reads.find(readsAnswered);
    if (first) {
      const when = first.at < refusedAt ? `${Math.round(first.at - pressedAt)} ms after the press, before the hub replied` : `${Math.round(first.at - refusedAt)} ms after the hub refused it`;
      failures.push(`${who}: the card read "Answered" ${when}: ${answeredTexts(first)}`);
    }
    const kept = inForceFrom(reads, refusedAt + KEPT_AFTER_MS).find(readsAnswered);
    if (kept) failures.push(`${who}: the card still read "Answered" ${KEPT_AFTER_MS / SECOND} s after the hub refused it ("${why}"): ${answeredTexts(kept)}`);
    const told = reads.find((r) => flat(r.texts).includes(flat([why])));
    if (!told) failures.push(`${who}: the card never says why in the hub's words ("${why}"); after the refusal it reads ${quote(reads.at(-1)?.texts ?? [])}`);
    else if (told.card !== 'presented') {
      const reading = `${who}: when the card says why ("${why}"), it reads ${JSON.stringify(told.card)}, not presented again unarmed`;
      if (told.card === 'armed' && told.end - told.prevAt > LONGEST_GAP_MS) unsure.push(`${reading}; that read ended ${Math.round(told.end - told.prevAt)} ms after the read before it began, time enough to arm anew`);
      else failures.push(reading);
    }
    if (answersTo(await eventsOf(w), ask).length) failures.push(`${who}: the hub's record holds an answer to it, though the hub refused the answer`);
  } finally {
    await app.stop();
  }
  return { ask, failures, unsure };
}

let clean: Promise<Reading> | undefined;
const cleanRun = (): Promise<Reading> => (clean ??= answerTheHubRefuses());

describe(`#1844 AC1 ${ID}`, () => {
  it(`${ID} with the hub refusing the answer, the card never reads "Answered", says why in the hub's words and is presented again unarmed when it does`, async () => {
    const { failures, unsure } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
    if (unsure.length) inconclusive(unsure.join('\n'));
  }, 300 * MINUTE);

  it(`${ID} a planted card that keeps "Answered" after the hub refused (${PLANT}) fails, naming the ask`, async () => {
    const before = await cleanRun();
    expect(before.failures, `the clean run already fails, so the plant can't be told from it: ${before.failures.join('\n')}`).toEqual([]);
    const planted = await answerTheHubRefuses(PLANT);
    const caught = planted.failures.filter((f) => f.startsWith(planted.ask.handle) && f.includes('still read "Answered"'));
    expect(caught, `the card that keeps "Answered" wasn't caught, naming ${planted.ask.handle}: ${planted.failures.join('\n')}`).not.toEqual([]);
  }, 300 * MINUTE);
});
