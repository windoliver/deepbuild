import { describe, expect, it } from 'vitest';
import {
  AC, DOC, Script, binOf, cameraOf, fieldsOf, figure, item, once, play, prebuild, toPanel, uiFocusOf, uiOf, useTemp,
  type JsonObject, type Pt,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const PAGE: Pt = [480, 360];
const SCROLL = 'ui.scroll@1';
const scroll = (id: string, order: string, box: number[], rows: JsonObject, extra: JsonObject = {}): JsonObject => item(id, SCROLL, order, { box, rows, ...extra });
const read = (reply: JsonObject, id: string, keys: string[], what: string): JsonObject => fieldsOf(uiOf(reply, id, SCROLL, what), keys);
const camera = once(() => cameraOf(binOf(), temp(), PAGE, 'the scroll page'));

function run(document: JsonObject, drive: (s: Script) => void, what: string): { r: JsonObject[]; s: Script } {
  const s = new Script();
  s.show(DOC(1), document);
  drive(s);
  return { r: play(binOf(), temp(), s, [{ doc: DOC(1), size: PAGE }], what), s };
}

describe('upstream ScrollContainer "Default behavior"', () => {
  it(`${AC[1]} a scroll with no modes given starts at offset 0 with no focus, hides its bars when the content fits and shows them when it does not`, () => {
    const doc = figure('defaults', PAGE, [
      scroll('fits', 'b1', [20, 20, 100, 100], { count: 1, height: 20, width: 20 }),
      scroll('overflows', 'b2', [140, 20, 100, 100], { count: 10, height: 20, width: 300 }),
    ]);
    let at = 0;
    const { r } = run(doc, (s) => { at = s.scope(); }, 'Default behavior');
    const keys = ['offset', 'max', 'focus', 'drawn', 'bars'];
    expect({
      ui_focus: uiFocusOf(r[at]!, 'the scope'),
      fits: read(r[at]!, 'fits', keys, 'the scope'),
      overflows: read(r[at]!, 'overflows', keys, 'the scope'),
    }).toEqual({
      ui_focus: null,
      fits: { offset: [0, 0], max: [0, 0], focus: null, drawn: [0, 0], bars: { h: false, v: false } },
      overflows: { offset: [0, 0], max: [200, 100], focus: null, drawn: [0, 4], bars: { h: true, v: true } },
    });
  });
});

describe('upstream ScrollContainer "Scroll modes"', () => {
  it(`${AC[1]} auto shows a bar only when the content overflows, show always shows it, off never does and never scrolls when focus goes past the viewport`, () => {
    const rows = { count: 5, height: 20, width: 100 };
    const modes = (m: string): JsonObject => ({ h_mode: m, v_mode: m });
    const doc = figure('modes', PAGE, [
      scroll('auto_50', 'b1', [20, 20, 50, 50], rows, modes('auto')),
      scroll('auto_150', 'b2', [80, 20, 150, 150], rows, modes('auto')),
      scroll('off_50', 'b3', [240, 20, 50, 50], rows, modes('off')),
      scroll('off_150', 'b4', [300, 20, 150, 150], rows, modes('off')),
      scroll('show_50', 'b5', [20, 180, 50, 50], rows, modes('show')),
      scroll('show_150', 'b6', [80, 180, 150, 150], rows, modes('show')),
    ]);
    const steps: [string, string][] = [['ArrowDown', 'auto_50'], ['End', 'auto_50'], ['Tab', 'auto_150'], ['Tab', 'off_50'], ['End', 'off_50']];
    let at = 0;
    const keyAt: number[] = [];
    const { r } = run(doc, (s) => { at = s.scope(); for (const [k] of steps) keyAt.push(s.key(k)); }, 'Scroll modes');
    const ids = ['auto_50', 'auto_150', 'off_50', 'off_150', 'show_50', 'show_150'];
    const actual = {
      shown: Object.fromEntries(ids.map((id) => [id, read(r[at]!, id, ['offset', 'max', 'bars'], 'the scope')])),
      keys: steps.map(([k, id], i) => ({ key: k, ui_focus: uiFocusOf(r[keyAt[i]!]!, k), [id]: read(r[keyAt[i]!]!, id, ['focus', 'offset'], k) })),
    };
    const none = { h: false, v: false };
    const both = { h: true, v: true };
    expect(actual).toEqual({
      shown: {
        auto_50: { offset: [0, 0], max: [50, 50], bars: both },
        auto_150: { offset: [0, 0], max: [0, 0], bars: none },
        off_50: { offset: [0, 0], max: [0, 0], bars: none },
        off_150: { offset: [0, 0], max: [0, 0], bars: none },
        show_50: { offset: [0, 0], max: [50, 50], bars: both },
        show_150: { offset: [0, 0], max: [0, 0], bars: both },
      },
      keys: [
        { key: 'ArrowDown', ui_focus: 'auto_50', auto_50: { focus: 0, offset: [0, 0] } },
        { key: 'End', ui_focus: 'auto_50', auto_50: { focus: 4, offset: [0, 50] } },
        { key: 'Tab', ui_focus: 'auto_150', auto_150: { focus: 0, offset: [0, 0] } },
        { key: 'Tab', ui_focus: 'off_50', off_50: { focus: 0, offset: [0, 0] } },
        { key: 'End', ui_focus: 'off_50', off_50: { focus: 4, offset: [0, 0] } },
      ],
    });
  });
});

describe('upstream ScrollContainer "Scroll values and property setters"', () => {
  it(`${AC[1]} the wheel sets the offset it is given and clamps it to [0, max] on each axis`, () => {
    const doc = figure('values', PAGE, [scroll('list', 'b1', [40, 40, 100, 100], { count: 15, height: 20, width: 300 })]);
    const p = toPanel(camera(), [90, 90]);
    const deltas: Pt[] = [[25, 35], [1000, 1000], [-5000, -5000]];
    const at: number[] = [];
    const { r } = run(doc, (s) => { for (const d of deltas) at.push(s.wheel(p, d)); }, 'Scroll values');
    expect(deltas.map((d, i) => ({ delta: d, ...read(r[at[i]!]!, 'list', ['offset', 'max', 'drawn'], `the wheel by ${d}`) }))).toEqual([
      { delta: [25, 35], offset: [25, 35], max: [200, 200], drawn: [1, 6] },
      { delta: [1000, 1000], offset: [200, 200], max: [200, 200], drawn: [10, 14] },
      { delta: [-5000, -5000], offset: [0, 0], max: [200, 200], drawn: [0, 4] },
    ]);
  });
});

describe('upstream ScrollContainer "ensure_control_visible and follow_focus"', () => {
  const list = (follow?: boolean): JsonObject => figure('follow', PAGE, [
    scroll('list', 'b1', [20, 20, 200, 240], { count: 10_000 }, follow === undefined ? {} : { follow_focus: follow }),
  ]);
  const keys = ['focus', 'offset', 'drawn'];

  it(`${AC[1]} focusing off-screen row 50 of 10,000 by the keyboard and by the d-pad scrolls it whole into view`, () => {
    const at: Record<string, number> = {};
    const { r } = run(list(), (s) => {
      at['enter'] = s.key('ArrowDown');
      for (let i = 0; i < 5; i++) at['pages'] = s.key('PageDown');
      at['home'] = s.key('Home');
      for (let i = 0; i < 50; i++) at['pad'] = s.pad('down');
    }, 'follow_focus by keys and pad');
    expect(Object.fromEntries(Object.entries(at).map(([k, i]) => [k, { ui_focus: uiFocusOf(r[i]!, k), ...read(r[i]!, 'list', keys, k) }]))).toEqual({
      enter: { ui_focus: 'list', focus: 0, offset: [0, 0], drawn: [0, 9] },
      pages: { ui_focus: 'list', focus: 50, offset: [0, 984], drawn: [41, 50] },
      home: { ui_focus: 'list', focus: 0, offset: [0, 0], drawn: [0, 9] },
      pad: { ui_focus: 'list', focus: 50, offset: [0, 984], drawn: [41, 50] },
    });
  });

  it(`${AC[1]} with follow_focus false, focusing row 50 leaves the offset where it was`, () => {
    let at = 0;
    const { r } = run(list(false), (s) => { s.key('ArrowDown'); for (let i = 0; i < 5; i++) at = s.key('PageDown'); }, 'follow_focus false');
    expect(read(r[at]!, 'list', keys, 'the fifth PageDown')).toEqual({ focus: 50, offset: [0, 0], drawn: [0, 9] });
  });
});
