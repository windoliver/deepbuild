import { afterAll, describe, expect, it } from 'vitest';
import { App, askAt, axFlat, axTexts, cleanup, finishWorld, ID, inboxRows, MINUTE, PLANT, quote, SECOND, sleep, TWO_CHOICES, UNDO, world, type Ask, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function receiptOfAPlainAnswer(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const w = await world(TWO_CHOICES);
  worlds.push(w);
  const ask = w.asks.store!;
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  const who = `${ask.handle} ("${ask.question}"), answered Plain files on its card, an answer the hub can't undo`;
  try {
    await app.opened(ask);
    await app.armed(ask);
    await app.answer(ask, 'files');
    const answeredAt = Date.now();
    for (const after of [1 * SECOND, 5 * SECOND]) {
      await sleep(Math.max(0, answeredAt + after - Date.now()));
      const page = (await app.nodes()).find((n) => n.identifier === askAt(ask));
      const nodes = page ? axFlat(page) : [];
      const card = await app.card();
      if (!page || !card?.texts.some((t) => t.includes('Plain files'))) {
        failures.push(`${who}: no receipt in the tree ${after / SECOND} s after the answer to read: the window is on ${String(await app.address())} and its card reads ${quote(card?.texts ?? [])}`);
        break;
      }
      const undo = nodes.find(UNDO);
      if (!undo) continue;
      failures.push(`${who}: its receipt has an Undo control in the tree ${after / SECOND} s after the answer (${undo.identifier ?? undo.title ?? undo.description}); the page reads ${quote(axTexts(nodes))}`);
      if (undo.identifier) {
        await app.press(undo.identifier);
        await sleep(2 * SECOND);
        const again = (await app.card())?.value ?? null;
        const open = (await inboxRows(w)).some((r) => r.id === ask.handle || r.ask === ask.handle);
        if ((again === 'presented' || again === 'armed') && !open) failures.push(`${who}: Undo on its receipt presented the closed ask again (its card reads ${again}) while the hub still holds it answered`);
      }
      break;
    }
  } finally {
    await app.stop();
  }
  return { ask, failures };
}

let clean: Promise<{ ask: Ask; failures: string[] }> | undefined;
const cleanRun = (): Promise<{ ask: Ask; failures: string[] }> => (clean ??= receiptOfAPlainAnswer());

describe(`#1844 AC2 ${ID.undo}`, () => {
  it(`${ID.undo} the receipt of a plain answer, which the hub can't undo, has no Undo control in the tree`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.undo} a planted card whose Undo presents a closed ask again (${PLANT.undoPresentsClosed}) fails, naming the ask`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await receiptOfAPlainAnswer(PLANT.undoPresentsClosed);
    const caught = planted.failures.filter((f) => f.includes(planted.ask.handle) && /Undo/.test(f));
    expect(caught, `the card whose Undo presents a closed ask again wasn't caught, naming ${planted.ask.handle}: ${planted.failures.join('\n')}`).not.toEqual([]);
  }, 300 * MINUTE);
});
