import { describe, expect, it } from 'vitest';
import { claimId, claimOf, docId, reqId, rowOf, scenarioOf, verdict, type Row } from '../1938/helpers.ts';
import { TIMEOUT, assemble, deepShow, isObject, putEvidence, runShow, sha256, show, sub, useTemp, type JsonObject } from '../416/layouts/helpers.ts';
import { ASSETS_AT, MEMORY_MIB, PAGES, STATE_AT, WRITES_AT } from '../1805/programs.ts';
import { encode, type Graph } from './graph.ts';
import { AC, GRAPH_LAYOUT } from './helpers.ts';
import { SPEAKS, cutFromEnd, speak, type Take } from './speech.ts';

const temp = useTemp();
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made for the #6004 acceptance tests.' };
const VOICES = ['Samantha', 'Daniel'];
const LINES = ['The letter is for the miller.', 'Take the road past the old stone bridge.'];
const ITEM = 'tale', STEP = 1 / 60;
const silent = (): { sha: string; bytes: Buffer } => assemble('s6004_silent', `(module
  (memory (export "memory") ${PAGES} ${PAGES})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param i64))
  (func (export "step") (param i64)))`);

const hundredths = (seconds: number): number => Math.round(seconds * 100) / 100;
function voicedGraph(lengths: number[]): Graph {
  return {
    speakers: VOICES.map((_, i) => ({ name: 1 + i, voice: i })), values: [], starts: [0],
    nodes: [{ speaker: 0, line: 10, take: 0, length: lengths[0]!, next: 1 }, { speaker: 1, line: 11, take: 1, length: lengths[1]!, next: 2 }, { speaker: 0, line: 12, length: 1 }],
    barks: [], objectives: [], endings: [],
  };
}
function judge(takes: Take[], lengths: number[]): Row {
  const evidence = sub(temp(), `evidence-${sha256(takes[0]!.wav).slice(0, 8)}-${sha256(takes[1]!.wav).slice(0, 8)}`);
  const graph = encode(voicedGraph(lengths)), program = silent();
  for (const b of [graph, program.bytes, ...takes.map((t) => t.wav)]) putEvidence(evidence, b);
  const record = (r: JsonObject): string => putEvidence(evidence, Buffer.from(JSON.stringify(r)));
  const doc: JsonObject = {
    format: 1, profile: 'board', title: 'A told tale', description: 'Two voiced lines and an unvoiced one.', size: [640, 360], seed: 6004, locale: 'en', requires: { modules: { logic: '^1' } },
    data: { copy: { en: { lines: { 1: 'The elder', 2: 'The smith', 10: LINES[0]!, 11: LINES[1]!, 12: 'She waves.' } } } },
    assets: {
      graph: { sha256: sha256(graph), license: LICENSE, layout: GRAPH_LAYOUT },
      ...Object.fromEntries(takes.map((t, i) => [`take_${i}`, { sha256: sha256(t.wav), license: LICENSE, attached: [record(t.speech), record(t.transcript)] }])),
    },
    items: {
      [ITEM]: {
        id: ITEM, name: 'The tale', order: 'a0', kind: 'logic@1',
        params: {
          program: program.sha, step_rate: 60, writes: { told: { type: 'i32' } }, assets: [sha256(graph)], budget: { memory: MEMORY_MIB },
          story: { graphs: [{ asset: 0, state: STATE_AT }], copy: 'lines', voices: VOICES.map((voice) => ({ engine: SPEAKS, voice })), takes: takes.map((_, i) => `take_${i}`) },
        },
      },
    },
  };
  const claims = { [claimId(1)]: claimOf(docId(1), reqId(1), { kind: 'story.voices', item: ITEM }) };
  const [v] = runShow(deepShow(), scenarioOf(evidence, { [docId(1)]: doc }, claims, [verdict(claimId(1))]) as JsonObject);
  return rowOf(v!, reqId(1), 'the voiced tale');
}
const faults = (row: Row): JsonObject[] => row.issues.filter((i) => i.code === 'story.voices' && i.severity === 'error').map((i) => i.raw['actual']).filter(isObject);

describe(`${AC[7]} every voiced line is in its speaker's one voice, heard back, and as long as its node says`, () => {
  it(`${AC[7]} two lines each spoken in their speaker's voice pass story.voices`, async () => {
    const takes = [await speak(LINES[0]!, VOICES[0]!), await speak(LINES[1]!, VOICES[1]!)];
    const lengths = takes.map((t) => hundredths(t.seconds));
    expect(Math.max(...takes.map((t, i) => Math.abs(t.seconds - lengths[i]!))), 'each take is within one step of its node\'s length').toBeLessThan(STEP);
    const row = judge(takes, lengths);
    expect([row.result, faults(row)], `the tale's row: ${show(row.raw)}`).toEqual(['PASS', []]);
  }, TIMEOUT);

  it(`${AC[7]} a planted take made in another speaker's voice fails, naming the node and both voices`, async () => {
    const takes = [await speak(LINES[0]!, VOICES[0]!), await speak(LINES[1]!, VOICES[0]!)];
    const row = judge(takes, takes.map((t) => hundredths(t.seconds)));
    expect(row.result, `the tale's row: ${show(row.raw)}`).toBe('FAIL');
    expect(faults(row), 'the one fault').toEqual([{ graph: 0, node: 1, voice: VOICES[1], made: VOICES[0] }]);
  }, TIMEOUT);

  it(`${AC[7]} a take with 300 ms cut from its end fails, naming the node and both lengths`, async () => {
    const whole = await speak(LINES[0]!, VOICES[0]!), other = await speak(LINES[1]!, VOICES[1]!);
    const cut = await cutFromEnd(whole, 0.3);
    const lengths = [whole, other].map((t) => hundredths(t.seconds));
    const row = judge([cut, other], lengths);
    expect(row.result, `the tale's row: ${show(row.raw)}`).toBe('FAIL');
    const short = faults(row).find((f) => 'lasts' in f);
    expect([short?.['node'], short?.['length']], `the fault of length: ${show(short)}`).toEqual([0, lengths[0]]);
    expect(Number(short?.['lasts']), 'how long the cut take lasts').toBeCloseTo(cut.seconds, 3);
  }, TIMEOUT);
});
