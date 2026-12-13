import { afterAll, describe, expect, it } from 'vitest';
import {
  askAddress, askRowsInOrder, BOX, blocked, byId, cardValue, cleanup, ID, MIN, openOn, optionsOf, PLANT, replicaAt, said, seeAll, THREE_ASKS, UNDO_MS,
  undoStrip, waitArmed, type HubCall, type Snapshot,
} from './helpers.ts';

afterAll(() => cleanup(), MIN);

const naming = (calls: HubCall[], method: string, ask: string): HubCall[] => calls.filter((c) => c.method === method && c.params?.ask === ask);

function liveUndo(s: Snapshot, when: string): string[] {
  const { undo, words } = undoStrip(s);
  if (!undo) return [`${when}, the window draws no Undo button`];
  const out: string[] = [];
  if (!words.some((w) => w.includes('⌘Z'))) out.push(`${when}, the Undo receipt doesn't show ⌘Z: it reads ${said(words)}`);
  const box = byId(s, BOX);
  if (!box) out.push(`${when}, the window draws no ${BOX}`);
  else if (undo.bounds[1]! + undo.bounds[3]! > box.bounds[1]!) out.push(`${when}, the Undo receipt ${said(undo.bounds)} isn't above the box ${said(box.bounds)}`);
  return out;
}

async function triage(plant?: string): Promise<string[]> {
  const r = await replicaAt(THREE_ASKS, null, plant);
  const failures: string[] = [];
  try {
    const asks = askRowsInOrder((await seeAll(r)).snapshot);
    if (asks.length < 3) blocked(`the list shows ${asks.length} asks, not the fixture's 3: ${said(asks)}`);
    const [first, second] = asks as [string, string];
    await openOn(r, askAddress(first));
    if ((await waitArmed(r, 3000)) !== 'armed') blocked(`ask 1's card (${first}) never armed`);
    const option = optionsOf((await seeAll(r)).snapshot)[0] ?? blocked(`ask 1's card (${first}) draws no option`);
    const hubBefore = (await seeAll(r)).hub.length;
    await r.click({ id: String(option.id) }, `a click on ask 1's ${String(option.id)}`);
    await r.wait(1000);
    const after = await seeAll(r);
    const answered = naming(after.hub.slice(hubBefore), 'ask.answer', first);
    if (!answered.length) failures.push(`answering ask 1 (${first}) sent the hub no ask.answer naming it`);
    for (const c of answered) if (c.error) failures.push(`the hub refused ask 1's answer: ${said(c.error)}`);
    if (after.address !== askAddress(second)) failures.push(`1 s after answering ask 1 (${first}) the window shows ${said(after.address)}, not ask 2's page ${askAddress(second)}`);
    failures.push(...liveUndo(after.snapshot, '1 s after answering ask 1'));
    await r.wait(UNDO_MS - 2000);
    const late = await seeAll(r);
    failures.push(...liveUndo(late.snapshot, '9 s after answering ask 1'));
    const beforeUndo = late.hub.length;
    await r.press('cmd-z');
    await r.wait(500);
    const undone = await seeAll(r);
    const sent = undone.hub.slice(beforeUndo);
    const undo = naming(sent, 'ask.undo', first);
    if (!undo.length) failures.push(`⌘Z 9 s after answering ask 1 (${first}) sent the hub no ask.undo naming it: ${said(sent.map((c) => c.method))}`);
    for (const c of undo) if (c.error) failures.push(`the hub refused ⌘Z's undo of ask 1: ${said(c.error)}`);
    const touched = sent.filter((c) => c.params?.ask === second && c.method !== 'ask.card');
    if (touched.length) failures.push(`⌘Z for ask 1 sent the hub ${said(touched)} about ask 2 (${second})`);
    await openOn(r, askAddress(first));
    await r.wait(600);
    const reopened = cardValue((await seeAll(r)).snapshot);
    if (reopened !== 'armed' && reopened !== 'presented') failures.push(`after ⌘Z, ask 1's page (${first}) shows its card ${reopened}: the hub still holds it answered`);
  } finally {
    await r.stop();
  }
  return failures;
}

let clean: Promise<string[]> | undefined;
const cleanRun = (): Promise<string[]> => (clean ??= triage());

describe(`AC4 ${ID.undo} Answering ask 1 of 3 confirms with the hub, keeps a 10 s Undo (⌘Z) that rolls back at the hub, and advances to ask 2`, () => {
  it('AC4 ask 1 of 3 answered: the hub takes it, the window is on ask 2 within 1 s, Undo (⌘Z) is live above the box at 1 s and 9 s, and ⌘Z at 9 s reopens ask 1 at the hub', async () => {
    const failures = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it(`AC4 wrong program: an Undo that takes back only the card's receipt (${PLANT.undoCardOnly}) is caught sending no ask.undo`, async () => {
    const before = await cleanRun();
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await triage(PLANT.undoCardOnly);
    expect(planted.filter((f) => /ask\.undo|still holds it answered/.test(f)), `the planted ${PLANT.undoCardOnly} Undo wasn't caught: ${planted.join('\n')}`).not.toEqual([]);
  }, 30 * MIN);
});
