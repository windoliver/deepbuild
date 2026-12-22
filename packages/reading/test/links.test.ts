import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { transcriptReaders } from '@deepbuild/adapters';
import { validate, type JsonValue } from '@deepbuild/contracts';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { NotFound, openSlicer, readCommand, type Slice } from '../src/index.ts';

const CORE: Connection = { writer: 'core', actor: 'you', scope: 'you' };
const SESSION = '0a1b2c3d-1030-4000-a000-00000000beef';
const HANDLE = `session:${SESSION.replace(/-/g, '')}`;
const LONG_QUESTION = `Which of the two import scripts keeps its driver? ${'It reads the api store by hand. '.repeat(8)}`;
const fixture = (name: string): Record<string, JsonValue> =>
  (JSON.parse(readFileSync(new URL(`../../contracts/fixtures/${name}/01.json`, import.meta.url), 'utf8')) as { data: Record<string, JsonValue> }).data;

const dirs: string[] = [];
const records: RecordStore[] = [];
afterEach(async () => {
  for (const record of records.splice(0)) await record.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
let t = Date.now() - 3_600_000;
const tick = () => (t += 1000);

interface Referred { dir: string; answered: string; decided: string; decision: string; run: string; cited: string; produced: string }

async function recordWithOneSession(asks = 0): Promise<Referred> {
  const dir = mkdtempSync(join(tmpdir(), 'reading1030-'));
  dirs.push(dir);
  const store = await openEvidenceStore({ root: join(dir, 'evidence'), now: () => t });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: () => t, evidence: store, readers: transcriptReaders });
  records.push(record);
  const inSession: Connection = { ...CORE, session: SESSION, agent: 'claude-code' };
  await record.append({ writer: 'hook', actor: 'you', scope: 'you', session: SESSION, project: 'api', agent: 'claude-code' },
    { v: 1, id: ulid(tick()), kind: 'session.start', ts: t, data: { agent: 'claude-code', worktree: dir, branch: 'main', thread: SESSION } });
  const transcript = [{ type: 'user', uuid: 'm0', message: { role: 'user', content: 'The api store is what is left to settle.' } }].map((line) => JSON.stringify(line)).join('\n');
  const put = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ bytes: new TextEncoder().encode(transcript), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
  if (put.status !== 'stored') throw Error(put.reason);
  await record.append({ writer: 'app', actor: 'you', scope: 'you' }, { v: 1, id: ulid(tick()), kind: 'transcript.archived', ts: t, data: { session: HANDLE, evidence: put.evidence.sha256 } });

  const raise = async (question: string): Promise<string> => {
    const id = ulid(tick());
    await record.append(inSession, { v: 6, id, kind: 'ask.created', ts: t, data: { ...fixture('ask.created@6'), question, deadline: t + 86_400_000 } });
    return id;
  };
  const answered = await raise('Keep the api store on SQLite or move it to plain files?');
  await record.append(inSession, { v: 7, id: ulid(tick()), kind: 'ask.answered', subject: `ask:${answered}`, ts: t, data: { ...fixture('ask.answered@7'), answer: 'plain files' } });
  const decision = ulid(tick());
  await record.append(inSession, { v: 1, id: decision, kind: 'decision.created', ts: t, data: { key: 'a'.repeat(64), scope: 'all', answer: 'plain files', ask: `ask:${answered}` } });
  const decided = await raise(LONG_QUESTION);
  await record.append(inSession, { v: 1, id: ulid(tick()), kind: 'decision.applied', subject: `ask:${decided}`, ts: t, data: { decision: `decision:${decision}`, ask: `ask:${decided}` } });
  for (let n = 0; n < asks; n++) await raise(`Table ${n + 1}: keep its rows as the importer wrote them?`);

  const cited = await record.keep(inSession, { bytes: new TextEncoder().encode('the import ran on 40 rows'), kind: 'file', source: 'import.log' });
  const produced = await record.keep(inSession, { bytes: new TextEncoder().encode('12 tests ran, 12 passed'), kind: 'file', source: 'unit' });
  const claim = ulid(tick());
  await record.append(inSession, { v: 3, id: claim, kind: 'claim.made', ts: t, evidence: [cited.slice(3)], data: fixture('claim.made@3') });
  const run = ulid(tick());
  await record.append(CORE, { v: 4, id: ulid(tick()), kind: 'run.started', ts: t, data: { ...fixture('run.started@4'), run: `run:${run}`, claim: `claim:${claim}`, check: 'unit' } });
  await record.append(CORE, { v: 4, id: ulid(tick()), kind: 'run.finished', ts: t, data: { ...fixture('run.finished@4'), run: `run:${run}`, check: 'unit', evidence: [produced.slice(3)] } });
  await record.sync();
  return { dir, answered: `ask:${answered}`, decided: `ask:${decided}`, decision: `decision:${decision}`, run: `run:${run}`, cited, produced };
}

const linked = (slice: Slice): string[] => (slice.links ?? []).map((link) => `${link.kind} ${link.handle}`);

test('each slice links what the record refers to from its source: a session, an ask, a run and a decision', async () => {
  const r = await recordWithOneSession();
  const slicer = await openSlicer(r.dir);
  try {
    const session = await slicer.read(HANDLE);
    expect(linked(session)).toEqual([`ask ${r.answered}`, `ask ${r.decided}`, `run ${r.run}`, `decision ${r.decision}`, `evidence ${r.cited}`]);
    expect(session.text).toBe('The api store is what is left to settle.');
    expect(linked(await slicer.read(r.answered))).toEqual([`session ${HANDLE}`, `decision ${r.decision}`]);
    expect(linked(await slicer.read(r.decided))).toEqual([`session ${HANDLE}`, `decision ${r.decision}`]);
    expect(linked(await slicer.read(r.run))).toEqual([`session ${HANDLE}`, `evidence ${r.produced}`]);
    expect(linked(await slicer.read(r.decision))).toEqual([`ask ${r.answered}`, `ask ${r.decided}`]);
    expect(linked(await slicer.read(`${HANDLE}#m0`))).toEqual([]);
    for (const handle of [HANDLE, r.answered, r.run, r.decision]) expect(validate('reading.slice@2', await slicer.read(handle)), handle).toMatchObject({ ok: true });
  } finally {
    slicer.close();
  }
});

test("a link's line is one line of the record's own words, cut at 120 characters", async () => {
  const r = await recordWithOneSession();
  const slicer = await openSlicer(r.dir);
  try {
    const lines = new Map((await slicer.read(HANDLE)).links!.map((link) => [link.handle, link.line]));
    expect(lines.get(r.answered)).toBe('authority ask, answered: Keep the api store on SQLite or move it to plain files?');
    expect(lines.get(r.decided)).toBe(`${`authority ask, decided: ${LONG_QUESTION}`.slice(0, 119)}…`);
    expect(lines.get(r.run)).toBe('unit: passed');
    expect(lines.get(r.decision)).toBe('active decision: plain files');
    expect(lines.get(r.cited)).toBe('file, binary, 25 bytes');
    expect((await slicer.read(r.run)).links![0]!.line).toBe('claude-code session on main, running');
  } finally {
    slicer.close();
  }
});

test('deep read prints each link on a line, how many it left out and the command that lists them', async () => {
  const r = await recordWithOneSession(40);
  const out: string[] = [];
  const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => { out.push(String(chunk)); return true; });
  try {
    expect(await readCommand([HANDLE, '--root', r.dir])).toBe(0);
    expect(await readCommand([HANDLE, '--slice', 'l40', '--root', r.dir])).toBe(0);
  } finally {
    spy.mockRestore();
  }
  const [first, rest] = out.map((printed) => printed.trimEnd().split('\n'));
  expect(first![0]).toBe('The api store is what is left to settle.');
  expect(first![1]).toBe(`${r.answered}  ask  authority ask, answered: Keep the api store on SQLite or move it to plain files?`);
  expect(first).toHaveLength(22);
  expect(first![21]).toBe(`25 more links: deep read ${HANDLE} --slice l20 --root ${r.dir}`);
  expect(rest).toHaveLength(5);
  expect(rest!.slice(2)).toEqual([`${r.run}  run  unit: passed`, `${r.decision}  decision  active decision: plain files`, `${r.cited}  evidence  file, binary, 25 bytes`]);
  const slicer = await openSlicer(r.dir);
  try {
    await expect(slicer.read(HANDLE, 'l45')).rejects.toThrow(NotFound);
    await expect(slicer.read(r.run, 'l0')).rejects.toThrow(NotFound);
  } finally {
    slicer.close();
  }
});

test('an answered ask reads back with the words of the option chosen, not its ID', async () => {
  const { dir } = await recordWithOneSession();
  const ask = ulid(tick());
  await records.at(-1)!.append(CORE, { v: 6, id: ask, kind: 'ask.created', ts: t, data: { ...fixture('ask.created@6'), deadline: t + 86_400_000 } });
  await records.at(-1)!.append(CORE, { v: 7, id: ulid(tick()), kind: 'ask.answered', subject: `ask:${ask}`, ts: t, data: { ...fixture('ask.answered@7'), answer: 'decline', option: 'decline', decision: 'deny' } });
  const slicer = await openSlicer(dir);
  try {
    expect((await slicer.read(`ask:${ask}`)).text).toMatch(/^answer: Do not fund it$/m);
  } finally {
    slicer.close();
  }
});
