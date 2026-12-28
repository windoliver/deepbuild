import { describe, expect, it } from 'vitest';
import { AC, DEVICES, TIMEOUT, answerOf, fixtureHub, layerPhases, passed, runJourneys, slot, type Row } from './helpers.ts';

const offTopLayer = (rows: Row[]): string[] => rows
  .filter((r) => r.layers.length > 1 && r.focus !== null && (r.focusScreen !== r.screen || r.focus === 'inventory_button' || r.focus === 'map_button'))
  .slice(0, 5)
  .map((r) => `step ${r.step}: top ${r.screen}, focus ${r.focus} on ${r.focusScreen}`);

describe('upstream TabContainer "tab operations": "set current tab" and "change current tab by changing visibility of children"', () => {
  it(`${AC[1]} while Inventory is open over the HUD only its layer takes focus and taps, and closing it hands the HUD its input back at the control that opened it`, async () => {
    const { result, plays } = await runJourneys(await fixtureHub(), ['moves'], [
      { activate: 'hud_button' }, { activate: 'inventory_button' }, { activate: slot(2) }, { back: true }, { back: true },
    ]);
    passed(result, 'the moves journey into Inventory and Item Inspect and back out');
    const runs = DEVICES.map((device) => {
      const rows = answerOf(plays, 'moves', device).rows;
      const fromHud = rows.slice(rows.findIndex((r) => r.screen === 'hud'));
      const last = rows.at(-1)!;
      return {
        device,
        focusOffTopLayer: offTopLayer(rows),
        firstFocusOnInventory: device === 'touch' ? 'touch moves no focus' : fromHud.find((r) => r.screen === 'inventory' && r.focus !== null)?.focus ?? null,
        phases: layerPhases(fromHud),
        end: { screen: last.screen, layers: last.layers, focusStack: last.focusStack, focus: last.focus, focusScreen: last.focusScreen },
        hash: last.hash,
      };
    });
    expect(runs.map(({ hash: _h, ...r }) => r)).toEqual(DEVICES.map((device) => ({
      device,
      focusOffTopLayer: [],
      firstFocusOnInventory: device === 'touch' ? 'touch moves no focus' : slot(0),
      phases: [['hud'], ['hud', 'inventory'], ['hud', 'inventory', 'inspect'], ['hud', 'inventory'], ['hud']],
      end: { screen: 'hud', layers: ['hud'], focusStack: [], focus: 'inventory_button', focusScreen: 'hud' },
    })));
    expect(new Set(runs.map((r) => r.hash)).size, `one end hash across keys, pad and touch: ${runs.map((r) => `${r.device} ${r.hash}`).join(', ')}`).toBe(1);
  }, TIMEOUT);
});
