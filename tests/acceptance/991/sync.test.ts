import { describe, expect, it } from 'vitest';
import { CSI, Driver, MS, SEC, SYNC_OFF, SYNC_ON, at, gridOf, openCall, terminalWorld, useOut, useShow } from './helpers.ts';

const show = useShow();
const out = useOut();
const ROWS = 12;
const T0 = 3 * SEC;
const T1 = T0 + SEC;
const PAUSE = 500 * MS;
const PLANTED = 'cells_draws_mid_update';

const rowText = (frame: string, r: number): string => `${frame} row ${String(r + 1).padStart(2, '0')}`;
const frame = (name: string): string[] => Array.from({ length: ROWS }, (_, r) => rowText(name, r));
const draw = (name: string, from: number, to: number): string => Array.from({ length: to - from }, (_, i) => `${CSI}${from + i + 1};1H${rowText(name, from + i)}${CSI}K`).join('');
const A = frame('A');
const B = frame('B');
const HALF = [...B.slice(0, ROWS / 2), ...A.slice(ROWS / 2)];
const FIRST = { at: T0, text: `${CSI}H${CSI}2J${draw('A', 0, ROWS)}` };
const OPENED_HALF = { at: T1, text: `${SYNC_ON}${draw('B', 0, ROWS / 2)}` };
const CLOSED_WHOLE = { at: T1 + PAUSE, text: `${draw('B', ROWS / 2, ROWS)}${SYNC_OFF}` };

function shownAt(times: number[], feed: { at: number; text: string }[], planted?: string): string[][] {
  const d = new Driver(show(), terminalWorld(out(), { screen: 'T1' }, planted));
  const r = d.step([openCall(SEC, 'T1', { panel: 'screen', cols: 40, rows: ROWS, feed }), ...times.map((t) => at('cells', t, { terminal: 'T1' }))], `a synchronized update${planted ? ` (planted ${planted})` : ''}`);
  return r.slice(1).map((reply, i) => gridOf(reply, `the grid at ${((times[i]! - T1) / MS).toFixed(0)} ms into the update`).text);
}

function pauseProblems(planted?: string): string[] {
  const during = [1, 100, 250, 400, 499].map((n) => T1 + n * MS);
  const shown = shownAt([T1 - MS, ...during, T1 + PAUSE + 50 * MS], [FIRST, OPENED_HALF, CLOSED_WHOLE], planted);
  const f: string[] = [];
  const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((l, i) => l === b[i]);
  if (!same(shown[0]!, A)) f.push(`before the update the grid is not the previous frame: ${JSON.stringify(shown[0]!.slice(0, 2))}`);
  during.forEach((t, i) => {
    const s = shown[i + 1]!;
    const into = ((t - T1) / MS).toFixed(0);
    if (same(s, HALF)) f.push(`${into} ms into the update the grid shows the half frame: row 0 is ${JSON.stringify(s[0])} and row ${ROWS / 2} is ${JSON.stringify(s[ROWS / 2])}`);
    else if (!same(s, A)) f.push(`${into} ms into the update the grid is neither frame: ${JSON.stringify(s)}`);
  });
  const after = shown[shown.length - 1]!;
  if (!same(after, B)) f.push(`after the update closed the grid is not the new frame whole: ${JSON.stringify(after)}`);
  return f;
}

describe('AC4 a synchronized update shows the previous frame until it is whole', () => {
  it('AC4 a program opens a synchronized update, draws half a frame and pauses 500 ms: the previous frame shows throughout, then the new one whole; a planted emulator that draws mid-update shows the half frame and fails', () => {
    expect(pauseProblems(), 'what the grid shows before, during and after the update').toEqual([]);
    const twin = pauseProblems(PLANTED);
    expect(twin.some((m) => /shows the half frame/.test(m)), `the planted ${PLANTED} fails on the half frame: ${JSON.stringify(twin.slice(0, 2))}`).toBe(true);
  });

  it('AC4 an update held open over 1 s is closed: the previous frame shows up to 1 s, and what was drawn shows after it', () => {
    const [early, late, closed, later] = shownAt([T1 + 500 * MS, T1 + 990 * MS, T1 + 1100 * MS, T1 + 3 * SEC], [FIRST, OPENED_HALF]);
    expect(early, '500 ms into an update still open').toEqual(A);
    expect(late, '990 ms into an update still open').toEqual(A);
    expect(closed, '1.1 s after it opened, the update is closed and its cells show').toEqual(HALF);
    expect(later, 'and they stay').toEqual(HALF);
  });
});
