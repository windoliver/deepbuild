import { describe, expect, it } from 'vitest';
import {
  AC, CHILD, FLICKS, LAB, LOGIC, REMAP, TIMEOUT, at, childOf, docId, dropDoc, evalCall, failsFirstNaming, issueCodes, logicItem, logicRemap, none,
  presentedFailures, putEvidence, refusalFailures, rulesProgram, runShow, scenario, showCall, useBin, useFolders, valuesOf,
  type JsonObject, type Planted, type Program, type Schedule,
} from './helpers.ts';

const RATES: Schedule = [[0, 0.5], [180, 0.25]];
const BAD: Schedule = [[60, 1.5], [90, -0.25], [120, Number.NaN], [150, Infinity]];
const READS = [0.5, 1, 1.5, 2, 2.5, 3, 4];
const CHILD_AT = new Map<number, number>([[0.5, 0.25], [1, 0.5], [1.5, 0.75], [2, 1], [2.5, 1.25], [3, 1.5], [4, 1.75]]);
const OUT_OF_RANGE = 'column.out_of_range';

const show = useBin('deep-show');
const folders = useFolders();

interface Read { s: number; child: number; raised: boolean }
function rangeRun(planted?: Planted): Read[] {
  const p = rulesProgram({ name: 'wild', rates: RATES, once: BAD });
  const ev = folders();
  putEvidence(ev, [p]);
  const doc = docId(71);
  const r = runShow(show(), scenario(ev, [doc], [showCall(doc, dropDoc(p, 5, 'A remap whose logic stores rates out of range')), ...READS.map((s) => evalCall(doc, at(s), [CHILD]))], planted), 'the stored rates out of range');
  none(presentedFailures(r[0]!, 'the stored rates out of range'), 'the document is presented');
  return READS.map((s, i) => ({ s, child: childOf(valuesOf(r[1 + i]!, `t = ${s} s`), `t = ${s} s`), raised: issueCodes(r[1 + i]!).includes(OUT_OF_RANGE) }));
}

function rangeFailures(reads: Read[]): string[] {
  const out: string[] = [];
  const stored = new Map(BAD.map(([k, v]) => [k / 60, [k, v] as const]));
  for (const r of reads) {
    const bad = stored.get(r.s);
    if (bad && !r.raised) out.push(`logic step ${bad[0]} (${r.s} s): it stored ${bad[1]}, and the frame raises no ${OUT_OF_RANGE}`);
    if (!bad && r.raised) out.push(`t = ${r.s} s: the frame raises ${OUT_OF_RANGE} with every rate in range`);
    const want = CHILD_AT.get(r.s)! * FLICKS;
    if (r.child !== want) out.push(`t = ${r.s} s: child time ${r.child} flicks, not ${want}, the last valid rate held over logic steps ${BAD.map(([k]) => k).join(', ')}`);
  }
  return out;
}

function remapDoc(p: Program, write: JsonObject, target: string): JsonObject {
  const doc = dropDoc(p, 2, 'A logic remap the check refuses');
  const items = doc['items'] as Record<string, JsonObject>;
  return { ...doc, items: { ...items, [LOGIC]: { ...items[LOGIC]!, ...logicItem(p, undefined, write) } }, time_remaps: { [REMAP]: logicRemap(target) } };
}

describe(`${AC[7]} a stored rate out of range is hidden and raises column.out_of_range while child time goes on at the last valid rate, and a malformed logic map is refused naming the remap`, () => {
  it(`${AC[7]} stored rates 1.5, −0.25, NaN and infinity each raise column.out_of_range at their step and are hidden, child time going on at 0.5 through them`, () => {
    none(rangeFailures(rangeRun()), 'the stored rates out of range');
  }, TIMEOUT);

  it(`${AC[7]} a logic map whose array is an i32 or an f64 of count 2, or whose target is a camera, is refused at check, naming the remap`, () => {
    const p = rulesProgram({ name: 'quarter', rates: [[0, 0.25]] });
    const ev = folders();
    putEvidence(ev, [p]);
    const cases: [string, JsonObject][] = [
      ['an i32 array', remapDoc(p, { type: 'i32', count: 1 }, LAB)],
      ['an f64 array of count 2', remapDoc(p, { type: 'f64', count: 2 }, LAB)],
      ['a target that is a camera', remapDoc(p, { type: 'f64', count: 1 }, 'cam')],
      ['an f64 array of count 1 on the world', remapDoc(p, { type: 'f64', count: 1 }, LAB)],
    ];
    const docs = cases.map((_, i) => docId(72 + i));
    const r = runShow(show(), scenario(ev, docs, cases.map(([, d], i) => showCall(docs[i]!, d))), 'the logic maps the check reads');
    none([
      ...cases.slice(0, 3).flatMap(([what], i) => refusalFailures(r[i]!, REMAP, what)),
      ...presentedFailures(r[3]!, cases[3]![0]),
    ], 'the logic maps at check');
  }, TIMEOUT);

  it(`${AC[7]} a planted remap that clamps 1.5 to 1 (remap_clamps_rate) plays on with no issue and fails, naming the step`, () => {
    const reads = rangeRun('remap_clamps_rate');
    expect(reads.find((r) => r.s === 1)!.raised, 'the planted remap plays on with no issue at the step that stored 1.5').toBe(false);
    failsFirstNaming(rangeFailures(reads), /^logic step 60 \(1 s\): it stored 1\.5/, 'the remap that clamps 1.5 to 1');
  }, TIMEOUT);
});
