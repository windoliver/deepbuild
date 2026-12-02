import { describe, expect, it } from 'vitest';
import { CSI, Driver, ESC, MIB, SEC, at, cellOf, gridOf, openCall, parserOf, terminalWorld, useOut, useShow } from './helpers.ts';

const show = useShow();
const out = useOut();
const T0 = 3 * SEC;
const ROWS = 10;
const SEMICOLONS = 10_000_000;
const LINKS = 100_000;
const ST = `${ESC}\\`;
const url = (i: number): string => `https://example.com/doc/${i}`;
const LINES = { at: T0, text: Array.from({ length: 100 }, (_, i) => `line ${String(i + 1).padStart(3, '0')}\r\n`).join('') };
const LONG_SEQUENCE = { at: T0 + SEC, text: `${CSI}${';'.repeat(SEMICOLONS)}mafter` };
const OVERWRITTEN_LINKS = { at: T0 + 2 * SEC, text: Array.from({ length: LINKS }, (_, i) => `${CSI}1;1H${ESC}]8;;${url(i)}${ST}L${ESC}]8;;${ST}`).join('') };
const LONG_TITLE = { at: T0 + 3 * SEC, text: `${ESC}]2;${'t'.repeat(MIB)}\u0007` };
const SCROLL_UP = { at: T0 + 5 * SEC, text: `${CSI}65535S` };

describe('AC5 the parser\'s buffers stay at their caps, the hyperlink map at the links on screen, and one scroll-up moves at most the screen', () => {
  it('AC5 after 10 MB of semicolons in one control sequence, 100,000 hyperlinks each overwritten and a 1 MB title, the buffers peaked at 32 parameters, 4 KB and 64 KB with the excess counted, and the map holds the one link on screen', () => {
    const d = new Driver(show(), terminalWorld(out(), { screen: 'T1' }));
    const t = T0 + 4 * SEC;
    const r = d.step([openCall(SEC, 'T1', { panel: 'screen', cols: 40, rows: ROWS, feed: [LINES, LONG_SEQUENCE, OVERWRITTEN_LINKS, LONG_TITLE] }), at('cells', t, { terminal: 'T1' }), at('cell', t, { terminal: 'T1', x: 0, y: 0 })], 'the long sequence, the links and the title');
    const g = gridOf(r[1], 'the grid');
    expect(g.text[ROWS - 1], 'the text after the long sequence is drawn').toBe('after');
    const links = Object.entries(g.links);
    expect(links.length, `the hyperlink map holds only the links on screen, 1 of the ${LINKS} written`).toBe(1);
    const cell = cellOf(r[2], 'cell (0, 0)');
    expect(cell.g, 'the cell every link was written on').toBe('L');
    expect(cell.link === null ? null : g.links[cell.link], 'its link is the last one written').toBe(url(LINKS - 1));
    const p = parserOf(r[1], 'the grid');
    expect([p.params.cap, p.control.cap, p.osc.cap], 'the caps: 32 parameters, 4 KB of a control sequence, 64 KB of an operating-system command').toEqual([32, 4096, 65_536]);
    expect(p.params.peak, 'the most parameters held').toBeLessThanOrEqual(32);
    expect(p.control.peak, 'the most bytes of a control sequence held').toBeLessThanOrEqual(4096);
    expect(p.osc.peak, 'the most bytes of an operating-system command held').toBeLessThanOrEqual(65_536);
    expect(p.control.dropped, 'the control sequence\'s bytes dropped and counted').toBeGreaterThanOrEqual(SEMICOLONS - 4096);
    expect(p.osc.dropped, 'the title\'s bytes dropped and counted').toBeGreaterThanOrEqual(MIB - 65_536);
    expect((g.title ?? '').length, 'the title kept is within the cap').toBeLessThanOrEqual(65_536);
  }, 1_800_000);

  it('AC5 a scroll-up of 65,535 lines moves at most the screen\'s rows into the scrollback, and the rows already there stay', () => {
    const d = new Driver(show(), terminalWorld(out(), { screen: 'T1' }));
    const r = d.step([openCall(SEC, 'T1', { panel: 'screen', cols: 40, rows: ROWS, feed: [LINES, SCROLL_UP] }), at('cells', T0 + SEC, { terminal: 'T1' }), at('cells', T0 + 6 * SEC, { terminal: 'T1' })], 'the scroll-up');
    const before = gridOf(r[1], 'before'), after = gridOf(r[2], 'after');
    expect(before.history, '100 lines on 10 rows leave 91 in the scrollback').toBe(91);
    expect(after.text.every((l) => l === ''), 'the screen is blank after the scroll').toBe(true);
    const moved = after.history - before.history;
    expect(moved >= 0 && moved <= ROWS, `the scroll-up moved ${moved} rows into the scrollback (from ${before.history} to ${after.history}); at most the screen's ${ROWS} may move, and none already there may leave`).toBe(true);
  });
});
