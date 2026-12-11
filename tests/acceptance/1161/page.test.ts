import { afterAll, describe, expect, it } from 'vitest';
import { Drive, drawn, launchStocks, query, stopAll } from './drive.ts';
import { ID, stocksWorld, t, tempDir, VIEW } from './helpers.ts';

afterAll(stopAll);

describe(`AC4 ${ID.ac4} NVDA's page opens from ⌘K`, () => {
  it('AC4 ⌘K for NVDA lists the stocks view\'s page for NVDA, as stocks registered it, and choosing it opens the page with NVDA as its symbol', async () => {
    const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false } });
    const view = s.h.installedViews().find((v) => v.name === VIEW);
    expect(view, `the host lists ${VIEW} as stocks registered it`).toBeDefined();
    const d = await Drive.start(tempDir('drive-home'));
    try {
      await launchStocks(d, { name: view!.name, pages: view!.pages, commands: view!.commands });
      expect(await drawn(d, 'Watchlist'), 'the view shows its main page before ⌘K').toBe(true);
      const entries = await query(d, 'NVDA');
      expect(entries, '⌘K lists NVDA\'s page').toContain('Stock: NVDA');
      const click = await d.call({ call: 'act', locator: { role: 'list_box_option', name: 'Stock: NVDA' }, act: { kind: 'click' } });
      expect(click.ok, `choosing NVDA's page: ${JSON.stringify(click).slice(0, 400)}`).toBe(true);
      await d.must({ call: 'wait_for', wait_for: { state: 'settled' } });
      expect(await drawn(d, 'Stock page: NVDA'), 'the page opens with NVDA as its symbol').toBe(true);
    } finally {
      await d.stop();
    }
  }, 1_800_000);
});
