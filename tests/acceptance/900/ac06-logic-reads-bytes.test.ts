import { describe, expect, it } from 'vitest';
import { ECHO_WRITES, echoProgram, wordsToBytes } from '../542/programs.ts';
import { CHANG, CONTAINS_CHANG, ECHO, findDoc, type DocParts } from './fixtures.ts';
import {
  AC, DOC, FLICKS, STEP, TIMEOUT, Script, appendedOf, binOf, errorsOf, failsNaming, focusOf, logicStepsOf, none, prebuild, presented, putEvidence, rankFailures,
  rankedOf, rowsOf, runShow, scenario, show, useTemp, type JsonObject, type Planted,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const LOGIC_ARRAY = `${ECHO}.head`;
const STEPS = 60;

function echoParts(evidence: string, query?: string): DocParts {
  const program = echoProgram();
  putEvidence(evidence, program.bytes);
  const writes: JsonObject = Object.fromEntries(ECHO_WRITES.map(([name, type, count]) => [name, { type, count }]));
  return { logic: { sha: program.sha, writes, reads: ['q'] }, ...(query ? { match: { query } } : {}) };
}
const slotBytes = (text: string): Buffer => {
  const bytes = Buffer.from(text, 'utf8');
  const slot = Buffer.alloc(32);
  slot.writeUInt32LE(bytes.length, 0);
  bytes.copy(slot, 4);
  return slot;
};
const hex = (b: Buffer): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join(' ');

type Call = 'shown' | 'logic' | 'before' | 'at' | 'later' | 'soughtAt' | 'soughtBefore';
interface Typed { r: JsonObject[]; entryT: number; calls: Record<Call, number> }
function typeWithEcho(what: string): Typed {
  const ev = temp();
  const s = new Script();
  const shown = s.present(DOC(6), findDoc('echo', echoParts(ev)));
  const tab = s.key('Tab');
  s.text(CHANG);
  const enter = s.key('Enter');
  const logic = s.logic(DOC(6), STEPS);
  const r0 = runShow(binOf(), scenario(ev, [DOC(6)], s.calls), `${what}: typed`);
  presented(r0[shown]!, what);
  expect(focusOf(r0[tab]!, `${what}: after Tab`), `${what}: Tab focuses q`).toBe('q');
  const committed = appendedOf(r0[enter]!, `${what}: Enter`);
  expect(committed.map((e) => [e['control'], e['value']]), `${what}: Enter commits "chang"`).toEqual([['q', CHANG]]);
  const entryT = Number(committed[0]!['t']);
  const rows = { places: ['rank'] };
  const calls: Record<Call, number> = {
    shown, logic,
    before: s.eval(DOC(6), entryT - STEP, { rows, dataHash: true }),
    at: s.eval(DOC(6), entryT, { rows, dataHash: true }),
    later: s.eval(DOC(6), entryT + FLICKS, { rows, dataHash: true }),
    soughtAt: s.eval(DOC(6), entryT, { rows, dataHash: true }),
    soughtBefore: s.eval(DOC(6), entryT - STEP, { rows, dataHash: true }),
  };
  return { r: runShow(binOf(), scenario(ev, [DOC(6)], s.calls), what), entryT, calls };
}

function refusalFailures(planted?: Planted): string[] {
  const ev = temp();
  const s = new Script();
  const honest = s.present(DOC(61), findDoc('echo-honest', echoParts(ev)));
  const bad = s.present(DOC(62), findDoc('echo-logic-query', echoParts(ev, LOGIC_ARRAY)));
  const r = runShow(binOf(), scenario(ev, [DOC(61), DOC(62)], s.calls, planted ? { planted } : {}), 'AC6 the match reading q and the match reading a logic array');
  presented(r[honest]!, 'AC6 the match whose query is the text control q, beside the logic item reading it');
  if (r[bad]!['outcome'] === 'presented') return [`the match places, whose query names the logic array ${LOGIC_ARRAY}, is presented`];
  const naming = errorsOf(r[bad]!).filter((i) => {
    const text = JSON.stringify(i);
    const path = String(i['path'] ?? '');
    return (text.includes('"places"') || path.startsWith('items/places')) && (path.includes('query') || text.includes(LOGIC_ARRAY));
  });
  return naming.length ? [] : [`the refusal names neither the match places nor its query ${LOGIC_ARRAY}: ${show(r[bad]!['issues'])}`];
}

describe(`${AC[6]} a logic item reads the query's bytes while the match reads the input track`, () => {
  it(`${AC[6]} a logic item that also reads q gets "chang" as #542 gives it: u32 5, the bytes, zero bytes, at the step at or after the commit`, () => {
    const { r, entryT, calls } = typeWithEcho('AC6 the echo');
    const steps = logicStepsOf(r[calls.logic]!, 'AC6 the logic run');
    const reading = Math.ceil(entryT / STEP);
    const failures: string[] = [];
    for (const st of steps) {
      const len = st.arrays[`${ECHO}.len`]?.[0];
      const head = st.arrays[`${ECHO}.head`];
      if (st.step === reading) {
        if (len !== 5) failures.push(`step ${st.step} reads a length of ${show(len)}, not 5`);
        const got = Array.isArray(head) && head.every((w) => typeof w === 'number') ? wordsToBytes(head as number[]) : null;
        if (!got || !got.equals(slotBytes(CHANG))) failures.push(`step ${st.step} reads ${got ? hex(got) : show(head)}, not ${hex(slotBytes(CHANG))}`);
      } else if (len !== 0) failures.push(`step ${st.step} reads a length of ${show(len)}, where only step ${reading} reads the commit`);
    }
    if (!steps.some((st) => st.step === reading)) failures.push(`the logic run has no step ${reading}`);
    none(failures, 'AC6 the read region');
  }, TIMEOUT);

  it(`${AC[6]} the match reads the query from the input track at t, so a seek back gives what playing gave`, () => {
    const { r, calls } = typeWithEcho('AC6 the match beside the echo');
    presented(r[calls.shown]!, 'AC6 the echo fixture');
    const failures = rankFailures(rankedOf(r[calls.at]!, CHANG, 'AC6 at the entry'), CONTAINS_CHANG, 'AC6 at the entry\'s flick');
    const before = rowsOf(r[calls.before]!, 'places', 'AC6 a step before the entry');
    if (before.length) failures.push(`a step before the entry the set draws ${before.length} rows, where an empty query with empty: none draws none`);
    const same = (a: number, b: number, label: string): void => {
      const pa = [rowsOf(r[a]!, 'places', label), r[a]!['data_hash'] ?? null];
      const pb = [rowsOf(r[b]!, 'places', label), r[b]!['data_hash'] ?? null];
      if (show(pa, 100_000) !== show(pb, 100_000)) failures.push(`${label}: sought ${show(pb, 300)}, played ${show(pa, 300)}`);
    };
    same(calls.at, calls.soughtAt, 'the seek back to the entry');
    same(calls.before, calls.soughtBefore, 'the seek back to before the entry');
    none(failures, 'AC6 the match at t');
  }, TIMEOUT);

  it(`${AC[6]} a document whose match names a logic array as its query is refused at check, naming the match`, () => {
    none(refusalFailures(), 'AC6 the match with a logic array as its query');
  }, TIMEOUT);

  it(`${AC[6]} a planted check that lets a match's query name a logic array fails, naming the match`, () => {
    failsNaming(refusalFailures('match_query_through_logic'), [/places/, /echo\.head/], 'AC6 planted match_query_through_logic');
  }, TIMEOUT);
});
