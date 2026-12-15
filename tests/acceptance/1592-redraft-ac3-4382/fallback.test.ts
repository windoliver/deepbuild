import { afterAll, describe, expect, it } from 'vitest';
import {
  AC, ENTRIES, MINUTES, NEEDS_YOU, PLANT, cleanup, explore, flat, runsOf, viewAt, viewsOf, type Entry, type Run, type SNode, type Seen,
} from '../1592/helpers.ts';

afterAll(cleanup, 60_000);

const MARK_SLOT_PT = 16;
const isEntry = (value: unknown): value is Entry => typeof value === 'string' && (ENTRIES as readonly string[]).includes(value);
const isSlotNode = (node: SNode): boolean => isEntry(node.value) && String(node.id ?? '').endsWith(':mark');
const middleOf = (b: readonly number[]): [number, number] => [b[0]! + b[2]! / 2, b[1]! + b[3]! / 2];
const holds = (b: readonly number[], [x, y]: [number, number]): boolean => x >= b[0]! && y >= b[1]! && x < b[0]! + b[2]! && y < b[1]! + b[3]!;
const areaOf = (b: readonly number[]): number => b[2]! * b[3]!;
const overlaps = (a: readonly number[], b: readonly number[]): boolean =>
  Math.min(a[0]! + a[2]!, b[0]! + b[2]!) > Math.max(a[0]!, b[0]!) && Math.min(a[1]! + a[3]!, b[1]! + b[3]!) > Math.max(a[1]!, b[1]!);

interface MarkPlace { entry: Entry; name: string; slot: readonly number[]; holder: readonly number[] }

function markPlacesOf(s: Seen): MarkPlace[] {
  const scale = s.snapshot.window.scale;
  const places: MarkPlace[] = [];
  const visit = (node: SNode): void => {
    if (isEntry(node.value)) {
      const name = node.id ?? node.name ?? node.role;
      if (isSlotNode(node)) places.push({ entry: node.value, name, slot: node.bounds, holder: node.bounds });
      else if (!flat(node).slice(1).some(isSlotNode)) {
        places.push({ entry: node.value, name, slot: [node.bounds[0]!, node.bounds[1]!, MARK_SLOT_PT * scale, node.bounds[3]!], holder: node.bounds });
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(s.snapshot.tree);
  return places;
}

function describeRun(r: Run): string {
  return `${JSON.stringify(r.text)} in ${r.face === '' ? 'a font no text asked for' : `the face ${JSON.stringify(r.face)}`}`;
}

function markTextFailures(seen: readonly Seen[]): { failures: string[]; entries: Entry[] } {
  const failures = new Set<string>();
  const entries = new Set<Entry>();
  for (const s of seen) {
    const runs = runsOf(s.snapshot);
    const views = viewsOf(s.snapshot);
    if (typeof runs === 'string' || typeof views === 'string') { failures.add(`${s.page}: ${typeof runs === 'string' ? runs : views}`); continue; }
    const places = markPlacesOf(s);
    for (const p of places) entries.add(p.entry);
    const viewOf = (b: readonly number[]): string => viewAt(views, middleOf(b))?.name ?? `${s.page} (outside every view)`;
    const holders = flat(s.snapshot.tree).filter((n) => isEntry(n.value));
    for (const r of runs) {
      const at = middleOf(r.bounds);
      for (const p of places.filter((place) => holds(place.holder, at) && overlaps(place.slot, r.bounds))) {
        failures.add(`${viewOf(p.slot)}: the ${p.entry} mark ${JSON.stringify(p.name)} is set as text, ${describeRun(r)}, not drawn: a font glyph (${s.page})`);
      }
      if (r.face !== '') continue;
      const holder = holders.filter((n) => holds(n.bounds, at)).sort((a, b) => areaOf(a.bounds) - areaOf(b.bounds))[0];
      if (holder) failures.add(`${viewOf(r.bounds)}: the ${String(holder.value)} mark ${JSON.stringify(holder.id ?? holder.name)} draws ${JSON.stringify(r.text)} from a font no text asked for: font fallback (${s.page})`);
    }
  }
  return { failures: [...failures], entries: [...entries] };
}

const caughtWith = (failures: readonly string[], ...words: string[]): boolean => failures.some((f) => words.every((w) => f.includes(w)));

describe('#1592 AC3 redraft for #4382: a status mark is drawn, never set in a font', () => {
  it(`${AC.fallback}: a status mark draws with no font fallback; a planted glyph fails`, async () => {
    const { failures, entries } = markTextFailures(await explore({ hover: true }));
    expect.soft(failures, 'every status mark on the shipped pages and the card, at rest and under the pointer, draws no text in its slot and no fallback text').toEqual([]);
    expect.soft(ENTRIES.filter((e) => !entries.includes(e)), 'the entries no node on the shipped pages holds a mark for').toEqual([]);
    const planted = markTextFailures(await explore({ plant: PLANT.fontGlyph, only: [NEEDS_YOU] })).failures;
    expect(caughtWith(planted, 'set as text', 'font glyph'), `the planted marks set as the look's glyphs in the chrome's face weren't caught: ${JSON.stringify(planted)}`).toBe(true);
    expect(ENTRIES.filter((e) => !caughtWith(planted, `the ${e} mark`, 'font glyph')), `the planted marks on ${NEEDS_YOU} not caught, by entry`).toEqual([]);
  }, 120 * MINUTES);
});
