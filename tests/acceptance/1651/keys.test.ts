import { afterAll, describe, expect, it } from 'vitest';
import { AC, ISSUE_KEYS, NEEDS_YOU, SCALE_ACTIONS, cleanup, freshHome, launched, MINUTES, runsOf, scaleKeys, scaleOf, toStep, type Drive, type Snapshot } from './helpers.ts';

afterAll(cleanup, 60_000);

interface MenuItem { name: string; key: string | null; items?: MenuItem[] }

function viewMenuFailures(menus: { name: string; items: MenuItem[] }[]): string[] {
  const view = menus.find((m) => m.name === 'View');
  if (!view) return [`the menu bar has no View menu: ${JSON.stringify(menus.map((m) => m.name))}`];
  return Object.values(SCALE_ACTIONS).flatMap((name) => {
    const item = view.items.find((i) => i.name === name);
    if (!item) return [`View has no item "${name}": ${JSON.stringify(view.items.map((i) => i.name))}`];
    return ISSUE_KEYS[name]!.includes(item.key ?? '') ? [] : [`View's "${name}" shows ${JSON.stringify(item.key)}, not ${ISSUE_KEYS[name]!.join(' or ')}`];
  });
}

const sizesOf = (s: Snapshot): string => {
  const runs = runsOf(s);
  return typeof runs === 'string' ? runs : JSON.stringify(runs.map((r) => [r.text, r.size]));
};

function readScale(base: Snapshot, now: Snapshot): number {
  const read = scaleOf(base, now);
  return typeof read === 'string' ? expect.fail(read) : read;
}

describe('#1651 Bigger, Smaller and Actual Size from the keyboard', () => {
  it(`${AC.keys}: from 100%, ⌘+ three times reaches 150% and a fourth press changes nothing; ⌘0 returns to 100%, and a relaunch keeps the last value`, async () => {
    const { keys, failures: table } = scaleKeys();
    expect.soft(table, 'View › Bigger (⌘+), Smaller (⌘−) and Actual Size (⌘0) in the action table').toEqual([]);
    const home = freshHome();
    const readings: string[] = [];
    const first: Drive = await launched({ center: NEEDS_YOU, home });
    let base!: Snapshot;
    try {
      expect.soft(viewMenuFailures((await first.must({ call: 'menus' })).menus), 'the View menu the replica sets').toEqual([]);
      base = await toStep(first, 0);
      const want = [1.15, 1.3, 1.5, 1.5];
      let third: Snapshot | undefined;
      for (const [i, scale] of want.entries()) {
        await first.press(keys.bigger);
        const now = await first.see();
        const read = readScale(base, now);
        readings.push(`⌘+ ${i + 1}: ${read}`);
        expect(read, `after ⌘+ pressed ${i + 1} time(s) from 100% the page reads ${read}×, not ${scale}× (so far ${readings.join(', ')})`).toBeCloseTo(scale, 2);
        if (i === 2) third = now;
        if (i === 3) expect(sizesOf(now), 'a fourth ⌘+ changes no string\'s size').toBe(sizesOf(third!));
      }
      await first.press(keys.actual);
      expect(readScale(base, await first.see()), '⌘0 returns to 100%').toBeCloseTo(1, 2);
      await first.press(keys.bigger);
      await first.press(keys.bigger);
      expect(readScale(base, await first.see()), 'two ⌘+ from 100% read 130% before the relaunch').toBeCloseTo(1.3, 2);
    } finally {
      await first.stop();
    }
    const again = await launched({ center: NEEDS_YOU, home });
    try {
      expect(readScale(base, await again.see()), 'a replica launched again in the same home starts at the last value, 130%').toBeCloseTo(1.3, 2);
    } finally {
      await again.stop();
    }
  }, 60 * MINUTES);
});
