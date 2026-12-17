import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { shipped, transcriptReaders } from '../../../packages/adapters/dist/index.js';
import { openArchive } from '../../../packages/archive/dist/index.js';
import { askSources, openAsks } from '../../../packages/asks/dist/index.js';
import { openEvidenceStore } from '../../../packages/evidence/dist/index.js';
import { openSlicer } from '../../../packages/reading/dist/index.js';
import { openRecord, ulid } from '../../../packages/record/dist/index.js';
import { fingerprint, idleMark, idleSince, judgeLimit, references } from '../../../scripts/benchmark.mjs';

const LIMIT_MS = 5;
const RUNS = 5;
const RUN_MS = 500;
const SESSIONS = 200;
const MANY = 45;
const T0 = 1_760_013_451_000;
const CORE = { writer: 'core', actor: 'you', scope: 'you' };
const YOU = { writer: 'app', actor: 'you', scope: 'you' };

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

async function readLinks(slicer, handles, passes) {
  for (let pass = 0; pass < passes; pass++) {
    for (const handle of handles) {
      const slice = await slicer.read(handle, 'l1');
      if (!slice.links?.length) throw Error(`${handle} --slice l1 lists no links`);
    }
  }
}

async function timed(slicer, machine, kind, handles) {
  await readLinks(slicer, handles, 1);
  const at = performance.now();
  await readLinks(slicer, handles, 1);
  const passes = Math.max(1, Math.ceil(RUN_MS / Math.max(1, performance.now() - at)));
  const runs = [];
  const runMs = [];
  const idle = [];
  const loads = [];
  for (let n = 0; n < RUNS; n++) {
    const start = loadavg()[0];
    const mark = idleMark();
    const begun = performance.now();
    await readLinks(slicer, handles, passes);
    const ms = performance.now() - begun;
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    runMs.push(ms);
    runs.push(ms / (passes * handles.length));
  }
  const verdict = judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle });
  return { kind, handles: handles.length, passes, reads: passes * handles.length, runs, runMs, idle, loads, verdict };
}

const root = mkdtempSync(join(tmpdir(), 'deep-1030-links-'));
try {
  const now = () => T0;
  const env = { HOME: root, CLAUDE_CONFIG_DIR: join(root, 'claude') };
  const folder = join(env.CLAUDE_CONFIG_DIR, 'projects', '-tmp-shop');
  mkdirSync(folder, { recursive: true });
  const sessions = Array.from({ length: SESSIONS }, (_, i) => session(0x1030 + i, 6, 300));
  for (const s of sessions) writeFileSync(join(folder, `${s.id}.jsonl`), s.text);
  const hub = join(root, 'hub');
  const store = await openEvidenceStore({ root: join(hub, 'evidence'), now });
  const record = await openRecord({ path: join(hub, 'ledger.db'), now, evidence: store, readers: transcriptReaders });
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const archive = await openArchive({ record, evidence: store, asks, adapters: shipped(), env, connection: { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' }, now });
  await archive.pass();
  const referred = await refer(record, asks, sessions, now);
  await record.sync();
  const slicer = await openSlicer(hub);
  try {
    const archived = await slicer.archived();
    if (archived.length !== sessions.length) throw Error(`${archived.length} of ${sessions.length} sessions archived`);
    for (const s of sessions) {
      const slice = await slicer.read(s.handle);
      const missing = referred.get(s.handle).slice(0, 20).filter((handle) => !(slice.links ?? []).some((link) => link.handle === handle));
      if (missing.length) throw Error(`${s.handle}: its slice links no ${missing.join(', ')}`);
    }
    const all = [...referred.values()].flat();
    const machine = fingerprint();
    const fit = references.some((r) => r.model === machine.model && r.chip === machine.chip && r.memoryBytes === machine.memoryBytes)
      && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
    const judged = [];
    for (const [kind, handles] of [['session', sessions.map((s) => s.handle)], ['ask', all.filter((h) => h.startsWith('ask:'))], ['run', all.filter((h) => h.startsWith('run:'))]]) {
      judged.push(await timed(slicer, machine, kind, handles));
    }
    process.stdout.write(`${JSON.stringify({ fit, machine, cores: cpus().length, plantedLoad: loadavg()[0], sessions: sessions.length, judged })}\n`);
  } finally {
    slicer.close();
  }
  await record.close();
} finally {
  rmSync(root, { recursive: true, force: true });
}
