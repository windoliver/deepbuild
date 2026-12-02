import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';

const USAGE = 'usage: node --expose-gc refresh.mjs <home> <now-ms> pass | refresh [--plant <module.mjs>] [--watch <session> [--append]] | sizes <session> <out.json> | copy <session>';
const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const args = process.argv.slice(2);
const taken = (flag, values) => {
  const at = args.indexOf(flag);
  if (at < 0) return undefined;
  const [, ...rest] = args.splice(at, 1 + values);
  return values ? rest[0] : true;
};
const plantPath = taken('--plant', 1);
const watched = taken('--watch', 1);
const appends = taken('--append', 0) === true;
const [home, nowArg, mode, session, out] = args;
if (!home || !Number.isFinite(Number(nowArg)) || !['pass', 'refresh', 'sizes', 'copy'].includes(mode) || (mode === 'sizes' && (!session || !out)) || (mode === 'copy' && !session) || (appends && !watched)) {
  console.error(USAGE);
  process.exit(2);
}

const dist = (pkg) => import(pathToFileURL(join(REPO, 'packages', pkg, 'dist', 'index.js')).href);
const [{ shipped, transcriptReaders }, { openAsks }, { openEvidenceStore }, { openRecord, foldText, ulid }, { openArchive }] = await Promise.all([
  dist('adapters'), dist('asks'), dist('evidence'), dist('record'), dist('archive'),
]);

const isBytes = (value) => value instanceof Uint8Array;
const isAsyncIterable = (value) => typeof value === 'object' && value !== null && Symbol.asyncIterator in value;
function countingReads(store, list) {
  const counted = (how, sha, value) => {
    if (isBytes(value)) {
      list.push({ how, sha, bytes: value.byteLength });
      return value;
    }
    if (value instanceof Promise) return value.then((settled) => counted(how, sha, settled));
    if (isAsyncIterable(value)) {
      const entry = { how, sha, bytes: 0 };
      list.push(entry);
      return (async function* () {
        for await (const piece of value) {
          if (isBytes(piece)) entry.bytes += piece.byteLength;
          yield piece;
        }
      })();
    }
    return value;
  };
  return new Proxy(store, {
    get(target, key) {
      const member = Reflect.get(target, key, target);
      if (typeof member !== 'function' || key === 'connect') return member;
      return (...given) => counted(String(key), typeof given[0] === 'string' ? given[0] : '', member.apply(target, given));
    },
  });
}
const said = (error) => {
  if (!error) return null;
  const inner = Array.isArray(error.errors) ? error.errors.map((x) => said(x)).join('; ') : '';
  return `${error.message ?? String(error)}${inner ? `: ${inner}` : ''}${error.cause ? ` (cause: ${said(error.cause)})` : ''}`;
};
const turns = async (n) => {
  for (let i = 0; i < n; i++) await new Promise((done) => { setImmediate(done); });
};
const print = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);

const now = () => Number(nowArg);
const root = join(home, '.deepbuild');
const ledgerPath = join(root, 'ledger.db');
const plain = await openEvidenceStore({ root: join(root, 'evidence'), now });
const reads = [];
const store = countingReads(plain, reads);
const record = await openRecord({ path: ledgerPath, now, evidence: store, readers: transcriptReaders });

if (mode === 'pass') {
  const asks = await openAsks({ record, now, deliver: () => undefined });
  const archive = await openArchive({ record, evidence: plain, asks, adapters: shipped(), env: { HOME: home }, now, connection: { writer: 'ext:deepbuild/archive', actor: 'you', scope: 'you' } });
  let error = null;
  try {
    await archive.pass();
  } catch (e) {
    error = said(e);
  }
  await record.close();
  print({ at: 'result', error });
  process.exit(0);
}

if (mode === 'sizes') {
  const messages = (await record.transcript(session)) ?? [];
  writeFileSync(out, JSON.stringify(messages.map((m) => Buffer.byteLength(m.text, 'utf8'))));
  const last = messages[messages.length - 1];
  await record.close();
  print({ at: 'result', messages: messages.length, last: last ? { id: last.id } : null });
  process.exit(0);
}

if (mode === 'copy') {
  let newest = null;
  for (let after = 0; ;) {
    const page = await record.read({ after, limit: 1000, kinds: ['transcript.archived'] });
    if (!page.length) break;
    for (const e of page) if (e.data?.session === `session:${session}`) newest = e;
    after = page[page.length - 1].log_pos;
  }
  const evidence = newest ? String(newest.data.evidence) : null;
  const hashes = newest ? (Array.isArray(newest.data.parts) ? newest.data.parts.map(String) : [evidence]) : [];
  const parts = [];
  for (const sha of hashes) parts.push({ sha, size: (await plain.get(sha))?.size ?? null });
  const bytes = evidence ? (await plain.get(evidence))?.size ?? null : null;
  await record.close();
  print({ at: 'result', evidence, parts, bytes });
  process.exit(0);
}

const plant = plantPath ? await import(pathToFileURL(resolve(plantPath)).href) : null;
const ledger = new Database(ledgerPath, { readonly: true });
const indexed = () => ledger.prepare("SELECT count(*) FROM sqlite_schema WHERE name = 'archive_messages'").pluck().get() === 1;
const heldRows = (id) => (indexed() ? ledger.prepare('SELECT rowid FROM archive_messages WHERE session = ? ORDER BY rowid').pluck().all(id) : []);
const countRows = (id) => (indexed() ? ledger.prepare('SELECT count(*) FROM archive_messages WHERE session = ?').pluck().get(id) : 0);
const holdsEvent = (id) => ledger.prepare('SELECT 1 FROM events WHERE id = ?').get(id) !== undefined;
const sessions = ledger.prepare('SELECT id FROM sessions WHERE transcript IS NOT NULL ORDER BY id').pluck().all();
const before = new Map(sessions.map((id) => [id, heldRows(id)]));

const steps = watched ? [{ rows: countRows(watched), ms: 0 }] : [];
let appended = null;
let appendedId = null;
let running = true;
let watching = Boolean(watched);
let version = ledger.pragma('data_version', { simple: true });

reads.length = 0;
globalThis.gc?.();
const rssStart = process.memoryUsage.rss();
const maxBefore = process.resourceUsage().maxRSS * 1024;
let peakRss = rssStart;
let maxGapMs = 0;
let ticks = 0;
print({ at: 'start', pid: process.pid, rss: rssStart });
const t0 = performance.now();
let last = t0;
const timer = setInterval(() => {
  const t = performance.now();
  maxGapMs = Math.max(maxGapMs, t - last);
  last = t;
  ticks++;
  const rss = process.memoryUsage.rss();
  if (rss > peakRss) peakRss = rss;
}, 5);
const look = () => {
  if (!watching) return;
  const seen = ledger.pragma('data_version', { simple: true });
  if (seen !== version) {
    version = seen;
    const rows = countRows(watched);
    if (rows !== steps[steps.length - 1].rows) {
      steps.push({ rows, ms: performance.now() - t0 });
      if (appends && !appended) {
        appended = { heldAtAppend: rows, heldAtCommit: null, whileRunning: false, error: null };
        appendedId = ulid(now());
        record.append({ writer: 'hook', actor: 'you', scope: 'you', session: 'sb3476' }, { v: 1, id: appendedId, kind: 'session.start', ts: now(), data: { agent: 'claude-code', worktree: '/tmp/dh3476-work/shop', branch: 'main', thread: 'sb3476' } })
          .catch((e) => { appended.error = said(e); });
      }
    }
    if (appendedId && appended.heldAtCommit === null && holdsEvent(appendedId)) {
      appended.heldAtCommit = countRows(watched);
      appended.whileRunning = running;
    }
  }
  setImmediate(look);
};
if (watching) setImmediate(look);

let error = null;
try {
  if (plant) await plant.refresh({ record, store, ledgerPath, foldText });
  else await record.indexTranscripts();
} catch (e) {
  error = said(e);
}
const t1 = performance.now();
running = false;
maxGapMs = Math.max(maxGapMs, t1 - last);
clearInterval(timer);
print({ at: 'end' });
const maxAfter = process.resourceUsage().maxRSS * 1024;
const rise = Math.max(peakRss - rssStart, maxAfter - maxBefore);
const read = { bytes: reads.reduce((sum, r) => sum + r.bytes, 0), calls: reads.length, largest: [...reads].sort((a, b) => b.bytes - a.bytes).slice(0, 8) };
await turns(3);
watching = false;
await turns(1);
if (appendedId && appended.heldAtCommit === null && holdsEvent(appendedId)) appended.heldAtCommit = countRows(watched);
const indexedSessions = sessions.map((id) => {
  const was = before.get(id);
  const is = heldRows(id);
  const wasSet = new Set(was);
  const isSet = new Set(is);
  return { id, heldBefore: was.length, heldAfter: is.length, put: is.filter((row) => !wasSet.has(row)).length, putAgain: was.filter((row) => !isSet.has(row)).length };
});
ledger.close();
await record.close();
print({ at: 'result', ms: t1 - t0, maxGapMs, ticks, rssStart, peakRss: rssStart + rise, rise, read, sessions: indexedSessions, steps, appended, error });
process.exit(0);
