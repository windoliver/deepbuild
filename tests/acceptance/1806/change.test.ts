import { createHash } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  answersTo, App, awaitRecord, CHOICE, cleanup, eventsOf, finishWorld, hubCall, ID, MINUTE, PLANT, quote, SECOND, sleep, TASTE, world, type Ask, type World,
} from './helpers.ts';
import { ulid } from '../16/helpers.ts';

const CHECK = 'unit';
const RUN_S = 25;
const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function checkFinishesUnderCard(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const commit = createHash('sha1').update(`1806-${Date.now()}-${Math.random()}`).digest('hex');
  const w = await world([
    { key: 'other', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 },
    { key: 'look', title: 'Cart header', question: 'Does the cart header look right?', ...TASTE, due: 2 * 86_400_000, pinned: { kind: 'commit', ref: commit } },
  ]);
  worlds.push(w);
  const ask = w.asks.look!;
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  const who = `${ask.handle} ("${ask.question}", pinned to ${commit.slice(0, 12)})`;
  try {
    const started = await hubCall(w, 'run.start', { check: CHECK, claim: `claim:${ulid()}`, commit, argv: ['/bin/sh', '-c', `sleep ${RUN_S}`], cwd: w.repo });
    const run = String(started.run);
    await awaitRecord(w, (all) => all.find((e) => e.kind === 'run.started' && e.data.run === run), `the check ${CHECK}'s run ${run} started`, MINUTE);
    await app.opened(w.asks.other!);
    await app.opened(ask);
    await app.armed(ask);
    const before = (await app.card())!;
    const stale = before.texts.filter((t) => t.includes(CHECK));
    if (!stale.length) failures.push(`${who}: its card shows no row for the check ${CHECK} while it runs, so its finish has nothing to change; it reads ${quote(before.texts)}`);
    const finished = await awaitRecord(w, (all) => all.find((e) => e.kind === 'run.finished' && e.data.run === run), `the check ${CHECK}'s run ${run} finished`, (RUN_S + 90) * SECOND);
    const at = Date.now();
    let presented = false;
    let pressedWhilePresented = false;
    let after = before;
    while (Date.now() < at + 5 * SECOND && !presented) {
      after = (await app.card()) ?? after;
      if (after.value === 'presented') {
        presented = true;
        const pressed = await app.pressWhen('card-option:green', 'presented');
        pressedWhilePresented = pressed.pressed === true;
      } else await sleep(100);
    }
    const reread = (await app.card()) ?? after;
    if (!presented) failures.push(`${who}: the check ${CHECK} finished (log_pos ${finished.log_pos}) while its card showed, and the card was never presented again unarmed: it still reads ${String(reread.value)}, with the stale row ${quote(stale)}`);
    const kept = stale.filter((t) => reread.texts.includes(t));
    if (stale.length && kept.length) failures.push(`${who}: 5 s after the check ${CHECK} finished its card still shows the stale row ${quote(kept)}; it reads ${quote(reread.texts)}`);
    else if (stale.length && !reread.texts.some((t) => t.includes(CHECK))) failures.push(`${who}: after the check ${CHECK} finished its card shows no result for it; it reads ${quote(reread.texts)}`);
    if (presented) {
      if (pressedWhilePresented) {
        await sleep(3 * SECOND);
        const answered = answersTo(await eventsOf(w), ask);
        if (answered.length) failures.push(`${who}: a press on the card presented again after the check finished answered it (${JSON.stringify(answered[0]!.data.answer)}) before it armed anew`);
      }
      const armed = await app.until(async () => (await app.card())?.value === 'armed', 10_000);
      if (!armed) failures.push(`${who}: the card presented again after the check finished never armed anew in 10 s: it reads ${String((await app.card())?.value)}`);
      else {
        await app.press('card-option:green');
        const by = Date.now() + 30 * SECOND;
        let answered = answersTo(await eventsOf(w), ask);
        while (!answered.length && Date.now() < by) { await sleep(500); answered = answersTo(await eventsOf(w), ask); }
        if (!answered.length) failures.push(`${who}: once armed anew, a press on Green header answered nothing in 30 s, so the card's re-presentation can't be told from a card that takes no press`);
      }
    }
  } finally {
    await app.stop();
  }
  return { ask, failures };
}

let clean: Promise<{ ask: Ask; failures: string[] }> | undefined;
const cleanRun = (): Promise<{ ask: Ask; failures: string[] }> => (clean ??= checkFinishesUnderCard());

describe(`#1806 AC3 ${ID.change}`, () => {
  it(`${ID.change} in the real app, a check that finishes while a card shows presents it again unarmed with the new result, and it arms anew after`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.change} a planted app that reads the record once (${PLANT.readsRecordOnce}) fails, naming the stale row`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await checkFinishesUnderCard(PLANT.readsRecordOnce);
    const caught = planted.failures.filter((f) => f.includes('stale row') && f.includes(planted.ask.handle));
    expect(caught, `the app that reads the record once wasn't caught, naming the stale row on ${planted.ask.handle}`).not.toEqual([]);
  }, 300 * MINUTE);
});
