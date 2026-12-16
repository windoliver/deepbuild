import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const [home, mode, nowArg, plant = 'none'] = process.argv.slice(2);
const PLANTS = { archive: ['none'], 'first-index': ['none', 'one-commit'], refresh: ['none', 'reads-whole'] };
if (!home || !Object.hasOwn(PLANTS, mode) || !Number.isFinite(Number(nowArg)) || !PLANTS[mode].includes(plant)) {
  process.stderr.write('usage: node --expose-gc probe.mjs <home> archive|first-index|refresh <now-ms> [none|one-commit|reads-whole]\n');
  process.exit(2);
}

const Database = createRequire(join(REPO, 'packages', 'record', 'package.json'))('better-sqlite3');
const proto = Database.prototype;
const original = { prepare: proto.prepare, transaction: proto.transaction, exec: proto.exec };
const isLedger = (db) => typeof db?.name === 'string' && db.name.endsWith('ledger.db') && db.readonly !== true;
const fresh = () => ({ text: 0, rows: 0, events: 0 });
const fts = new Map();
let ledger;
let watching = null;
let current = fresh();
let onCommit = () => undefined;

const closeCommit = () => {
  const done = current;
  current = fresh();
  if (!watching) return;
  watching.push(done);
  onCommit(done);
};
const intoTable = (sql) => /^\s*(?:INSERT|REPLACE)(?:\s+OR\s+\w+)?\s+INTO\s+["'`[]?([A-Za-z_]\w*)/i.exec(sql)?.[1];
const isFts = (db, name) => {
  const key = name.toLowerCase();
  if (!fts.has(key)) {
    const row = original.prepare.call(db, 'SELECT sql FROM sqlite_schema WHERE lower(name) = ?').get(key);
    fts.set(key, /\bUSING\s+fts5\b/i.test(String(row?.sql ?? '')));
  }
  return fts.get(key);
};
const textOf = (params) => params
  .flatMap((p) => (p !== null && typeof p === 'object' && !ArrayBuffer.isView(p) ? Object.values(p) : [p]))
  .reduce((sum, v) => sum + (typeof v === 'string' ? Buffer.byteLength(v) : 0), 0);

proto.prepare = function prepare(sql, ...rest) {
  const statement = original.prepare.call(this, sql, ...rest);
  if (!isLedger(this) || typeof sql !== 'string') return statement;
  ledger = this;
  const name = intoTable(sql);
  if (name === undefined) return statement;
  const index = isFts(this, name);
  const events = name.toLowerCase() === 'events';
  if (!index && !events) return statement;
  const db = this;
  const run = statement.run;
  statement.run = function counted(...params) {
    const result = run.apply(this, params);
    const changed = typeof result?.changes === 'number' && result.changes > 0 ? result.changes : 1;
    if (index) {
      current.text += textOf(params);
      current.rows += changed;
    }
    if (events) current.events += changed;
    if (!db.inTransaction) closeCommit();
    return result;
  };
  return statement;
};
proto.transaction = function transaction(fn) {
  const made = original.transaction.call(this, fn);
  if (!isLedger(this)) return made;
  const db = this;
  const wrap = (f) => function committed(...args) {
    const outer = !db.inTransaction;
    let result;
    try {
      result = f.apply(this, args);
    } catch (error) {
      if (outer) current = fresh();
      throw error;
    }
    if (outer) closeCommit();
    return result;
  };
  const wrapped = wrap(made);
  for (const kind of ['deferred', 'immediate', 'exclusive']) if (typeof made[kind] === 'function') wrapped[kind] = wrap(made[kind]);
  wrapped.default = wrapped;
  return wrapped;
};
proto.exec = function exec(sql) {
  const result = original.exec.call(this, sql);
  if (isLedger(this) && typeof sql === 'string') {
    if (/^\s*(?:COMMIT|END)\b/i.test(sql)) closeCommit();
    else if (/^\s*ROLLBACK\b/i.test(sql)) current = fresh();
  }
  return result;
};

const dist = (pkg) => import(pathToFileURL(join(REPO, 'packages', pkg, 'dist', 'index.js')).href);
const [{ shipped, transcriptReaders }, { openAsks }, { openEvidenceStore }, { openRecord }, { openArchive }] = await Promise.all([
  dist('adapters'), dist('asks'), dist('evidence'), dist('record'), dist('archive'),
]);

const describe = (e) => {
  if (!e) return null;
  const inner = Array.isArray(e.errors) ? e.errors.map((x) => describe(x)).join('; ') : '';
  const cause = e.cause ? ` (cause: ${describe(e.cause)})` : '';
  return `${e.message ?? String(e)}${inner ? `: ${inner}` : ''}${cause}`;
};

const unhandled = [];
if (plant !== 'none') process.on('unhandledRejection', (e) => { unhandled.push(describe(e)); });

const now = () => Number(nowArg);
const root = join(home, '.deepbuild');
const store = await openEvidenceStore({ root: join(root, 'evidence'), now });
const reads = new Map();
let counting = false;
const tally = (sha, bytes) => {
  if (counting) reads.set(sha, (reads.get(sha) ?? 0) + bytes);
};
const countedStore = new Proxy(store, {
  get(target, key) {
    const value = Reflect.get(target, key);
    if (typeof value !== 'function') return value;
    if (key === 'chunks') {
      return (sha, ...rest) => (async function* chunks() {
        for await (const chunk of value.call(target, sha, ...rest)) {
          tally(sha, chunk.length);
          yield chunk;
        }
      })();
    }
    if (key === 'read' || key === 'unseal') {
      return async (sha, ...rest) => {
        const bytes = await value.call(target, sha, ...rest);
        tally(sha, bytes.length);
        return bytes;
      };
    }
    if (key === 'verify') {
      return async (sha, ...rest) => {
        const ok = await value.call(target, sha, ...rest);
        tally(sha, (await target.get(sha))?.size ?? 0);
        return ok;
      };
    }
    return value.bind(target);
  },
});

const record = await openRecord({ path: join(root, 'ledger.db'), now, evidence: countedStore, readers: transcriptReaders });
const asks = await openAsks({ record, now, deliver: () => undefined });
const archive = await openArchive({
  record, evidence: store, asks, adapters: shipped(), env: { HOME: home }, now,
  connection: { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' },
});

const copyOf = async () => {
  const rows = await record.raw('SELECT id, transcript FROM sessions WHERE transcript IS NOT NULL ORDER BY id');
  if (rows.length !== 1) throw Error(`the home holds one archived session, but the record names ${rows.length}`);
  const sha = rows[0].transcript;
  const meta = await store.get(sha);
  const parts = meta?.parts?.length ? [...meta.parts] : [sha];
  const sizes = [];
  for (const part of parts) sizes.push((await store.get(part))?.size ?? 0);
  return { session: rows[0].id, sha, parts, sizes, bytes: sizes.reduce((a, b) => a + b, 0) };
};

const measured = async (work) => {
  globalThis.gc?.();
  const rssStart = process.memoryUsage.rss();
  const maxBefore = process.resourceUsage().maxRSS * 1024;
  let peak = rssStart;
  let maxGapMs = 0;
  const t0 = performance.now();
  let last = t0;
  // deadline: the 5 ms timer the measured work must keep serving; it is cleared as soon as the work ends
  const timer = setInterval(() => {
    const t = performance.now();
    maxGapMs = Math.max(maxGapMs, t - last);
    last = t;
    peak = Math.max(peak, process.memoryUsage.rss());
  }, 5);
  let error = null;
  try {
    await work();
  } catch (e) {
    error = describe(e);
  }
  const t1 = performance.now();
  maxGapMs = Math.max(maxGapMs, t1 - last);
  clearInterval(timer);
  const rise = Math.max(peak - rssStart, process.resourceUsage().maxRSS * 1024 - maxBefore);
  return { ms: t1 - t0, maxGapMs, rssStart, rise, error };
};

const messagesIn = async (parts) => {
  const readers = transcriptReaders.map((r) => r.start());
  const decoder = new TextDecoder();
  let count = 0;
  let n = 0;
  let held = '';
  const line = (text) => {
    let entry;
    try {
      entry = JSON.parse(text);
    } catch {
      n++;
      return;
    }
    for (const reader of readers) {
      const turn = reader(entry, n, 0);
      if (turn) {
        if (turn.text !== '') count++;
        break;
      }
    }
    n++;
  };
  for (const sha of parts) {
    for await (const chunk of store.chunks(sha)) {
      held += decoder.decode(chunk, { stream: true });
      let start = 0;
      for (let at = held.indexOf('\n'); at >= 0; at = held.indexOf('\n', start)) {
        line(held.slice(start, at));
        start = at + 1;
      }
      held = held.slice(start);
    }
  }
  held += decoder.decode();
  if (held !== '') line(held);
  return count;
};

let result;
if (mode === 'archive') {
  let error = null;
  try {
    await archive.pass();
    await record.sync();
  } catch (e) {
    error = describe(e);
  }
  const copy = error ? null : await copyOf();
  result = { error, parts: copy?.parts.length ?? 0, copyBytes: copy?.bytes ?? 0 };
} else if (mode === 'first-index') {
  const commits = [];
  let eventAt = -1;
  let keeping = null;
  onCommit = (commit) => {
    if (keeping || commit.rows === 0) return;
    keeping = Promise.resolve().then(() => {
      eventAt = commits.length;
      return record.keep({ writer: 'core', actor: 'you', scope: 'you' }, { bytes: Buffer.from('dh3476: an event appended while the first index is made\n'), kind: 'spec', source: 'dh3476:event' });
    }).then(() => null, (e) => describe(e) ?? 'the append failed');
  };
  watching = commits;
  const m = await measured(async () => {
    if (plant === 'one-commit') ledger.exec('BEGIN IMMEDIATE');
    try {
      await record.indexTranscripts();
    } finally {
      if (plant === 'one-commit' && ledger.inTransaction) ledger.exec('COMMIT');
    }
  });
  const eventError = keeping ? await keeping : 'no commit put a message, so no event was appended while the index was made';
  watching = null;
  const eventCommit = eventAt < 0 ? -1 : commits.findIndex((c, k) => k >= eventAt && c.events > 0);
  result = { ...m, commits: commits.map((c) => [c.text, c.rows, c.events]), eventCommit, eventError };
} else {
  const before = await copyOf();
  let passError = null;
  try {
    await archive.pass();
    await record.sync();
  } catch (e) {
    passError = describe(e);
  }
  const after = await copyOf();
  const added = after.parts.map((sha, k) => ({ sha, size: after.sizes[k] })).filter((p) => !before.parts.includes(p.sha));
  const commits = [];
  watching = commits;
  reads.clear();
  counting = true;
  const m = await measured(async () => {
    if (plant === 'reads-whole') {
      let whole = 0;
      for (const sha of after.parts) for await (const chunk of countedStore.chunks(sha)) whole += chunk.length;
      if (whole !== after.bytes) throw Error(`the planted refresh read ${whole} bytes of a copy of ${after.bytes}`);
    }
    await record.indexTranscripts();
  });
  counting = false;
  watching = null;
  const addedShas = new Set(added.map((p) => p.sha));
  const read = [...reads.entries()];
  result = {
    ...m,
    passError,
    copyBytes: after.bytes,
    parts: after.parts.length,
    added: added.length,
    addedBytes: added.reduce((sum, p) => sum + p.size, 0),
    bytesRead: read.reduce((sum, [, bytes]) => sum + bytes, 0),
    readOutside: read.filter(([sha]) => !addedShas.has(sha)).reduce((sum, [, bytes]) => sum + bytes, 0),
    puts: commits.reduce((sum, c) => sum + c.rows, 0),
    putText: commits.reduce((sum, c) => sum + c.text, 0),
    expected: await messagesIn(added.map((p) => p.sha)),
  };
}
const closed = await record.close().then(() => null, (e) => describe(e));
if (closed) result.closeError = closed;
if (unhandled.length) result.unhandled = unhandled;
process.stdout.write(`${JSON.stringify({ at: 'result', mode, plant, ...result })}\n`);
process.exit(0);
