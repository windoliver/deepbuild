import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  askAddress, askRowsInOrder, blocked, byId, cardValue, drawnWords, flat, openOn, replicaAt, said, seeAll, waitArmed, type HubCall, type Snapshot,
} from '../4438/helpers.ts';

export { cleanup, MIN } from '../4438/helpers.ts';
export { askAddress, cardValue, said, seeAll, type HubCall, type Snapshot };

export const ID = '#4438.09c3ef44';
export const PLANT = 'undo-clears-receipt-only';
export const FIXTURE = join(fileURLToPath(new URL('./', import.meta.url)), 'fixtures/three-asks.events.jsonl');
export const ASK_1 = 'ask:01KB4438AK0000000000000001';
export const APPROVE = 'card-option:approve';
export const UNDO = 'card-undo';
export const RECEIPT_MS = 10_000;
export const HOLD_MS = 10_000;

export const naming = (calls: HubCall[], method: string, ask: string): HubCall[] => calls.filter((c) => c.method === method && c.params?.ask === ask);

export function undoOnPage(s: Snapshot, ask: string, when: string): string[] {
  const page = byId(s, askAddress(ask));
  if (!page) return [`${when}, the window isn't on ask 1's page ${askAddress(ask)}`];
  const undo = flat(page).find((n) => n.id === UNDO || /\bUndo\b/.test(n.name ?? ''));
  if (!undo) return [`${when}, ask 1's page draws no Undo on its receipt`];
  const words = drawnWords({ ...s, tree: page });
  return words.some((w) => w.includes('⌘Z')) ? [] : [`${when}, ask 1's receipt offers Undo but never says ⌘Z: its words are ${said(words)}`];
}

export interface Answered { r: Awaited<ReturnType<typeof replicaAt>>; ask2: string; failures: string[] }

export async function answerAskOneOfThree(plant?: string): Promise<Answered> {
  const r = await replicaAt(FIXTURE, null, plant);
  try {
    const asks = askRowsInOrder((await seeAll(r)).snapshot);
    if (asks.length !== 3 || !asks.includes(ASK_1)) blocked(`the list doesn't show the fixture's 3 asks with ${ASK_1} among them: ${said(asks)}`);
    const ask2 = asks.find((a) => a !== ASK_1)!;
    await openOn(r, askAddress(ASK_1));
    if ((await waitArmed(r, 3000)) !== 'armed') blocked(`ask 1's card (${ASK_1}) never armed`);
    if (!byId((await seeAll(r)).snapshot, APPROVE)) blocked(`ask 1's card draws no ${APPROVE}`);
    const before = (await seeAll(r)).hub.length;
    await r.click({ id: APPROVE }, `a click on ask 1's ${APPROVE}`);
    await r.wait(1000);
    const sent = (await seeAll(r)).hub.slice(before);
    const answers = naming(sent, 'ask.answer', ASK_1);
    const failures = answers.length ? answers.filter((c) => c.error).map((c) => `the hub refused ask 1's yes: ${said(c.error)}`) : [`the yes on ask 1 (${ASK_1}) sent the hub no ask.answer naming it: ${said(sent.map((c) => c.method))}`];
    return { r, ask2, failures };
  } catch (error) {
    await r.stop();
    throw error;
  }
}

export async function undoAtNineSeconds(plant?: string): Promise<string[]> {
  const { r, failures } = await answerAskOneOfThree(plant);
  try {
    failures.push(...undoOnPage((await seeAll(r)).snapshot, ASK_1, '1 s after the yes'));
    await r.wait(RECEIPT_MS - 2000);
    const late = await seeAll(r);
    failures.push(...undoOnPage(late.snapshot, ASK_1, '9 s after the yes'));
    await r.press('cmd-z');
    await r.wait(500);
    const after = await seeAll(r);
    const undos = naming(after.hub.slice(late.hub.length), 'ask.undo', ASK_1);
    if (!undos.length) failures.push(`⌘Z 9 s after the yes sent the hub no ask.undo naming ask 1 (${ASK_1})`);
    for (const c of undos) if (c.error) failures.push(`the hub refused ⌘Z's undo of ask 1: ${said(c.error)}`);
    await openOn(r, askAddress(ASK_1));
    await r.wait(600);
    const card = cardValue((await seeAll(r)).snapshot);
    if (card !== 'presented' && card !== 'armed') failures.push(`after ⌘Z ask 1's page shows its card ${card}, not open to answer again: the hub still holds the yes`);
  } finally {
    await r.stop();
  }
  return failures;
}

export async function advanceWithoutUndo(): Promise<string[]> {
  const { r, ask2, failures } = await answerAskOneOfThree();
  try {
    await r.wait(Math.max(RECEIPT_MS, HOLD_MS) + 1000);
    const later = await seeAll(r);
    if (later.address !== askAddress(ask2)) failures.push(`12 s after the yes on ask 1, with no Undo and the hold over, the window shows ${said(later.address)}, not ask 2's page ${askAddress(ask2)}`);
    const card = cardValue(later.snapshot);
    if (card !== 'presented' && card !== 'armed') failures.push(`12 s after the yes on ask 1 the window shows no open card for ask 2: it reads ${card}`);
  } finally {
    await r.stop();
  }
  return failures;
}
