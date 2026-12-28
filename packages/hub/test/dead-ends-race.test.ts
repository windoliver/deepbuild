import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { openRecord, type RecordStore } from '@deepbuild/record';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DeadEnds } from '../src/dead-ends.js';
import { ulid } from '../src/wire.js';

const ASK = 'ask:01K74FKZVK8Q2X5R7M3N9P4T6W';
const APPROACH = 'Keep the totals in one table';
const sample = (kind: string) => (fixtures(`${kind}@1`)[0] as { data: Record<string, JsonValue> }).data;
const attempt = (n: number) => ({ ask: ASK, repo: 'acme/shop', issue: 100, prs: [10 + n], attempt: n, run: `run:${n}`, agent: 'claude-code', session: `s${n}` });

let dir: string;
let record: RecordStore;
let ends: DeadEnds;
let ts: number;

const append = async (kind: string, subject: string, data: object, id = ulid(++ts)): Promise<void> => {
  await record.append({ writer: 'core', actor: 'you', scope: 'you' }, { v: 1, id, kind, subject, ts: ++ts, data: data as never });
};
const judged = async (n: number, req: string, outcome: 'PASS' | 'FAIL'): Promise<void> => {
  const claim = `claim:${n}`;
  const verdict = sample('verdict.made');
  const [requirement] = verdict.requirements as Record<string, JsonValue>[];
  await append('landing.made', claim, { ...sample('landing.made'), step: 'judged', repo: 'acme/shop', pr: 10 + n, issue: 100, claim, outcome });
  await append('verdict.made', claim, { ...verdict, claim, verdict: `verdict:${n}`, outcome, requirements: [{ ...requirement, req: `req:shop#${req}`, outcome, runs: { clean: 0, needed: 1, counted: [`run:check${n}`] }, evidence: [], smallest: null }] });
};

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'deep-dead-ends-race-'));
  ts = Date.now();
  record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  ends = new DeadEnds({
    raw: (query, params) => record.raw(query, params), appendCore: (kind, data, extra) => append(kind, extra.subject, data, extra.id),
    plan: async () => [{ text: APPROACH, status: 'completed' }], resolve: async () => undefined, learn: (async () => undefined) as never, keep: async () => '', now: () => ++ts, plant: undefined,
  });
  for (const n of [1, 2]) await append('work.attempt', ASK, { ...sample('work.attempt'), ask: ASK, step: 'started', issue: 100, attempt: n, run: `run:${n}` });
});
afterEach(async () => {
  await record.close();
  rmSync(dir, { recursive: true, force: true });
});

it("an attempt of a race that failed leaves its own verdict line, though another attempt's change was judged after it", async () => {
  await judged(1, 'R1', 'FAIL');
  await judged(2, 'R2', 'FAIL');
  await ends.record(attempt(1));
  expect((await ends.of(ASK, 100)).map((e) => [e.attempt, e.lines.map((l) => l.line), e.lines.flatMap((l) => l.runs)])).toEqual([[1, ['req:shop#R1 FAIL'], ['run:check1']]]);
});

it('an earlier attempt of a race that passes later with the same approach marks the dead end wrong', async () => {
  await judged(2, 'R1', 'FAIL');
  await ends.record(attempt(2));
  expect((await ends.of(ASK, 100)).map((e) => e.attempt)).toEqual([2]);
  await judged(1, 'R1', 'PASS');
  await ends.passed(attempt(1));
  expect(await ends.of(ASK, 100)).toEqual([]);
});
