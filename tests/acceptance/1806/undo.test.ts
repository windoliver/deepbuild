import { afterAll, describe, expect, it } from 'vitest';
import { App, askAt, awaitRecord, axFlat, axTexts, cleanup, eventsOf, finishWorld, ID, inboxRows, MINUTE, PLANT, quote, sleep, TASTE, world, type Ask, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

async function defaultedTaste(): Promise<{ w: World; ask: Ask }> {
  const w = await world([
    { key: 'taste', title: 'Cart header', question: 'Which header colour for the cart page?', ...TASTE, due: 30 * 1000, defaulted: true },
    { key: 'open', title: 'Release notes', question: 'Which store keeps the release notes?', kind: 'choice', options: [{ id: 'sqlite', label: 'SQLite', decision: 'none' }, { id: 'files', label: 'Plain files', decision: 'none' }], recommended: 'sqlite', default: 'sqlite', due: 2 * 86_400_000 },
  ]);
  worlds.push(w);
  const ask = w.asks.taste!;
  await awaitRecord(w, (all) => all.find((e) => e.kind === 'ask.defaulted' && e.subject === ask.handle), `${ask.handle} defaulted before the app starts`, MINUTE);
  return { w, ask };
}

async function undoOnReceipt(plant?: string): Promise<{ ask: Ask; failures: string[] }> {
  const { w, ask } = await defaultedTaste();
  const app = await App.launch(w, plant ? { plant } : {});
  const failures: string[] = [];
  const who = `${ask.handle} ("${ask.question}", a taste call that took its default)`;
  try {
    await app.open(askAt(ask));
    let undo: string | undefined;
    await app.until(async () => {
      const nodes = await app.nodes();
      const page = nodes.find((n) => n.identifier === askAt(ask));
      const scope = page ? axFlat(page) : nodes;
      undo = scope.find((n) => n.identifier === 'card-undo' || (n.identifier ?? '').endsWith(':undo') || n.title === 'Undo' || n.description === 'Undo')?.identifier ?? undefined;
      return undo !== undefined;
    }, 15_000);
    if (!undo) {
      const page = (await app.nodes()).find((n) => n.identifier === askAt(ask));
      failures.push(`${who}: its receipt on ${askAt(ask)} draws no Undo, so nothing in the app calls the hub's undo; the page reads ${quote(page ? axTexts(axFlat(page)) : [])} (the window is on ${String(await app.address())})`);
    } else {
      const pressed = await app.press(undo);
      if (!pressed.found || pressed.pressed === false) failures.push(`${who}: the press on its receipt's Undo (${undo}) didn't reach the control: ${JSON.stringify(pressed)}`);
      const by = Date.now() + 30_000;
      let undone = false;
      while (!undone && Date.now() < by) {
        undone = (await eventsOf(w)).some((e) => e.kind === 'default.undone' && e.subject === ask.handle);
        if (!undone) await sleep(500);
      }
      if (!undone) failures.push(`${who}: Undo on its receipt left the record holding it defaulted (no default.undone in 30 s): the hub's undo, the one deep inbox undo calls, was never reached`);
    }
    const rows = await inboxRows(w);
    if (!rows.some((r) => r.id === ask.handle || r.ask === ask.handle)) failures.push(`${who} isn't open in deep inbox after Undo on its receipt: deep inbox --json lists ${JSON.stringify(rows.map((r) => r.id ?? r.ask))}`);
  } finally {
    await app.stop();
  }
  return { ask, failures };
}

let clean: Promise<{ ask: Ask; failures: string[] }> | undefined;
const cleanRun = (): Promise<{ ask: Ask; failures: string[] }> => (clean ??= undoOnReceipt());

describe(`#1806 AC1 ${ID.undo}`, () => {
  it(`${ID.undo} in the real app, Undo on the receipt of a taste call that took its default leaves the ask open in the record and in deep inbox`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.undo} a planted card whose Undo changes only the card (${PLANT.undoCardOnly}) fails, naming the ask`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await undoOnReceipt(PLANT.undoCardOnly);
    const caught = planted.failures.filter((f) => f.includes(planted.ask.handle));
    expect(caught, `the card whose Undo changes only the card wasn't caught, naming ${planted.ask.handle}`).not.toEqual([]);
  }, 300 * MINUTE);
});
