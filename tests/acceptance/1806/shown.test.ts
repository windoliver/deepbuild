import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  answerFromDeep, App, askAt, awaitRecord, answersTo, axFlat, blocked, CHOICE, cleanup, finishWorld, ID, inconclusive, MINUTE, quote, realWindowAccess, screensDir, SECOND,
  sha256, sleep, SUITE, TASTE, world, type World,
} from './helpers.ts';

interface Taste { verdict?: string | null; who?: string | null; when?: string | null; files?: Record<string, string>; note?: string }
const sorted = (files: Record<string, string>): string => JSON.stringify(Object.fromEntries(Object.entries(files).sort()));
const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function pictures(theme: 'light' | 'dark', dir: string, files: Record<string, string>, failures: string[]): Promise<void> {
  const w = await world([
    { key: 'store', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 },
    { key: 'index', title: 'Search index', question: 'Which store keeps the search index?', ...CHOICE, due: 2 * 86_400_000 },
    { key: 'look', title: 'Cart header', question: 'Which header colour for the cart page?', ...TASTE, due: 30 * SECOND, defaulted: true },
  ]);
  worlds.push(w);
  const { store, index, look } = w.asks as Record<'store' | 'index' | 'look', NonNullable<World['asks'][string]>>;
  const app = await App.launch(w, { theme });
  const shot = async (state: string): Promise<void> => { files[`${state}-${theme}.png`] = await app.capture(join(dir, `${state}-${theme}.png`)); };
  try {
    let presented = false;
    for (let attempt = 0; attempt < 6 && !presented; attempt++) {
      await app.opened(index);
      await app.open(askAt(store));
      const read = (await app.card())?.value;
      const t0 = Date.now();
      if (read === 'presented') {
        await shot('presented');
        presented = Date.now() - t0 < 400;
      }
    }
    if (!presented) failures.push(`${theme}: no picture of ${store.handle}'s card while it read presented: it armed before each of six pictures could be taken`);
    await app.armed(store);
    await shot('armed');
    await app.answer(store, 'files');
    await sleep(1500);
    const receipt = await app.card();
    if ((await app.address()) !== askAt(store) || !receipt?.texts.some((t) => t.includes('Plain files'))) failures.push(`${theme}: no receipt of ${store.handle} to picture: the window is on ${String(await app.address())} and the card reads ${quote(receipt?.texts ?? [])}`);
    else await shot('answered');
    await app.opened(look);
    await sleep(1500);
    const page = (await app.nodes()).find((n) => n.identifier === askAt(look));
    const undo = page ? axFlat(page).some((n) => n.identifier === 'card-undo' || n.title === 'Undo' || n.description === 'Undo') : false;
    if (!undo) failures.push(`${theme}: no receipt with Undo of ${look.handle}, the taste call that took its default, to picture`);
    else await shot('receipt-undo');
    await app.opened(index);
    await app.armed(index);
    await answerFromDeep(w, index, 'sqlite');
    await awaitRecord(w, (all) => answersTo(all, index)[0], `deep inbox answer's answer to ${index.handle}`, MINUTE);
    await sleep(2000);
    const closed = await app.card();
    if ((await app.address()) !== askAt(index) || !closed) failures.push(`${theme}: no card of ${index.handle}, closed from deep inbox, left on its page to picture: the window is on ${String(await app.address())}`);
    else await shot('closed-elsewhere');
  } finally {
    await app.stop();
  }
}

describe(`#1806 AC12 ${ID.shown}`, () => {
  it(`${ID.shown} Shown to you: the real app's card presented, armed, answered with its receipt, a default's receipt with Undo, and closed elsewhere, in light and dark at the reference window, judged only by the recorded taste call`, async () => {
    await realWindowAccess(true);
    const dir = screensDir();
    const files: Record<string, string> = {};
    const failures: string[] = [];
    for (const theme of ['light', 'dark'] as const) await pictures(theme, dir, files, failures);
    expect(failures, `each state is right before its picture is taken: ${failures.join('\n')}`).toEqual([]);
    writeFileSync(join(dir, 'run.json'), `${JSON.stringify({ issue: 1806, files: Object.keys(files).sort() }, null, 2)}\n`);
    files['run.json'] = sha256(readFileSync(join(dir, 'run.json')));
    const taste = JSON.parse(readFileSync(join(SUITE, 'TASTE.json'), 'utf8')) as Taste;
    if (!taste.verdict) inconclusive(`no taste call is recorded in TASTE.json for the pictures in ${dir}`);
    if (sorted(taste.files ?? {}) !== sorted(files)) inconclusive(`TASTE.json's call is on other pictures than this run's: it names ${sorted(taste.files ?? {})}, this run wrote ${sorted(files)}`);
    if (taste.verdict !== 'looks_right' && taste.verdict !== 'looks_wrong') blocked(`TASTE.json's verdict is ${JSON.stringify(taste.verdict)}, not looks_right or looks_wrong`);
    expect(taste.verdict, `the recorded taste call says they look wrong: ${taste.note ?? ''}`).toBe('looks_right');
  }, 300 * MINUTE);
});
