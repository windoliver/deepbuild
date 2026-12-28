import { beforeAll, describe, expect, it } from 'vitest';
import { armed, ASKS, askAt, useCleanup, type Replica } from '../1462/helpers.ts';
import {
  blocked, callsFor, canonical, driveBinary, kindsFor, locatorOf, MINUTE, press, replica, requestFailures, short, stored, texts, undoControl,
  type Line,
} from './helpers.ts';

useCleanup();
// deadline: the one build of deep-drive with deep-app/test-confirm, skipped when the copy is newer than every Rust source
beforeAll(async () => { await driveBinary(); }, 9 * MINUTE);

const TASTE = ASKS.taste;
const CHOICE = ASKS.choice;
const optionAt = (id: string): Line => ({ id: `card-option:${id}` });

async function armedOn(r: Replica, handle: string): Promise<void> {
  await r.open(askAt(handle));
  const state = await armed(r);
  if (state !== 'armed') blocked(`${handle}'s question card never armed in the replica: it reads ${state}`);
}

describe('the app sends its answer again after a cut reply', () => {
  it('#2354.3ee28f9c The app\'s answer, sent again after a cut reply, gets the first result, and the record holds one ask.answered', async () => {
    const r = await replica();
    try {
      await armedOn(r, TASTE.handle);
      const failures: string[] = [];
      const cut = await r.drive.call({ call: 'hub', hub: { state: 'cutting' } });
      if (cut.ok !== true) {
        failures.push(`the replica's copy of the hub can't take the app's next write and cut its reply (README, Pinned 1): {"call": "hub", "hub": {"state": "cutting"}} answered ${short(cut.error ?? cut)}`);
      } else {
        await press(r, optionAt('blue'), `a press on ${TASTE.handle}'s Blue header`);
        // deadline: two seconds of the replica's virtual clock for the app to read the cut and send its answer again
        await r.pass(2000);
        const sent = callsFor((await r.see()).hub, 'ask.answer', TASTE.handle);
        const answered = kindsFor(await stored(r), 'ask.answered', TASTE.handle);
        const first = sent[0];
        const last = sent[sent.length - 1];
        if (!first) failures.push(`a press on Blue header sent no ask.answer of ${TASTE.handle}`);
        else if (first.error === undefined) failures.push(`the copy of the hub didn't cut the reply to the first ask.answer, which was answered ${short(first.result)}`);
        if (sent.length < 2) failures.push(`after its reply was cut the app never sent its answer of ${TASTE.handle} again: it sent ${short(sent, 800)}`);
        else if (last?.error !== undefined) failures.push(`the answer sent again after the cut was refused: ${short(last.error)}; the app sent ${short(sent, 800)}`);
        else if (first?.result !== undefined && last?.result !== undefined && canonical(first.result) !== canonical(last.result)) failures.push(`the answer sent again got ${short(last.result)}, not the first result ${short(first.result)}`);
        if (answered.length !== 1) failures.push(`the record holds ${answered.length} ask.answered of ${TASTE.handle}, not one: ${short(answered, 800)}`);
      }
      expect(failures).toEqual([]);
    } finally {
      await r.stop();
    }
  // deadline: a replica launch, one card armed and two seconds of its virtual clock
  }, 3 * MINUTE);
});

describe('the app\'s undo from a view another device has overtaken', () => {
  it('#2354.987a4c1d The app\'s undo of a default from a view that another device\'s answer has since overtaken is refused, and the app shows that answer', async () => {
    const r = await replica();
    try {
      const failures: string[] = [];
      const core = { v: 1, writer: 'core', actor: 'you', scope: 'you', subject: TASTE.handle };
      await r.feed(TASTE.session, { ...core, id: '01KB2354AD0000000000000001', kind: 'ask.defaulted', data: { answer: 'blue' } });
      await r.open(askAt(TASTE.handle));
      const before = await r.see();
      const undo = undoControl(before.snapshot);
      const phone = [
        { ...core, id: '01KB2354AD0000000000000002', kind: 'default.undone', data: { deadline: TASTE.deadline } },
        { ...core, id: '01KB2354AN0000000000000003', kind: 'ask.answered', data: { answer: 'green', via: 'phone' } },
      ];
      const fed = [];
      for (const event of phone) fed.push(await r.drive.call({ call: 'feed', feed: { session: TASTE.session, event, to: 'hub' } }));
      const answeredAt = Number(fed[1]?.log_pos);
      if (!undo) failures.push(`${TASTE.handle}'s page shows no Undo of its default (a control named Undo, or card-undo; README, Pinned 2): it shows ${short(texts(before.snapshot), 600)}`);
      if (fed.some((f) => f.ok !== true)) failures.push(`the replica can't put another device's answer in its copy of the hub ahead of the app's view (README, Pinned 3): feed with to "hub" answered ${short(fed.map((f) => f.error ?? f))}`);
      if (undo && fed.every((f) => f.ok === true)) {
        await press(r, locatorOf(undo), `a press on Undo of ${TASTE.handle}'s default`);
        // deadline: two seconds of the replica's virtual clock for the refusal to reach the page
        await r.pass(2000);
        const after = await r.see();
        const undos = callsFor(after.hub, 'ask.undo', TASTE.handle);
        const events = await stored(r);
        if (undos.length !== 1) failures.push(`a press on Undo sent ${undos.length} ask.undo of ${TASTE.handle}, not one: ${short(undos, 800)}`);
        for (const u of undos) {
          if (u.error === undefined) failures.push(`the app's ask.undo ${short(u.params)} wasn't refused, though the phone's answer at log position ${answeredAt} overtook its view`);
          const view = u.params?.view;
          if (typeof view !== 'number' || !(view < answeredAt)) failures.push(`the app's ask.undo carried view ${short(view)}, not the log position of the read its Undo was pressed from, before the phone's answer at ${answeredAt}`);
        }
        const undone = kindsFor(events, 'default.undone', TASTE.handle);
        const answered = kindsFor(events, 'ask.answered', TASTE.handle);
        if (undone.length !== 1) failures.push(`the record holds ${undone.length} default.undone of ${TASTE.handle}, not only the phone's: ${short(undone, 600)}`);
        if (answered.length !== 1 || answered[0]?.data?.answer !== 'green') failures.push(`the phone's answer doesn't stand alone: the record holds ${short(answered, 600)}`);
        const was = new Set(texts(before.snapshot));
        const shown = texts(after.snapshot).filter((t) => !was.has(t) && t.includes('Green header'));
        if (!shown.length) failures.push(`after the refusal the app doesn't show the phone's answer, Green header: what it shows anew is ${short(texts(after.snapshot).filter((t) => !was.has(t)), 600)}`);
      }
      expect(failures).toEqual([]);
    } finally {
      await r.stop();
    }
  // deadline: a replica launch, three fed events, one press and two seconds of its virtual clock
  }, 3 * MINUTE);
});

describe('the app never sends one request ID with two different params', () => {
  it('#2354.fcccd36a The same request ID is never sent with two different params, by the app\'s answers', async () => {
    const r = await replica();
    try {
      await armedOn(r, TASTE.handle);
      const failing = await r.drive.call({ call: 'hub', hub: { state: 'failing' } });
      if (failing.ok !== true) blocked(`the replica's hub wouldn't fail the app's writes: ${short(failing.error ?? failing)}`);
      await press(r, optionAt('blue'), `a press on ${TASTE.handle}'s Blue header while the hub fails writes`);
      await r.must('the hub answering again', { call: 'hub', hub: { state: 'answering' } });
      // deadline: two seconds of the replica's virtual clock for the app to send the failed answer again
      await r.pass(2000);
      if (!callsFor((await r.see()).hub, 'ask.answer', TASTE.handle).some((c) => c.error === undefined) && (await armed(r)) === 'armed') {
        await press(r, optionAt('blue'), `a second press on ${TASTE.handle}'s Blue header`);
      }
      await armedOn(r, CHOICE.handle);
      await press(r, optionAt('sqlite'), `a press on ${CHOICE.handle}'s SQLite`);
      // deadline: one second of the replica's virtual clock for the second answer to be sent
      await r.pass(1000);
      const hub = (await r.see()).hub ?? [];
      const answers = hub.filter((c) => c.method === 'ask.answer');
      if (!answers.some((c) => c.params?.ask === TASTE.handle) || !answers.some((c) => c.params?.ask === CHOICE.handle)) blocked(`the app didn't send both answers: it sent ${short(answers, 800)}`);
      expect(requestFailures(hub, 'the app'), `every write the app sent its hub: ${short(hub.filter((c) => c.method !== 'ask.card'), 1500)}`).toEqual([]);
    } finally {
      await r.stop();
    }
  // deadline: a replica launch, two cards armed and three seconds of its virtual clock
  }, 3 * MINUTE);
});
