import { describe, expect, it } from 'vitest';
import {
  AC, DEVICES, LIST_BOX, REFERENCE, ROW_HEIGHT, SLOTS, TIMEOUT, answerOf, fixtureHub, layerPhases, letterboxed, passed, runJourneys, slot,
} from './helpers.ts';

const WHOLE_ROWS = LIST_BOX[3]! / ROW_HEIGHT;
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1;
const inside = (b: number[], outer: number[]): boolean =>
  b[0]! >= outer[0]! - 1 && b[1]! >= outer[1]! - 1 && b[0]! + b[2]! <= outer[0]! + outer[2]! + 1 && b[1]! + b[3]! <= outer[1]! + outer[3]! + 1;

describe('upstream ScrollContainer "Default behavior"', () => {
  it(`${AC[2]} the inventory list starts at offset 0: the rows whole inside its box have their row's box there and every row past it has none`, async () => {
    const { result, plays } = await runJourneys(await fixtureHub(), ['layout']);
    passed(result, 'the layout journey on the inventory fixture shell');
    const boxes = answerOf(plays, 'layout', 'keys').boxes['inventory'];
    expect(boxes, 'the layout journey answers the inventory screen\'s controls').toBeDefined();
    const list = letterboxed(LIST_BOX, REFERENCE);
    const rows = Array.from({ length: SLOTS }, (_, k) => {
      const b = boxes![slot(k)];
      const row = letterboxed([LIST_BOX[0]!, LIST_BOX[1]! + k * ROW_HEIGHT, LIST_BOX[2]!, ROW_HEIGHT], REFERENCE);
      return { slot: slot(k), box: b === undefined ? 'missing' : b === null ? 'none' : inside(b, list) && near(b[1]!, row[1]!) && near(b[3]!, row[3]!) ? 'its row, inside the list' : `elsewhere ${JSON.stringify(b)}` };
    });
    expect(rows).toEqual(Array.from({ length: SLOTS }, (_, k) => ({ slot: slot(k), box: k < WHOLE_ROWS ? 'its row, inside the list' : 'none' })));
  }, TIMEOUT);
});

describe('upstream ScrollContainer "ensure_control_visible and follow_focus"', () => {
  it(`${AC[1]} slot 37, out of the list's view, is reached and activated with keys, a pad and touches alone, opening Item Inspect from it on one end hash`, async () => {
    const { result, plays } = await runJourneys(await fixtureHub(), ['layout', 'moves'], [{ activate: 'hud_button' }, { activate: 'inventory_button' }, { activate: slot(37) }]);
    passed(result, 'the layout and moves journeys to slot 37');
    expect(answerOf(plays, 'layout', 'keys').boxes['inventory']?.[slot(37)], 'slot 37 has no box at the list\'s starting offset, so a tap meets it only once scrolled into view').toBeNull();
    const ends = DEVICES.map((device) => {
      const rows = answerOf(plays, 'moves', device).rows;
      const opened = rows.findIndex((r) => r.screen === 'inspect');
      const last = rows.at(-1)!;
      return {
        device,
        focusBeforeInspect: device === 'touch' ? 'touch moves no focus' : rows[opened - 1]?.focus ?? null,
        phases: layerPhases(rows.slice(rows.findIndex((r) => r.screen === 'hud'))),
        end: { screen: last.screen, layers: last.layers, focusStack: last.focusStack },
        hash: last.hash,
      };
    });
    expect(ends.map(({ hash: _h, ...e }) => e)).toEqual(DEVICES.map((device) => ({
      device,
      focusBeforeInspect: device === 'touch' ? 'touch moves no focus' : slot(37),
      phases: [['hud'], ['hud', 'inventory'], ['hud', 'inventory', 'inspect']],
      end: { screen: 'inspect', layers: ['hud', 'inventory', 'inspect'], focusStack: [{ screen: 'hud', control: 'inventory_button' }, { screen: 'inventory', control: slot(37) }] },
    })));
    expect(new Set(ends.map((e) => e.hash)).size, `one end hash across keys, pad and touch: ${ends.map((e) => `${e.device} ${e.hash}`).join(', ')}`).toBe(1);
  }, TIMEOUT);
});
