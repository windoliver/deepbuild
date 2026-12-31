import { describe, expect, it } from 'vitest';
import { STEP, TIMEOUT, brief, readEntries, rowsOf, stepOf, useDeepShow, useScratch, yardDocument, type JsonObject, type Loaded } from './helpers.ts';

const bin = useDeepShow();
const scratch = useScratch();

const CONTROL = 'gas';
const INPUT = 'throttle';
const FORCE = 'push';

const gasDocument = (): JsonObject => yardDocument(
  { [CONTROL]: { kind: 'slider', class: 'document', label: 'Gas', role: 'slider', range: [0, 10], default: 0 } },
  FORCE, INPUT,
  { kind: 'set', targets: [FORCE], path: 'strength', value: 0, on: { control: CONTROL, each: 'entry' }, data: { value: CONTROL } },
);

const STAMP = 30;

describe('#6519.52791be3: two equal entries at one step on an input that is not change-only each read their own input row', () => {
  it('#6519.52791be3 both entries of one step with the same value read a row of the input they derive', () => {
    const entries: Loaded[] = [5, 5].map((value, i) => ({ t: STAMP * STEP - (2 - i) * 1000, control: CONTROL, value }));
    expect(entries.map((e) => stepOf(e.t)), `both entries are stamped at step ${STAMP}`).toEqual([STAMP, STAMP]);
    const replies = readEntries(bin(), scratch(), gasDocument(), entries, [{ step: STAMP, seq: 0 }, { step: STAMP, seq: 1 }], 'gas at 5 twice in one step');
    const missing = replies.flatMap((reply, seq) => {
      const rows = rowsOf(reply, INPUT).filter((r) => r['target'] === FORCE);
      return rows.length === 1 ? [] : [`the entry {step ${STAMP}, seq ${seq}} reads ${rows.length} rows of ${INPUT} on ${FORCE}, dropped ${String(reply['dropped'])}, why ${brief(reply['why'], 200)}: ${brief(reply['inputs'], 400)}`];
    });
    expect(missing, 'each equal entry reads its own input row').toEqual([]);
  }, TIMEOUT);
});
