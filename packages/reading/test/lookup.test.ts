import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { transcriptReaders } from '@deepbuild/adapters';
import { fixtures, type JsonValue } from '@deepbuild/contracts';
import { openEvidenceStore } from '@deepbuild/evidence';
import { openRecord, openRecordReader, ulid, type Connection, type RecordStore } from '@deepbuild/record';
import { lookup, referenceAddress } from '../src/lookup.ts';

const dirs: string[] = [];
const records: RecordStore[] = [];
afterEach(async () => {
  for (const r of records.splice(0)) await r.close();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
let t = Date.now() - 3_600_000;
const tick = () => (t += 1000);
const SHA = 'a3f9c2e71b5d40c8e2f6a1b9d7c3e5f0a2b4c6d8';
const PR = 'https://github.com/acme/shop/pull/412';
const OLDER = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const NEWER = '0199f7e6-d5c4-7b3a-9281-706f5e4d3c2b';
const lettersOf = (id: string): string => id.replace(/-/g, '');
const you = { actor: 'you', scope: 'you' } as const;

async function recordIn(dir: string): Promise<{ record: RecordStore; put: (conn: Partial<Connection> & { writer: string }, kind: string, data: Record<string, JsonValue>, more?: { v?: number; subject?: string }) => Promise<string> }> {
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: () => t });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: () => t, evidence, readers: transcriptReaders });
  records.push(record);
  const put = async (conn: Partial<Connection> & { writer: string }, kind: string, data: Record<string, JsonValue>, more: { v?: number; subject?: string } = {}): Promise<string> => {
    const id = ulid(tick());
    await record.append({ ...you, ...conn } as Connection, { v: more.v ?? 1, id, kind, ts: t, ...(more.subject ? { subject: more.subject } : {}), data });
    return id;
  };
  return { record, put };
}
const started = (put: Awaited<ReturnType<typeof recordIn>>['put'], dir: string, session: string, agent: string, branch: string): Promise<string> =>
  put({ writer: 'hook', session, project: 'shop', agent }, 'session.start', { agent, worktree: dir, branch, thread: `thread-${session.slice(0, 8)}` });

test('each kind of pasted reference names what the record ties to it, newest first, and one nothing names lists the kinds', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lookup2024-'));
  dirs.push(dir);
  const { record, put } = await recordIn(dir);
  await started(put, dir, OLDER, 'codex', 'fix/totals');
  await put({ writer: 'core', session: OLDER }, 'commit.made', { sha: SHA, worktree: dir, branch: 'fix/totals' }, { subject: `session:${lettersOf(OLDER)}` });
  const claim = await put({ writer: 'core', session: OLDER }, 'claim.made', { task_ref: `task:${ulid(t)}`, attempt: 1, commit: SHA, scope: 'task' });
  await put({ writer: 'core' }, 'landing.made', { step: 'landed', repo: 'acme/shop', pr: 77, issue: 2024, head: SHA, main: SHA, commit: SHA, tree: SHA, claim: `claim:${claim}`, outcome: 'PASS', files: [], open: [] });
  const merged = 'b'.repeat(40);
  const judging = await put({ writer: 'core', session: 'landacmeshopx7x1' }, 'claim.made', { task_ref: 'task:acmeshop7', attempt: 1, commit: merged, scope: 'session' });
  await put({ writer: 'core' }, 'landing.made', { step: 'landed', repo: 'acme/shop', pr: 78, issue: 7, head: SHA, main: merged, commit: merged, tree: SHA, claim: `claim:${judging}`, outcome: 'PASS', files: [], open: [] });
  const ask = await put({ writer: 'core', session: OLDER }, 'ask.created', { ...(fixtures('ask.created@1')[0] as { data: Record<string, JsonValue> }).data, question: 'Round totals up or down?' });
  await started(put, dir, NEWER, 'claude-code', 'fix/totals');
  await put({ writer: 'core', session: NEWER }, 'session.reading', { reading: `Opened pull request ${PR}` }, { subject: `session:${lettersOf(NEWER)}` });
  await record.sync();
  const reader = openRecordReader({ path: join(dir, 'ledger.db') });
  try {
    const named = async (query: string): Promise<string[]> => (await lookup(reader, query, { referencesOnly: true })).hits.map((h) => h.address ?? '');
    expect(await named(SHA.slice(0, 7))).toEqual([`session/${OLDER}`]);
    expect(await named(SHA)).toEqual([`session/${OLDER}`]);
    expect(await named(PR)).toEqual([`session/${NEWER}`]);
    expect(await named(`${PR}/files`)).toEqual([`session/${NEWER}`]);
    expect(await named('#412')).toEqual([`session/${NEWER}`]);
    expect(await named('https://github.com/acme/shop/pull/77')).toEqual([`session/${OLDER}`]);
    expect(await named('https://github.com/acme/shop/issues/2024')).toEqual([`session/${OLDER}`]);
    expect(await named('https://github.com/acme/shop/pull/78')).toEqual([`session/${OLDER}`]);
    expect(await named('https://github.com/acme/shop/issues/7')).toEqual([`session/${OLDER}`]);
    expect(await named('https://github.com/other/shop/issues/2024')).toEqual([]);
    expect(await named('#2024')).toEqual([`session/${OLDER}`]);
    expect(await named('fix/totals')).toEqual([`session/${NEWER}`, `session/${OLDER}`]);
    expect(await named(NEWER)).toEqual([`session/${NEWER}`]);
    expect(await named(NEWER.slice(0, 13))).toEqual([`session/${NEWER}`]);
    expect(await named(lettersOf(OLDER))).toEqual([`session/${OLDER}`]);
    expect(await named(`codex://threads/${OLDER}`)).toEqual([`session/${OLDER}`]);
    expect(await named(`claude://resume?session=${NEWER}`)).toEqual([`session/${NEWER}`]);
    expect(await named(`ask:${ask}`)).toEqual([`ask/${ask}`]);
    expect(await named(ask)).toEqual([`ask/${ask}`]);
    expect(await named('επανασύνδεση')).toEqual([]);
    const none = await lookup(reader, 'b7e1d0c9f8');
    expect(none.hits).toEqual([]);
    for (const kind of [/PR/, /issue/, /#n/, /SHA/, /branch/, /session ID/, /link/, /ask/]) expect(none.none).toMatch(kind);
  } finally {
    reader.close();
  }
  expect(await referenceAddress('fix/totals', dir)).toEqual({ address: `session/${NEWER}` });
  expect(await referenceAddress('b7e1d0c9f8', dir)).toEqual({ none: expect.stringMatching(/Nothing names "b7e1d0c9f8"/) });
  expect(await referenceAddress('fix/totals', join(dir, 'no-hub-here'))).toEqual({ none: expect.stringMatching(/Nothing names "fix\/totals"/) });
});

test('words find your prompt, the agent\'s message, a call\'s command, a path it touched and a decision, never a tool\'s result, and a session\'s hit says its session, agent, repo, state word, line and whether it ended', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lookup2024-'));
  dirs.push(dir);
  const { record, put } = await recordIn(dir);
  await started(put, dir, OLDER, 'claude-code', 'main');
  const transcript = [
    { type: 'user', uuid: 'p1', message: { role: 'user', content: 'Why does the pool drop its connections overnight?' } },
    { type: 'assistant', uuid: 'a1', message: { role: 'assistant', content: [{ type: 'text', text: 'The reconnect backoff now doubles up to 30 s.' }, { type: 'tool_use', id: 'toolu_1', name: 'Bash', input: { command: 'npm run soak -- --pool' } }] } },
    { type: 'user', uuid: 'r1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'soak passed: jitterbudget held' }] } },
  ];
  const store = await openEvidenceStore({ root: join(dir, 'evidence'), now: () => t });
  const stored = await store.connect({ role: 'deepbuild', via: 'capture' }).put({ bytes: new Uint8Array(Buffer.from(transcript.map((line) => `${JSON.stringify(line)}\n`).join(''))), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
  if (stored.status !== 'stored') throw Error('the transcript was not stored');
  await put({ writer: 'core', session: OLDER }, 'transcript.archived', { session: `session:${lettersOf(OLDER)}`, evidence: stored.evidence.sha256 });
  for (const path of ['/tmp/shop/src/pool/retry.ts', '/tmp/shop/test/retry.test.ts']) await put({ writer: 'hook', session: OLDER, project: 'shop', agent: 'claude-code' }, 'tool.before', { kind: 'edit', paths: [path], command: null });
  await put({ writer: 'core', session: OLDER }, 'row.set', { id: `session:${OLDER}`, listed: true, order: '0', address: `session/${OLDER}`, title: 'Pool retry tuning', word: 'working' }, { v: 5 });
  const decision = await put({ writer: 'core' }, 'decision.created', { key: 'a'.repeat(64), scope: 'all', answer: 'Keep the reconnect backoff under 30 seconds', ask: `ask:${ulid(t)}` });
  await record.indexTranscripts();
  await record.sync();
  const reader = openRecordReader({ path: join(dir, 'ledger.db'), evidence: store, readers: transcriptReaders });
  try {
    const handles = async (query: string): Promise<string[]> => (await lookup(reader, query)).hits.map((h) => h.handle);
    const message = (id: string): string => `session:${lettersOf(OLDER)}#${id}`;
    expect(await handles('overnight')).toEqual([message('p1')]);
    expect(await handles('npm soak')).toEqual([message('a1')]);
    expect(await handles('jitterbudget')).toEqual([]);
    expect(await handles('retry')).toEqual([`session:${lettersOf(OLDER)}`]);
    expect(await handles('reconnect backoff')).toEqual([message('a1'), `decision:${decision}`]);
    const [said] = (await lookup(reader, 'reconnect backoff')).hits;
    expect(said).toEqual({ handle: message('a1'), address: `session/${OLDER}/a1`, by: 'words', context: expect.stringContaining('reconnect backoff now doubles'), session: OLDER, title: 'Pool retry tuning', agent: 'claude-code', repo: 'shop', word: 'working', ended: false });
    const [touched] = (await lookup(reader, 'retry')).hits;
    expect(touched).toMatchObject({ address: `session/${OLDER}`, context: expect.stringMatching(/^touched \/tmp\/shop\/(src\/pool\/retry\.ts|test\/retry\.test\.ts)$/), agent: 'claude-code', repo: 'shop', word: 'working' });
  } finally {
    reader.close();
  }
  await put({ writer: 'core', session: OLDER }, 'session.end', { reason: 'process_exited' }, { v: 2, subject: `session:${lettersOf(OLDER)}` });
  await record.sync();
  const after = openRecordReader({ path: join(dir, 'ledger.db'), evidence: store, readers: transcriptReaders });
  try {
    expect((await lookup(after, 'overnight')).hits[0]?.ended).toBe(true);
  } finally {
    after.close();
  }
});

test('lookup stops reading transcripts at 50 eligible messages in newest session order, with or without the index', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lookup-limit-'));
  dirs.push(dir);
  const { record, put } = await recordIn(dir);
  const evidence = await openEvidenceStore({ root: join(dir, 'evidence'), now: () => t });
  const capture = evidence.connect({ role: 'deepbuild', via: 'capture' });
  for (const session of ['a1', 'b2', 'c3']) {
    await started(put, dir, session, 'claude-code', 'main');
    const lines = ['retries', 'retrying', ...Array<string>(30).fill('retry')].map((content, i) =>
      JSON.stringify({ type: 'user', uuid: `${session}m${i}`, message: { role: 'user', content } }));
    const stored = await capture.put({ bytes: Buffer.from(lines.join('\n') + '\n'), kind: 'transcript', source: 'claude-code', redaction: 'complete', license: { name: 'own', allows: [] } });
    if (stored.status !== 'stored') throw Error('the transcript was not stored');
    await put({ writer: 'core', session }, 'transcript.archived', { session: `session:${session}`, evidence: stored.evidence.sha256 });
  }
  const first = (session: string, count: number) => Array.from({ length: count }, (_, i) => `session:${session}#${session}m${i + 2}`);
  const expected = [...first('c3', 30), ...first('b2', 20)];
  for (const indexed of [false, true]) {
    if (indexed) await record.indexTranscripts();
    await record.sync();
    let reads = 0;
    const readers = transcriptReaders.map((reader) => ({ start() { reads++; return reader.start(); } }));
    const reader = openRecordReader({ path: join(dir, 'ledger.db'), evidence, readers });
    try {
      expect((await lookup(reader, 'retry')).hits.map((hit) => hit.handle)).toEqual(expected);
      expect(reads / readers.length).toBe(2);
      expect((await lookup(record, 'retry')).hits.map((hit) => hit.handle)).toEqual(expected);
    } finally {
      reader.close();
    }
  }
});
