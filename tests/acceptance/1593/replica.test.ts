import { afterAll, describe, expect, it } from 'vitest';
import { distance, parseColor } from '../1003/common.mjs';
import {
  Drive, NEEDS_YOU, RECORD, REFERENCE, ROW_OF, cleanup, driveBinaries, flat, readPng, runsOf, viewAt, viewsOf, type Pixels, type Snapshot,
} from '../1592/helpers.ts';
import { AC, ask, rolesIn } from './helpers.ts';

afterAll(cleanup, 60_000);
const T = 120 * 60_000;
const RING_PT = 2;
const ROW = /^(session|ask):[^\s:]+$/;
const LIST_ROW = /^(session|ask|project):[^\s:]+$/;
const PLANT_SHIFTS = 'focus-ring-takes-room';
const SAME_COLOR = 0.06;

interface Focused { before: Snapshot; after: Snapshot; row?: string; picture?: string }

const focusOf = (s: Snapshot): unknown => (s as Snapshot & { focus?: unknown }).focus;
const boundsOf = (s: Snapshot, id: string): number[] | undefined => flat(s.tree).find((n) => n.id === id)?.bounds;
const middle = (b: number[]): [number, number] => [b[0]! + b[2]! / 2, b[1]! + b[3]! / 2];
const viewName = (s: Snapshot, b: number[]): string => {
  const views = viewsOf(s);
  return typeof views === 'string' ? `(no views: ${views})` : (viewAt(views, middle(b))?.name ?? '(outside every view)');
};

async function launched(plant?: string): Promise<Drive> {
  const bins = await driveBinaries();
  const drive = await Drive.start(plant ? bins.plants : bins.plain, plant);
  await drive.must({ call: 'launch', launch: { from: 'fixture', fixture: RECORD, center: NEEDS_YOU, size: [REFERENCE.width, REFERENCE.height], theme: 'light' } });
  await drive.wait(500);
  return drive;
}

async function focusByKeyboard(plant?: string): Promise<Focused> {
  const drive = await launched(plant);
  try {
    const before = await drive.see();
    let after = before;
    for (const [keys, until] of [['f6', LIST_ROW], ['down', ROW]] as const) {
      for (let i = 0; i < 3 && !until.test(String(focusOf(after))); i++) {
        await drive.must({ call: 'act', act: { kind: 'press', keys } });
        await drive.wait(500);
        after = await drive.see();
      }
    }
    const row = String(focusOf(after));
    if (!ROW.test(row)) return { before, after };
    return { before, after, row, picture: await drive.screenshot() };
  } finally {
    await drive.stop();
  }
}

async function focusByPointer(row: string): Promise<Focused> {
  const drive = await launched();
  try {
    const before = await drive.see();
    await drive.must({ call: 'act', locator: { id: row }, act: { kind: 'click' } });
    await drive.wait(500);
    return { before, after: await drive.see(), row, picture: await drive.screenshot() };
  } finally {
    await drive.stop();
  }
}

function pixel(p: Pixels, x: number, y: number): number[] | undefined {
  if (x < 0 || y < 0 || x >= p.width || y >= p.height) return undefined;
  const at = (Math.round(y) * p.width + Math.round(x)) * 4;
  return [p.rgba[at]!, p.rgba[at + 1]!, p.rgba[at + 2]!];
}

function ringWidths(p: Pixels, b: number[], focus: string, scale: number): Record<string, number> {
  const ring = parseColor(focus)!;
  const [x, y, w, h] = b as [number, number, number, number];
  const [cx, cy] = [x + w / 2, y + h / 2];
  const reach = 4 * scale;
  const edges: Record<string, (k: number) => [number, number]> = {
    top: (k) => [cx, y + k],
    bottom: (k) => [cx, y + h - 1 - k],
    left: (k) => [x + k, cy],
    right: (k) => [x + w - 1 - k, cy],
  };
  const out: Record<string, number> = {};
  for (const [edge, at] of Object.entries(edges)) {
    const fill = pixel(p, ...at(6 * scale));
    const want = ring.a === 1 || !fill ? ring.rgb : ring.rgb.map((v: number, i: number) => Math.round(v * ring.a + fill[i]! * (1 - ring.a)));
    let count = 0;
    for (let k = -2; k < reach; k++) {
      const got = pixel(p, ...at(k));
      if (got && distance(got, want) < SAME_COLOR) count++;
    }
    out[edge] = count;
  }
  return out;
}

function movedFailures(before: Snapshot, after: Snapshot): string[] {
  const failures: string[] = [];
  const was = new Map(flat(before.tree).filter((n) => n.id).map((n) => [n.id!, n.bounds]));
  for (const n of flat(after.tree)) {
    const old = n.id ? was.get(n.id) : undefined;
    if (old && JSON.stringify(old) !== JSON.stringify(n.bounds)) failures.push(`${viewName(after, n.bounds)}: ${n.id} moved from [${old.join(', ')}] to [${n.bounds.join(', ')}] px when focus came`);
  }
  const [r0, r1] = [runsOf(before), runsOf(after)];
  if (typeof r0 === 'string' || typeof r1 === 'string') return [...failures, `the snapshot's drawn strings can't be read: ${typeof r0 === 'string' ? r0 : r1}`];
  const seen = new Map<string, number>();
  const nth = (text: string, runs: typeof r0) => runs.filter((r) => r.text === text);
  for (const r of r1) {
    const i = seen.get(r.text) ?? 0;
    seen.set(r.text, i + 1);
    const old = nth(r.text, r0)[i];
    if (old && JSON.stringify(old.bounds) !== JSON.stringify(r.bounds)) failures.push(`${viewName(after, r.bounds)}: the string ${JSON.stringify(r.text)} moved from [${old.bounds.join(', ')}] to [${r.bounds.join(', ')}] px when focus came`);
  }
  return failures;
}

function ringFailures(f: Focused, focus: string, wantPt: number, how: string): string[] {
  if (!f.row || !f.picture) return [`${how}: the keyboard never reached a row of the list (focus is ${JSON.stringify(focusOf(f.after))})`];
  const b = boundsOf(f.after, f.row);
  if (!b) return [`${how}: the snapshot has no node ${f.row}`];
  const scale = f.after.window.scale;
  const widths = ringWidths(readPng(f.picture), b, focus, scale);
  const want = wantPt * scale;
  const off = Object.entries(widths).filter(([, n]) => (want === 0 ? n !== 0 : Math.abs(n - want) > 1));
  return off.length ? [`${how}: ${viewName(f.after, b)}: the row ${f.row} draws its focus ring ${off.map(([e, n]) => `${n / scale} pt on its ${e} edge`).join(', ')}, not ${wantPt} pt`] : [];
}

describe('#1593 the focus ring in the replica', () => {
  it(`${AC.ring}: focus by keyboard shows a 2 pt ring inside the row and moves nothing by 0 px; focus by pointer shows none`, async () => {
    const focus = rolesIn(ask({ look: 'clean' }), 'light').focus ?? expect.fail('the shipped clean look gives no light focus role');
    const keyboard = await focusByKeyboard();
    const failures = [...ringFailures(keyboard, focus, RING_PT, 'focus by keyboard'), ...movedFailures(keyboard.before, keyboard.after)];
    failures.push(...ringFailures(await focusByPointer(ROW_OF.pass), focus, 0, 'focus by pointer'));
    expect(failures, 'the focused row\'s ring, read from the replica\'s picture, and every node and string before and after focus').toEqual([]);
  }, T);

  it(`${AC.ring}: a planted ring that takes room fails, naming the view whose content it shifts`, async () => {
    const clean = await focusByKeyboard();
    expect.soft(movedFailures(clean.before, clean.after), 'focus by keyboard in the clean build').toEqual([]);
    const planted = await focusByKeyboard(PLANT_SHIFTS);
    const b = planted.row ? boundsOf(planted.after, planted.row) : undefined;
    if (!b) expect.fail(`the planted build's keyboard never reached a row of the list (focus is ${JSON.stringify(focusOf(planted.after))})`);
    const view = viewName(planted.after, b);
    const failures = movedFailures(planted.before, planted.after);
    expect(failures.some((f) => f.startsWith(`${view}: `)), `the planted ring that takes room wasn't caught naming ${view}: ${JSON.stringify(failures).slice(0, 800)}`).toBe(true);
  }, T);
});
