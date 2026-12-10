import { afterAll, describe, expect, it } from 'vitest';
import { askAddress, blocked, byId, CARD, cardValue, cleanup, DRAFT, ID, MIN, openOn, PLANT, replicaAt, said, seeAll, THREE_ASKS, waitArmed, type Replica } from './helpers.ts';

afterAll(() => cleanup(), MIN);

const CHOICE = 'ask:01KB1462AK0000000000000002';
const onCard = (focus: unknown): boolean => typeof focus === 'string' && (focus === CARD || focus.startsWith('card-'));
const inBox = (focus: unknown): boolean => typeof focus === 'string' && focus.startsWith('box');

async function framesInBox(r: Replica, samples: number, stepMs: number, when: string): Promise<string[]> {
  const out: string[] = [];
  for (let i = 1; i <= samples; i++) {
    await r.wait(stepMs);
    const focus = (await seeAll(r)).snapshot.focus;
    if (!inBox(focus)) out.push(`${i * stepMs} ms ${when}, the keyboard is on ${said(focus)}, not the box`);
  }
  return out;
}

async function typedWithCardOpen(plant?: string): Promise<string[]> {
  const r = await replicaAt(THREE_ASKS, null, plant);
  const failures: string[] = [];
  try {
    await openOn(r, askAddress(CHOICE));
    if ((await waitArmed(r, 3000)) !== 'armed') blocked(`the card on ${askAddress(CHOICE)} never armed`);
    const start = (await seeAll(r)).snapshot.focus;
    if (!onCard(start)) blocked(`the open card doesn't hold the keyboard before the box is reached: focus is ${said(start)}`);
    await r.click({ id: DRAFT }, 'a click on the box');
    await r.type(null, 'ship it');
    failures.push(...await framesInBox(r, 12, 100, 'after "ship it" was typed'));
    await r.type(null, ' today');
    failures.push(...await framesInBox(r, 30, 50, 'after " today" was typed'));
    const end = await seeAll(r);
    const draft = byId(end.snapshot, DRAFT)?.value ?? null;
    if (draft !== 'ship it today') failures.push(`the box holds ${said(draft)}, not "ship it today": words typed while the card was open went elsewhere`);
    const card = cardValue(end.snapshot);
    if (card !== 'armed' && card !== 'presented') failures.push(`typing in the box left the card ${card}, not still open`);
    const answers = end.hub.filter((c) => c.method === 'ask.answer');
    if (answers.length) failures.push(`typing in the box sent the hub ${said(answers)}`);
  } finally {
    await r.stop();
  }
  return failures;
}

let clean: Promise<string[]> | undefined;
const cleanRun = (): Promise<string[]> => (clean ??= typedWithCardOpen());

describe(`AC3 ${ID.focus} Typing words while a card is open keeps the keyboard in the box on every later frame`, () => {
  it('AC3 with the choice card open and armed, the box once reached keeps the keyboard through 2.7 s of frames and holds every word typed', async () => {
    const failures = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 30 * MIN);

  it(`AC3 wrong program: a card that takes the keyboard back on the next frame (${PLANT.reclaimsFocus}) is caught snapping focus away from the box`, async () => {
    const before = await cleanRun();
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await typedWithCardOpen(PLANT.reclaimsFocus);
    expect(planted.filter((f) => /not the box/.test(f)), `the planted ${PLANT.reclaimsFocus} card wasn't caught taking the keyboard: ${planted.join('\n')}`).not.toEqual([]);
  }, 30 * MIN);
});
