import { describe, expect, it } from 'vitest';
import {
  AC, CONTROL, OPTIONS, PROVE_PICK, PROVE_RIGHT, PROVE_STORES, TIMEOUT, entryOf, evalAt, lesson, onPiece, replaced, secs, textsOf, track, useFolders, useShow, valuesOf,
  type JsonObject,
} from './helpers.ts';

const ID = AC[8];
const bin = useShow();
const folder = useFolders();
const SAYS: Record<(typeof OPTIONS)[number], RegExp> = { used: /used up/i, thermal: /thermal/i, gravitational: /gravitational/i };
const LATE = secs(120);

interface Proved { pick: string; right: number; stores: number[] }
function proved(planted?: string): Record<string, Proved> {
  const piece = lesson();
  const list = track();
  const choice = entryOf(list, CONTROL.predict, 'thermal');
  const tracks = OPTIONS.map((o) => replaced(list, choice, o));
  const live: JsonObject = { call: 'input', panel: 'p1', event: { type: 'control', control: CONTROL.predict, value: 'used' } };
  const r = onPiece(bin(), folder(), piece, [live, ...tracks.map((t) => evalAt(LATE, { paths: [PROVE_RIGHT, ...PROVE_STORES], texts: true, track: t }))], 'the prove card on each pick', planted);
  return Object.fromEntries(OPTIONS.map((o, i) => {
    const what = `the prove card with ${o} picked on the track`;
    const v = valuesOf(r[i + 1], what);
    return [o, { pick: textsOf(r[i + 1], what)[PROVE_PICK] ?? '', right: Number(v[PROVE_RIGHT]), stores: PROVE_STORES.map((p) => Number(v[p])) }];
  }));
}
function proveFailures(p: Record<string, Proved>): string[] {
  const f: string[] = [];
  for (const o of OPTIONS) {
    if (!SAYS[o].test(p[o]!.pick)) f.push(`with ${o} picked on the track, ${PROVE_PICK} shows "${p[o]!.pick}", not the ${o} option`);
    if (p[o]!.right !== (o === 'thermal' ? 1 : 0)) f.push(`with ${o} picked, ${PROVE_RIGHT} is ${p[o]!.right}`);
    if (JSON.stringify(p[o]!.stores) !== JSON.stringify(p['thermal']!.stores)) f.push(`with ${o} picked, the stores read ${JSON.stringify(p[o]!.stores)}, not ${JSON.stringify(p['thermal']!.stores)}`);
  }
  return f;
}

describe(`${ID} the prove card shows the pick on the input track and marks only thermal right`, () => {
  it(`${ID} replayed with each of the three options picked, the card shows that option, marks thermal right and the other two wrong, with the same measured stores`, () => {
    expect(proveFailures(proved()), 'the prove card on each replay').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted prove card that reads the current choice instead of the track fails`, () => {
    expect(proveFailures(proved('prove_reads_current_choice')).length, 'the planted card reading the current choice fails').toBeGreaterThan(0);
  }, TIMEOUT);
});
