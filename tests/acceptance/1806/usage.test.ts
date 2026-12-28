import { afterAll, describe, expect, it } from 'vitest';
import { App, askAt, CHOICE, cleanup, eventsOf, finishWorld, ID, MINUTE, SECOND, sleep, world, type Ev, type World } from './helpers.ts';

const ROWS = ['presented', 'refused', 'answered'] as const;
const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

const usageRowsOf = (events: Ev[], handle: string): Ev[] => events.filter((e) => typeof e.data?.row === 'string' && (e.data.ask === handle || e.subject === handle));

describe(`#1806 AC8 ${ID.usage}`, () => {
  it(`${ID.usage} one presented, one refused and one answered press on the real app's card write three usage rows to the record`, async () => {
    const w = await world([
      { key: 'other', title: 'Search index', question: 'Which store keeps the search index?', ...CHOICE, due: 2 * 86_400_000 },
      { key: 'store', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 },
    ]);
    worlds.push(w);
    const ask = w.asks.store!;
    const other = w.asks.other!;
    const app = await App.launch(w);
    const failures: string[] = [];
    let presentations = 0;
    try {
      let refused = false;
      for (let attempt = 0; attempt < 4 && !refused; attempt++) {
        await app.opened(other);
        await app.open(askAt(ask));
        presentations++;
        for (let i = 0; i < 20 && !refused; i++) {
          const pressed = await app.pressWhen('card-option:files', 'presented');
          if (pressed.pressed === true) refused = true;
          else if (pressed.card === 'armed') break;
          else await sleep(50);
        }
      }
      if (!refused) throw Error(`BLOCKED: in ${presentations} presentations of ${ask.handle}'s card no press landed before it armed, so no refused press could be made`);
      await app.armed(ask);
      await app.answer(ask, 'files');
      const by = Date.now() + 30 * SECOND;
      let rows = usageRowsOf(await eventsOf(w), ask.handle);
      const enough = (): boolean => ROWS.every((r) => rows.some((e) => e.data.row === r));
      while (!enough() && Date.now() < by) { await sleep(500); rows = usageRowsOf(await eventsOf(w), ask.handle); }
      const count = (row: string): number => rows.filter((e) => e.data.row === row).length;
      const want: Record<string, number> = { presented: presentations, refused: 1, answered: 1 };
      for (const row of ROWS) {
        if (count(row) !== want[row]) failures.push(`${ask.handle}: the record holds ${count(row)} usage row${count(row) === 1 ? '' : 's'} "${row}" for its card, not ${want[row]}, after ${presentations} presentation${presentations === 1 ? '' : 's'}, one refused press and one answer on the real app; its rows read ${JSON.stringify(rows.map((e) => ({ kind: e.kind, row: e.data.row, seq: e.data.seq })))}`);
      }
    } finally {
      await app.stop();
    }
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);
});
