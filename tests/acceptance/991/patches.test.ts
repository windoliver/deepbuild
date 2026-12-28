import { describe, expect, it } from 'vitest';
import { CSI, Driver, MS, SEC, applyPatch, at, gridOf, openCall, patchBytes, terminalWorld, updatesWithPatches, useOut, useShow } from './helpers.ts';

const show = useShow();
const out = useOut();
const T0 = 3 * SEC;
const COLS = 120;
const ROWS = 42;
const REGION = 40;
const N = 200;
const LIMIT = 1024;

const lineText = (k: number): string => `[00:00:${String(Math.floor(k / 100)).padStart(2, '0')}.${String((k % 100) * 10).padStart(3, '0')}] INFO  request ${String(k).padStart(5, '0')} `.padEnd(COLS, 'abcdefghij');
const lineBytes = (k: number): string => { const t = lineText(k); return `\r\n${CSI}32m${t.slice(0, 14)}${CSI}0m ${CSI}36m${t.slice(15, 19)}${CSI}0m${t.slice(19)}`; };
const SETUP = { at: T0, text: `${CSI}2J${CSI}Hheader${CSI}${ROWS};1Hfooter${CSI}2;${REGION + 1}r${CSI}${REGION + 1};1H` };
const FEED = [SETUP, ...Array.from({ length: N }, (_, k) => ({ at: T0 + (k + 1) * 10 * MS, text: lineBytes(k + 1) }))];

describe('AC6 a line printed every 10 ms in a scroll region of 40 rows is sent as one new row and one scroll', () => {
  it('AC6 each update\'s patch holds one scroll of the region by one row and the one new row, under 1 KB at 120 columns, and the patches in order rebuild the screen; an update that sends more fails, naming the bytes per update', () => {
    const d = new Driver(show(), terminalWorld(out(), { screen: 'T1' }));
    const end = T0 + (N + 1) * 10 * MS + SEC;
    const r = d.step([openCall(SEC, 'T1', { panel: 'screen', cols: COLS, rows: ROWS, feed: FEED }), at('updates', end, { terminal: 'T1', patches: true }), at('cells', end, { terminal: 'T1' })], 'a line every 10 ms in a region of 40 rows');
    const updates = updatesWithPatches(r[1], 'updates');
    const grid = gridOf(r[2], 'the grid');
    expect(updates.length, 'one update for the setup and one for each line').toBe(N + 1);
    const f: string[] = [];
    updates.slice(1).forEach((u, i) => {
      const name = `update ${i + 2} (revision ${u.revision})`;
      if (!u.patch) {
        const least = (u.rows ?? ROWS) * COLS;
        f.push(`${name}: at least ${least} bytes per update (the reply carries no patch; it reports ${String(u.rows)} rows of ${COLS} columns), over ${LIMIT}`);
        return;
      }
      const bytes = patchBytes(u.patch);
      if (bytes >= LIMIT) f.push(`${name}: ${bytes} bytes per update, not under ${LIMIT}`);
      if (u.patch.scroll.length !== 1 || u.patch.scroll[0]!.top !== 1 || u.patch.scroll[0]!.bottom !== REGION || u.patch.scroll[0]!.n !== 1) f.push(`${name}: ${bytes} bytes per update, its scroll is ${JSON.stringify(u.patch.scroll)}, not one scroll of rows 1 to ${REGION} by 1`);
      if (u.patch.rows.length !== 1 || u.patch.rows[0]!.y !== REGION || u.patch.rows[0]!.text !== lineText(i + 1)) f.push(`${name}: ${bytes} bytes per update, its rows are ${JSON.stringify(u.patch.rows.map((x) => x.y))}, not the one new row ${REGION} holding line ${i + 1}`);
      if (u.rows !== 1) f.push(`${name}: ${bytes} bytes per update, it reports ${String(u.rows)} rows, not 1`);
    });
    expect(f.slice(0, 5), `every update is one new row and one scroll under ${LIMIT} bytes (${f.length} are not)`).toEqual([]);
    expect(grid.text, 'the screen ends on the header, the last 40 lines and the footer').toEqual(['header', ...Array.from({ length: REGION }, (_, i) => lineText(N - REGION + 1 + i)), 'footer']);
    let screen: string[] = Array.from({ length: ROWS }, () => '');
    for (const u of updates) screen = applyPatch(screen, u.patch!);
    expect(screen, 'the patches applied in order rebuild the screen the grid shows').toEqual(grid.text);
  }, 900_000);
});
