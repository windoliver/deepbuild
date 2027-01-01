import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { openRecord, testStorage, type Connection, type RecordStore } from '@deepbuild/record';
import type { Unproven, Verdict } from '@deepbuild/verdicts';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { docResult, docSpec, withUnproven } from '../src/doc-checks.js';

const T = 1_760_013_451_123;
const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const DOC = '01JB1790D00000000000000041';
const CLAIM = 'claim:01K74FKZVK8Q2X5R7M3N9P4T62';
const AT = { rev: 2, hash: 'b'.repeat(64) };
const SPEC = docSpec({ kind: 'document.layout', doc: DOC, input: {} }, AT);

let record: RecordStore;
let made = 0;
beforeEach(async () => { made = 0; record = await openRecord({ path: 'record.db', now: () => T, storage: testStorage() }); await append('claim.made@3', CLAIM, {}); });
afterEach(() => record.close());

const nextId = (): string => `01K74FKZVK8Q2X5R7M3N9P5${String(made++).padStart(3, '0')}`;
async function append(name: string, subject: string, data: Record<string, JsonValue>): Promise<void> {
  const e = fixtures(name)[0] as { v: number; kind: string; data: Record<string, JsonValue> };
  await record.append(CORE, { v: e.v, id: name.startsWith('claim') ? CLAIM.slice('claim:'.length) : nextId(), kind: e.kind, ts: T + made, subject, data: { ...e.data, ...data } });
}
const reply = (pairs: readonly (readonly [string, string])[]) => ({
  result: 'PASS', requirements: [{ id: 'layout', result: 'PASS' }], key: { revisions: [{ doc: DOC, ...AT }] },
  unproven: pairs.map(([entry, input]) => ({ doc: DOC, entry, input })),
});
async function ran(check: string, findings: string[], of: { command: string; withheld: string[] }): Promise<string> {
  const run = `run:${nextId()}`;
  await append('run.started@3', run, { run, check, claim: CLAIM, command: of.command, withheld: of.withheld });
  await append('run.finished@5', run, { run, check, findings });
  return run;
}
const documentCheckRan = (pairs: readonly (readonly [string, string])[]): Promise<string> =>
  ran('layout', docResult(SPEC, reply(pairs)).evidence, { command: `document.layout doc:${DOC}@${AT.rev} ${AT.hash}`, withheld: ['spec'] });
const verdict = (counted: string[], more: Partial<Verdict> = {}): Verdict =>
  ({ claim: CLAIM, outcome: 'PASS', checks: counted.length ? [{ counted }] : [], requirements: [], ...more }) as unknown as Verdict;
const file = (entry: string, input: string): Unproven => ({ doc: `doc:${DOC}`, entry, input });
const named = async (v: Verdict): Promise<Unproven[] | undefined> => (await withUnproven(record, CLAIM, v)).unproven;

it.each([`doc:${DOC} unproven [x (a.test.js:1): no]`, `doc:${DOC} unproven [1]`, `doc:${DOC} unproven [["a","b"]]`, `doc:${DOC} unproven a\tb`])(
  'a command check whose failing test is named like the list names no file, and the verdict stays as it is: %j', async (finding) => {
    const v = verdict([await ran('unit', [finding], { command: 'npm test', withheld: [] })], { outcome: 'FAIL' });
    expect(await withUnproven(record, CLAIM, v)).toEqual(v);
  });

it('a verdict names what the run it counted saw, not what a later run of the same check saw', async () => {
  const counted = await documentCheckRan([['output', 'source']]);
  await documentCheckRan([['other', 'source']]);
  expect(await named(verdict([counted]))).toEqual([file('output', 'source')]);
});

it('a claim none of whose runs counted names what its last run of each check saw', async () => {
  await documentCheckRan([['first', 'source']]);
  await documentCheckRan([['last', 'source']]);
  expect(await named(verdict([]))).toEqual([file('last', 'source')]);
});

it.each([[[file('taken', 'source')]], [[]]])('a verdict written again keeps the list it had, whatever a later run of its claim saw: %j', async (had) => {
  await documentCheckRan([['output', 'source']]);
  expect(await named(verdict([], { unproven: had }))).toEqual(had);
});

it('a list too long for one finding is kept whole over several', async () => {
  const pairs = Array.from({ length: 400 }, (_, n) => [`file-${n}`, 'a'.repeat(64)] as const);
  const lines = docResult(SPEC, reply(pairs)).evidence;
  expect(lines.length).toBeGreaterThan(2);
  expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(8192);
  expect(await named(verdict([await documentCheckRan(pairs)]))).toEqual(pairs.map(([entry, input]) => file(entry, input)));
});

it('a file whose ID is empty, very long or broken over lines is named on one line the record accepts', async () => {
  const counted = await documentCheckRan([['', 'source'], ['x'.repeat(9_000), 'source'], ['two\nlines\tand\u2028more', 'source'], [`${'y'.repeat(999)}😀😀`, 'source']]);
  expect(await named(verdict([counted]))).toEqual([file('(unnamed)', 'source'), file('x'.repeat(1_000), 'source'), file('two lines and more', 'source'), file(`${'y'.repeat(999)}😀`, 'source')]);
});
