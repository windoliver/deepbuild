// Reading by reference's workload, for the perf lane's budgets (issue #63): node benchmarks/reading.mjs slice.
// One process archives seeded Claude Code sessions into a record in a temp folder, then reads slices of them as `deep
// read` does, failing unless each holds at most 8,192 characters and each cut one's cursor leads on to the end. The
// issue's 200 ms per `deep read` stays in tests/acceptance/63/budgets.test.ts.
// `find` (issue #1515): the same archive of 300 sessions, indexed as the hub indexes it, then `deep find` queries for
// part of a word, a Greek and a Chinese word, failing unless each finds its seeded message. The issue's 100 ms per
// search stays in tests/acceptance/1515/budgets.test.ts.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shipped, transcriptReaders } from '../packages/adapters/dist/index.js';
import { openArchive } from '../packages/archive/dist/index.js';
import { askSources, openAsks } from '../packages/asks/dist/index.js';
import { openEvidenceStore } from '../packages/evidence/dist/index.js';
import { CAP, openSlicer } from '../packages/reading/dist/index.js';
import { lookup } from '../packages/reading/dist/lookup.js';
import { openRecord, openRecordReader, ulid } from '../packages/record/dist/index.js';

const T0 = 1_760_013_451_000;

/** A seeded session of `count` messages of about `size` characters, as Claude Code writes its transcript. */
function session(seed, count, size) {
  let a = seed >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const words = 'the cart total tax fix test run build page item price user step list order value return error check case'.split(' ');
  const text = () => Array.from({ length: Math.ceil(size / 5) }, () => words[Math.floor(words.length * rng())]).join(' ');
  const id = `${seed.toString(16).padStart(8, '0')}-0000-4000-a000-${String(seed).padStart(12, '0')}`;
  const lines = Array.from({ length: count }, (_, n) => JSON.stringify({ type: n % 2 ? 'assistant' : 'user', uuid: `m${n + 1}`, sessionId: id, cwd: '/tmp/shop', timestamp: new Date(T0 + n * 1000).toISOString(), message: { role: n % 2 ? 'assistant' : 'user', content: n % 2 ? [{ type: 'text', text: text() }] : text() } }));
  return { id, handle: `session:${id.replace(/[^0-9A-Za-z]/g, '')}`, text: lines.join('\n') + '\n' };
}

const CORE = { writer: 'core', actor: 'you', scope: 'you' };
const YOU = { writer: 'app', actor: 'you', scope: 'you' };
const MANY = 45;

async function refer(record, asks, sessions, now) {
  const choice = askSources().find((row) => row.source === 'deep_ask.choice').fixture.ask;
  const raise = (s, question) => asks.raise({ writer: `mcp:${s.id}`, actor: 'you', scope: 'you', session: s.id, agent: 'claude-code' }, 'deep_ask.choice',
    { ...choice, question, key: createHash('sha256').update(`${s.id} ${question}`).digest('hex'), deadline: now() + 86_400_000 });
  const referred = new Map();
  const many = sessions[sessions.length - 1];
  for (const s of sessions.slice(0, -1)) {
    const inSession = { ...CORE, session: s.id, agent: 'claude-code' };
    const handles = [];
    for (const question of ['Keep its cache in memory or on disk?', 'Retry a failed fetch once or three times?']) {
      const ask = await raise(s, question);
      await asks.answer(YOU, ask, { option: choice.options[0].id });
      handles.push(ask);
    }
    for (const check of ['unit', 'lint']) {
      const claim = ulid(now());
      const commit = createHash('sha1').update(`${s.id} ${check}`).digest('hex');
      await record.append(inSession, { v: 2, id: claim, kind: 'claim.made', ts: now(), data: { task_ref: `${s.handle}#m1`, attempt: 1, commit, scope: 'session', predictions: [] } });
      const evidence = await record.keep(inSession, { bytes: Buffer.from(`${check} on ${s.handle}: 12 tests ran, 12 passed\n`), kind: 'file', source: check });
      const run = `run:${ulid(now())}`;
      await record.append(CORE, { v: 1, id: ulid(now()), kind: 'run.started', ts: now(), subject: run, data: { run, check, claim: `claim:${claim}`, commit } });
      await record.append(CORE, { v: 1, id: ulid(now()), kind: 'run.finished', ts: now(), subject: run,
        data: { run, outcome: 'passed', tests_run: 12, passed: 12, runs: 1, evidence: [evidence.slice(3)], check, assertion: null, expected: null, actual: null, step: null, points_to: null, findings: [], environment: 'darwin-arm64' } });
      handles.push(run);
    }
    referred.set(s.handle, handles);
  }
  const raised = [];
  for (let n = 1; n <= MANY; n++) {
    raised.push(await raise(many, `Table ${n}: keep its rows as the importer wrote them or sort them by key?`));
    await asks.answer(YOU, raised[n - 1], { words: `Keep table ${n} as the importer wrote it.` });
  }
  referred.set(many.handle, raised);
  return referred;
}

async function followLinks(slicer, sessions, referred) {
  const read = async (handle, cursor) => {
    const slice = await slicer.read(handle, cursor);
    const size = JSON.stringify(slice).length;
    if (size > CAP) throw Error(`${handle}: a slice of ${size} characters with its links, past the cap`);
    const long = (slice.links ?? []).find((link) => link.line.length > 120 || /[\r\n]/.test(link.line));
    if (long) throw Error(`${handle}: its link to ${long.handle} holds more than one line of 120 characters`);
    return slice;
  };
  const linked = (slice, scheme) => (slice.links ?? []).map((link) => link.handle).filter((handle) => handle.startsWith(scheme));
  for (const s of sessions.slice(0, -1)) {
    const slice = await read(s.handle);
    const missing = referred.get(s.handle).filter((handle) => !linked(slice, '').includes(handle));
    if (missing.length) throw Error(`${s.handle}: its slice links no ${missing.join(', ')}`);
    for (const ask of linked(slice, 'ask:')) {
      const asked = await read(ask);
      const [decision] = linked(asked, 'decision:');
      if (!linked(asked, 'session:').includes(s.handle) || !decision) throw Error(`${ask}: its slice links ${linked(asked, '').join(', ') || 'nothing'}, not ${s.handle} and the decision that answered it`);
      if (!linked(await read(decision), 'ask:').includes(ask)) throw Error(`${decision}: its slice links no ${ask}, which it answered`);
    }
    for (const run of linked(slice, 'run:')) {
      const judged = await read(run);
      if (!linked(judged, 'session:').includes(s.handle) || !linked(judged, 'ev:').length) throw Error(`${run}: its slice links ${linked(judged, '').join(', ') || 'nothing'}, not ${s.handle} and its evidence`);
    }
  }
  const many = sessions[sessions.length - 1];
  let slice = await read(many.handle);
  const listed = linked(slice, 'ask:');
  if (listed.length !== 20 || slice.links_left_out !== MANY - 20) throw Error(`${many.handle}: its slice lists ${listed.length} links and says ${slice.links_left_out} were left out, not 20 and ${MANY - 20}`);
  while (slice.links_next !== undefined) {
    slice = await read(many.handle, slice.links_next);
    listed.push(...linked(slice, 'ask:'));
  }
  if (new Set(listed).size !== MANY || referred.get(many.handle).some((ask) => !listed.includes(ask))) throw Error(`${many.handle}: its slice and its cursor list ${new Set(listed).size} of its ${MANY} asks`);
}

const task = process.argv[2];
const root = mkdtempSync(join(tmpdir(), 'deep-reading-bench-'));
try {
  if (!['slice', 'find', 'lookup', 'links'].includes(task)) throw Error(`Unknown task ${task}; one of: slice, find, lookup, links`);
  const searches = task === 'find' || task === 'lookup';
  const now = () => T0;
  const env = { HOME: root, CLAUDE_CONFIG_DIR: join(root, 'claude') };
  const folder = join(env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-shop');
  mkdirSync(folder, { recursive: true });
  const sessions = searches
    ? Array.from({ length: task === 'find' ? 300 : 1000 }, (_, i) => session(0x1515 + i, 40, 400))
    : task === 'links' ? Array.from({ length: 201 }, (_, i) => session(0x1030 + i, 6, 300))
    : [...Array.from({ length: 50 }, (_, i) => session(0x6300 + i, 60, 1000)), session(0x63ff, 1000, 300)];
  // The words `find` looks for, each in one message of one session.
  const seeded = { thBackoffJit: 'retryWithBackoffJitter', 'ανασύνδ': 'επανασύνδεση', '重试': '连接重试失败' };
  if (searches) Object.values(seeded).forEach((word, i) => { const s = sessions[100 * i + 7]; s.text = s.text.replace('"content":"', `"content":"${word} `); });
  for (const s of sessions) writeFileSync(join(folder, `${s.id}.jsonl`), s.text);
  const hub = join(root, 'hub');
  const store = await openEvidenceStore({ root: join(hub, 'evidence'), now });
  const record = await openRecord({ path: join(hub, 'ledger.db'), now, evidence: store, readers: transcriptReaders });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const archive = await openArchive({ record, evidence: store, asks, adapters: shipped(), env, connection: { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' }, now });
  await archive.pass();
  if (searches) await record.indexTranscripts();
  const referred = task === 'links' ? await refer(record, asks, sessions, now) : new Map();
  await record.sync();
  const slicer = await openSlicer(hub);
  try {
    if (task === 'lookup') {
      const reader = openRecordReader({ path: join(hub, 'ledger.db'), evidence: store, readers: transcriptReaders });
      try {
        for (let n = 0; n < 10; n++) {
          for (const [i, word] of Object.values(seeded).entries()) {
            const want = `${sessions[100 * i + 7].handle}#m1`;
            if (!(await lookup(reader, word)).hits.some((h) => h.handle === want)) throw Error(`⌘K's lookup of ${word} didn't find ${want}`);
          }
        }
      } finally {
        reader.close();
      }
    } else if (task === 'links') {
      await followLinks(slicer, sessions, referred);
    } else if (task === 'find') {
      for (let n = 0; n < 10; n++) {
        for (const query of Object.keys(seeded)) if (!(await slicer.find(query)).hits.length) throw Error(`deep find ${query} found nothing`);
      }
    } else {
      const archived = await slicer.archived();
      if (archived.length !== sessions.length) throw Error(`${archived.length} of ${sessions.length} sessions archived`);
      // Every slice of the long session, then message 900 and its continuations, as an agent's reads would come.
      const long = sessions[sessions.length - 1];
      for (const handle of [long.handle, `${long.handle}#m900`, ...sessions.slice(0, 10).map((s) => s.handle)]) {
        let slice = await slicer.read(handle);
        for (let n = 0; ; n++) {
          if (slice.text.length > CAP) throw Error(`${handle}: a slice of ${slice.text.length} characters, past the cap`);
          if (slice.next === undefined) break;
          if (n > 1000) throw Error(`${handle}: a slice's next leads round in circles`);
          slice = await slicer.read(handle, slice.next);
        }
      }
    }
  } finally {
    slicer.close();
  }
  await record.close();
} finally {
  rmSync(root, { recursive: true, force: true });
}
