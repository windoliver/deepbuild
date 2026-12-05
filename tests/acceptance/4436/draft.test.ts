import { afterAll, describe, expect, it } from 'vitest';
import {
  askAddress, callError, CHOICE, cleanup, ID, MIN, moveWindow, pressSend, refuseWrites, replicaOn, said, SHOP, typeInBox, valueOf, type HubCall,
} from './helpers.ts';

afterAll(cleanup, 60_000);

const WORDS = 'Plain files — and keep a note of why: 3× faster on reads, “no server” ✓';

async function unarmedSend(plant?: string): Promise<string[]> {
  const r = await replicaOn(askAddress(CHOICE), plant);
  const out: string[] = [];
  try {
    await r.waitValue('question-card', 'armed');
    await typeInBox(r, WORDS);
    await moveWindow(r);
    const card = valueOf((await r.see()).snapshot, 'question-card');
    if (card === 'armed') out.push('the card stayed armed after the window moved, so the press was not unarmed');
    await pressSend(r);
    const kept = valueOf((await r.see()).snapshot, 'box-draft');
    if (kept !== WORDS) out.push(`after Send on the unarmed card, box-draft holds ${said(kept)}, not every character of ${said(WORDS)}`);
    const { hub } = await r.close();
    const answered = (hub ?? []).filter((c) => c.method === 'ask.answer');
    if (answered.length) out.push(`the unarmed card sent ${said(answered)}`);
    return out;
  } finally {
    await r.stop();
  }
}

async function sendToRefusingHub(address: string, method: string, armed: boolean): Promise<string[]> {
  const r = await replicaOn(address);
  const out: string[] = [];
  try {
    if (armed) await r.waitValue('question-card', 'armed');
    await typeInBox(r, WORDS);
    await refuseWrites(r);
    if (armed) await r.waitValue('question-card', 'armed');
    await pressSend(r);
    const kept = valueOf((await r.see()).snapshot, 'box-draft');
    const { hub } = await r.close();
    const sent = (hub ?? []).filter((c: HubCall) => c.method === method);
    if (!sent.length) return [`BLOCKED: Send on ${address} made no ${method}, so the hub's error was never reached: ${said(hub)}`];
    if (!sent.every((c) => callError(c) !== undefined)) return [`BLOCKED: the refusing replica's hub took ${method} without an error (README, Pinned 3): ${said(sent)}`];
    if (kept !== WORDS) out.push(`after ${method} on ${address} came back with an error, box-draft holds ${said(kept)}, not every character of ${said(WORDS)}`);
    return out;
  } finally {
    await r.stop();
  }
}

describe(`criterion 2 ${ID.draft} a refused or failed send keeps your words`, () => {
  it(`${ID.draft}: Send pressed while the card is unarmed keeps every character in box-draft and answers nothing`, async () => {
    expect(await unarmedSend()).toEqual([]);
  }, 20 * MIN);

  it(`${ID.draft}: Send while the hub returns an error keeps every character in box-draft, on an ask's page and on a project page`, async () => {
    expect([
      ...(await sendToRefusingHub(askAddress(CHOICE), 'ask.answer', true)),
      ...(await sendToRefusingHub(SHOP, 'box.say', false)),
    ]).toEqual([]);
  }, 20 * MIN);

  it(`${ID.draft} wrong program: a planted box that clears its input on every Send fails, naming box-draft`, async () => {
    expect((await unarmedSend('box-clears-on-send')).join('\n')).toMatch(/after Send on the unarmed card, box-draft holds "", not every character/);
  }, 20 * MIN);
});
