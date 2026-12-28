import { afterAll, describe, expect, it } from 'vitest';
import {
  APPROVAL, askAt, byId, cleanup, copyRecord, finishWorld, flat, ID, MINUTE, NOW, PLANT, PUSH_STEP, Replica, replicaWorld, snapTexts, type Ask, type Seen, type SNode, type World,
} from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

const own = (n: SNode): string[] => [n.name ?? '', typeof n.value === 'string' ? n.value : ''].map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
const isFact = (text: string): boolean => text.includes(PUSH_STEP.does) || /\bundone\b/i.test(text);

async function approvalPage(plant?: string): Promise<{ ask: Ask; r: Replica; seen: Seen }> {
  const w = await replicaWorld([{ key: 'push', title: 'Checkout push', question: 'Push main to origin?', ...APPROVAL, due: 86_400_000 }]);
  worlds.push(w);
  const ask = w.asks.push!;
  const copy = await copyRecord(w);
  const r = await Replica.on(copy.file, plant ? { plant } : {});
  await r.at(NOW + MINUTE, 1000);
  await r.open(askAt(ask));
  await r.at(r.now + 1000);
  return { ask, r, seen: await r.see() };
}

function factsAfterAllow(ask: Ask, seen: Seen): string[] {
  const page = byId(seen, askAt(ask));
  if (!page) return [`${ask.handle}: the window draws no page ${askAt(ask)}; it is on ${String(seen.address)}`];
  const nodes = flat(page);
  const allow = nodes.findIndex((n) => n.id === 'card-option:approve');
  if (allow < 0) return [`${ask.handle}: its page draws no Allow (card-option:approve); it reads ${snapTexts(nodes).map((t) => `"${t}"`).join(', ')}`];
  const end = allow + flat(nodes[allow]!).length;
  const facts = nodes.map((n, i) => ({ i, texts: own(n).filter(isFact) })).filter((f) => f.texts.length);
  if (!facts.length) return [`${ask.handle}: its page shows no fact row of its plan (the step "${PUSH_STEP.does}" or what can't be undone)`];
  return facts.filter((f) => f.i >= end).flatMap((f) => f.texts.map((t) => `${ask.handle} ("${ask.question}"): the fact row "${t}" comes after its Allow (Push it) in the tree`));
}

let clean: Promise<{ ask: Ask; failures: string[] }> | undefined;
const cleanOrder = (): Promise<{ ask: Ask; failures: string[] }> => (clean ??= (async () => {
  const { ask, r, seen } = await approvalPage();
  try { return { ask, failures: factsAfterAllow(ask, seen) }; } finally { await r.stop(); }
})());

describe(`#1806 AC5 ${ID.order}`, () => {
  it(`${ID.order} in the tree, every fact row of an approval comes before its Allow`, async () => {
    const { failures } = await cleanOrder();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.order} a planted card with "can't be undone" after Allow (${PLANT.undoneAfterAllow}) fails, naming the row`, async () => {
    const before = (await cleanOrder()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const { ask, r, seen } = await approvalPage(PLANT.undoneAfterAllow);
    try {
      const caught = factsAfterAllow(ask, seen).filter((f) => /the fact row ".*can['’]t be undone.*" comes after its Allow/.test(f));
      expect(caught, 'the card with "can\'t be undone" after Allow wasn\'t caught, naming the row').not.toEqual([]);
    } finally {
      await r.stop();
    }
  }, 300 * MINUTE);
});

const SEND_IDS = ['card-send', 'box-send'];
const sends = (nodes: SNode[]): SNode[] => nodes.filter((n) => SEND_IDS.includes(String(n.id ?? '')) || (n.name ?? '').trim() === 'Send');

describe(`#1806 AC6 ${ID.send}`, () => {
  it(`${ID.send} a card with no words has no Send in the tree, words bring one, and an approval of one step reads "1 step"`, async () => {
    const { ask, r, seen } = await approvalPage();
    const failures: string[] = [];
    try {
      const none = sends(seen.nodes);
      if (none.length) failures.push(`${ask.handle}: with no words typed the tree holds a Send: ${none.map((n) => `${n.role} ${String(n.id ?? '')} "${n.name ?? ''}"`).join(', ')}`);
      const texts = snapTexts(seen.nodes);
      if (!texts.some((t) => /\b1 step\b/.test(t))) failures.push(`${ask.handle}, an approval of one step: nothing reads "1 step"; the window reads ${texts.filter((t) => /step/i.test(t)).map((t) => `"${t}"`).join(', ') || 'no step count'}`);
      for (const t of texts.filter((x) => /\b1 steps\b/.test(x))) failures.push(`${ask.handle}, an approval of one step: "${t}" says "1 steps"`);
      if (byId(seen, 'box-draft')) {
        await r.pressControl('box-draft');
        await r.type('hold it until Friday');
        await r.at(r.now + 500);
        const typed = await r.see();
        if (!sends(typed.nodes).length && !typed.nodes.some((n) => /^(card|box)-send/.test(String(n.id ?? '')))) failures.push(`${ask.handle}: with words typed in the box the tree holds no Send, so its absence before can't be told from a card that never sends`);
      } else failures.push(`${ask.handle}: its page draws no box (box-draft) to type words in`);
    } finally {
      await r.stop();
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);
});
