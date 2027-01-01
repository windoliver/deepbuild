import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, vi } from 'vitest';
import { NODE, childEnv, cleanup as cleanup1410, fileOf, makeHome, startHub, stopHub, tempDir, type Home, type Hub } from '../1410/helpers.ts';
import { arr, isObject, obj, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { readDoc } from '../1721/helpers.ts';
import { DOC, sha256Of } from '../1790/fixture.ts';
import { Stand, aboutDoc, cleanup as cleanup806, showArgs, showSchema, t26, uuidOf, type Line } from '../806/helpers.ts';
import { Replay, disksAfterEachCut, layDisk, readOps, type Disk, type Op } from './disk.ts';
import { ENTRIES, twoRevisionsIn, type TwoRevisions } from './fixture.ts';

export { TIMEOUT, useShows } from '../579/helpers.ts';

export const CRITERIA = { crash: '#1790.bce7bf62', answer: '#1790.3056b0da' } as const;
export const CLEAN = ['full'];

const SUITE = import.meta.dirname;
const SESSION = uuidOf('1790-save');
const HUBS_AT_ONCE = 4;
const MOST_WRITES = 240;
const QUIET_MS = 400;
const NUMBERED_FILES = { at: 40, bytes: 256 };
const HUBS_TRIED = 3;
const DOCUMENT = 'stored document';
const LISTING = 'closure listing';
const SAYS_IT_IS_SAVED = ['applied', 'presented'];

export async function cleanup(): Promise<void> {
  await cleanup806();
  await cleanup1410();
}

export interface Saved { base: string; work: string; shim: string; revisions: TwoRevisions }
export interface Patched { home: Home; ops: Op[]; outcome: string; said: string; hubPid: number }
interface Blob { what: string; sha256: string; bytes: Buffer }
export interface Reopened { rev: number | undefined; recorded: number[]; failures: string[] }
interface NthWrite { files: string; n: number }
export interface Refused extends NthWrite { path: string; blob: Blob | undefined; outcome: string; said: string; reopened: Reopened }

function builtShim(): string {
  expect(process.platform, 'BLOCKED: the save shim preloads on Linux only').toBe('linux');
  const out = join(tempDir(), 'saveshim.so');
  execFileSync('cc', ['-shared', '-fPIC', '-O1', '-U_FORTIFY_SOURCE', '-o', out, join(SUITE, 'shim/saveshim.c'), '-ldl'], { stdio: ['ignore', 'pipe', 'pipe'] });
  return out;
}

function homeWith(base: string): Home {
  const home = makeHome();
  cpSync(base, home.root, { recursive: true, filter: (from) => !from.endsWith('-shm') && !lstatSync(from).isSocket() });
  return home;
}

const dropHome = (home: Home): void => rmSync(home.tmp, { recursive: true, force: true });

async function withSession<T>(home: Home, hub: Hub, work: string, use: (stand: Stand) => Promise<T>): Promise<T> {
  const stand = Stand.start(home.home, work, 'claude-code', SESSION);
  try {
    await stand.establish({ pid: hub.pid, home: home.home, socket: hub.socket, child: hub.child, output: hub.output });
    await t26.initialize(stand);
    await showSchema(stand);
    return await use(stand);
  } finally {
    try { process.kill(stand.pid, 'SIGTERM'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
  }
}

async function shown(stand: Stand, document: JsonObject): Promise<{ outcome: string; said: string; reply: JsonObject }> {
  const call: Line = { doc: DOC, document, include: ['issues'] };
  const answered = await t26.callTool(stand, 'deep_show', showArgs(call, await showSchema(stand)));
  const reply = isObject(answered.value as JsonValue) ? answered.value as JsonObject : {};
  return { outcome: String(reply['outcome'] ?? 'an error'), said: show(answered.reply, 1500), reply };
}

export function builtMacShim(): string {
  const out = join(tempDir(), 'macsyncshim.dylib');
  execFileSync('cc', ['-dynamiclib', '-O1', '-o', out, join(SUITE, 'shim/macsyncshim.c')], { stdio: ['ignore', 'pipe', 'pipe'] });
  return out;
}

export async function savedFirstRevision(build = builtShim): Promise<Saved> {
  const shim = build();
  const home = makeHome();
  mkdirSync(home.root, { mode: 0o700 });
  const work = join(home.tmp, 'work');
  mkdirSync(work);
  const revisions = twoRevisionsIn(home.root, home.tmp);
  const hub = await startHub(home, {});
  try {
    const first = await withSession(home, hub, work, (stand) => shown(stand, revisions.first));
    expect([first.outcome, first.reply['rev']], `closure.scene is presented at revision 1: ${first.said}`).toEqual(['presented', 1]);
  } finally {
    await stopHub(hub);
  }
  return { base: home.root, work, shim, revisions };
}

interface ShimFiles { state: string; log: string; data: string; env: Record<string, string> }
function shimFilesFor(saved: Saved, home: Home): ShimFiles {
  const [state, log, data] = [join(home.tmp, 'shim.state'), join(home.tmp, 'shim.log'), join(home.tmp, 'shim.data')];
  writeFileSync(state, Buffer.alloc(NUMBERED_FILES.at + NUMBERED_FILES.bytes));
  writeFileSync(log, '');
  return { state, log, data, env: { [process.platform === 'darwin' ? 'DYLD_INSERT_LIBRARIES' : 'LD_PRELOAD']: saved.shim, UV_USE_IO_URING: '0', SAVE_SHIM_STATE: state, SAVE_SHIM_LOG: log, SAVE_SHIM_DATA: data, SAVE_SHIM_ROOT: home.root } };
}
function setNumbering(state: string, armed: boolean, failing?: NthWrite): void {
  const files = Buffer.alloc(NUMBERED_FILES.bytes);
  files.write(failing?.files ?? '');
  const numbers = Buffer.alloc(24);
  numbers.writeBigInt64LE(BigInt(failing?.n ?? 0), 16);
  const fd = openSync(state, 'r+');
  writeSync(fd, numbers, 0, 24, 0);
  writeSync(fd, files, 0, files.length, NUMBERED_FILES.at);
  if (armed) { numbers.writeBigInt64LE(1n, 0); writeSync(fd, numbers, 0, 8, 0); }
  closeSync(fd);
}
const mark = (log: string, name: string): void => appendFileSync(log, `N\t${name}\n`);

async function untilQuiet(log: string): Promise<void> {
  let size = -1;
  await vi.waitFor(() => {
    const before = size;
    size = statSync(log).size;
    if (size !== before) throw Error('BLOCKED: the hub kept writing for 60 s before the patch was sent');
  }, { interval: QUIET_MS, timeout: 60_000 });
}

async function patchedUnderShim(saved: Saved, failing?: NthWrite): Promise<Patched> {
  const home = homeWith(saved.base);
  const files = shimFilesFor(saved, home);
  const hub = await startHub(home, files.env);
  let said = { outcome: 'an error', said: '' };
  try {
    await withSession(home, hub, saved.work, async (stand) => {
      await untilQuiet(files.log);
      setNumbering(files.state, true, failing);
      mark(files.log, 'placing');
      for (const added of saved.revisions.added) spawnSync(NODE, [join(SUITE, 'place.mjs'), added.file, fileOf(join(home.root, 'evidence'), added.sha256)], { env: childEnv(home, files.env), stdio: 'ignore' });
      mark(files.log, 'sent');
      said = await shown(stand, saved.revisions.second).catch((error: unknown) => ({ outcome: 'an error', said: String(error) }));
      mark(files.log, 'answered');
      setNumbering(files.state, false);
    });
  } finally {
    await stopHub(hub);
  }
  return { home, ops: readOps(files.log, files.data), outcome: said.outcome, said: said.said, hubPid: hub.pid };
}

export async function recordedPatch(saved: Saved): Promise<Patched> {
  const patched = await patchedUnderShim(saved);
  expect(patched.outcome, `closure.scene's revision 2 is presented when no write fails: ${patched.said}`).toBe('presented');
  return patched;
}

const markAt = (ops: readonly Op[], name: string): number => {
  const at = ops.findIndex((op) => op.kind === 'mark' && op.name === name);
  if (at < 0) throw Error(`BLOCKED: the shim's log has no mark ${name}`);
  return at;
};

export function syncsBeforeTheReply(patched: Patched): string[] {
  const { ops, hubPid } = patched;
  const [sent, answered] = [markAt(ops, 'sent'), markAt(ops, 'answered')];
  const reply = ops.findLastIndex((op, k) => k > sent && k < answered && op.kind === 'answer' && op.pid === hubPid);
  if (reply < 0) throw Error('BLOCKED: the shim never saw the hub write its reply to the patch');
  if (!ops.slice(0, sent).concat(ops.slice(answered)).some((op) => op.kind === 'sync')) throw Error("BLOCKED: the shim saw no sync in the hub's whole run, so it doesn't see the hub's syncs");
  return ops.slice(sent, reply).flatMap((op) => (op.kind === 'sync' ? [`${op.op} of ${op.path}`] : []));
}

const readIfThere = (path: string): Buffer | undefined => (existsSync(path) ? readFileSync(path) : undefined);

function brokenBlob(evidence: string, sha: string): string | undefined {
  const bytes = readIfThere(fileOf(evidence, sha));
  if (!bytes) return 'is missing';
  return sha256Of(bytes) === sha ? undefined : `holds ${bytes.length} bytes that don't match its hash`;
}

function listingIn(evidence: string, sha: string): JsonObject | undefined {
  const bytes = readIfThere(fileOf(evidence, sha));
  if (!bytes || bytes[0] !== 0x7b || sha256Of(bytes) !== sha) return undefined;
  const value = JSON.parse(bytes.toString('utf8')) as JsonValue;
  return isObject(value) && Array.isArray(value['entries']) && typeof value['count'] === 'number' ? value : undefined;
}

function brokenPack(root: string, base: string, name: string): string | undefined {
  const file = join('packs', `${sha256Of(Buffer.from(name))}.json`);
  const [held, first] = [readIfThere(join(root, file)), readIfThere(join(base, file))];
  return held && first && held.equals(first) ? undefined : 'is not in the pack store as it was installed';
}

function entryFailures(root: string, base: string, rev: number, evidence: readonly string[], document: string): string[] {
  const store = join(root, 'evidence');
  const what = `revision ${rev} is current`;
  const broken = evidence.flatMap((sha) => { const how = brokenBlob(store, sha); return how ? [`${what}, and ${sha === document ? 'its stored document' : 'a blob its event names'}, ${sha}, ${how}`] : []; });
  const listings = evidence.filter((sha) => sha !== document).map((sha) => listingIn(store, sha)).filter((listing): listing is JsonObject => listing !== undefined);
  if (listings.length !== 1) return [...broken, `${what}, and its event names ${listings.length} closure listings that read back whole, not 1`];
  const entries = arr(listings[0]!['entries'], 'the listing: entries').map((entry, k) => obj(entry, `entries[${k}]`));
  const lost = entries.flatMap((entry) => {
    const [role, name, sha] = ['role', 'name', 'sha256'].map((field) => str(entry[field], `an entry's ${field}`)) as [string, string, string];
    const how = role === 'pack' ? brokenPack(root, base, name) : brokenBlob(store, sha);
    return how ? [`${what}, and its ${role} ${name}, ${sha}, ${how}`] : [];
  });
  return [...broken, ...lost, ...(entries.length === ENTRIES[rev] ? [] : [`${what} and lists ${entries.length} entries, not ${ENTRIES[rev]}`])];
}

async function reopened(home: Home, base: string): Promise<Reopened> {
  let hub: Hub;
  try { hub = await startHub(home, {}); } catch (error) { return { rev: undefined, recorded: [], failures: [`the hub doesn't start again: ${String(error).slice(0, 600)}`] }; }
  const asked: t26.Hub = { pid: hub.pid, home: home.home, socket: hub.socket, child: hub.child, output: hub.output };
  try {
    const recorded = aboutDoc(await t26.events(asked), DOC).filter((event) => event.kind === 'doc.patched');
    const revs = recorded.map((event) => Number(event.data['rev']));
    const newest = recorded.at(-1);
    const rev = newest && Number(newest.data['rev']);
    if (!newest || rev === undefined || !(rev in ENTRIES)) return { rev, recorded: revs, failures: [`neither revision 1 nor revision 2 is current: the record holds revisions ${revs.join(', ') || 'none'}`] };
    const hash = String(newest.data['hash']);
    const evidence = (newest as unknown as { evidence?: string[] }).evidence ?? [];
    const opened = await readDoc({ home: home.home, hub: asked, sessions: [] }, DOC).then(
      (read) => (read.rev === rev && read.hash === hash ? [] : [`the record's newest revision is ${rev} at ${hash}, and the canvas core opens revision ${read.rev} at ${read.hash}`]),
      (error: unknown) => [`revision ${rev}, ${hash}, is the record's newest and the canvas core doesn't open it: ${String(error).slice(0, 400)}`],
    );
    return { rev, recorded: revs, failures: [...opened, ...entryFailures(home.root, base, rev, evidence, hash)] };
  } finally {
    await stopHub(hub);
  }
}

async function eachOf<T, R>(list: readonly T[], run: (one: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  const lane = async (): Promise<void> => { while (next < list.length) { const k = next++; out[k] = await run(list[k]!); } };
  await Promise.all(Array.from({ length: HUBS_AT_ONCE }, lane));
  return out;
}

const isJudged = (path: string): boolean => path.startsWith('evidence/') || path === 'ledger.db' || path === 'ledger.db-wal';

export interface Cuts { current: Record<string, number>; failures: string[] }
export async function reopenedAfterEachCut(saved: Saved, patched: Patched): Promise<Cuts> {
  const replay = new Replay(saved.base, patched.home.root);
  const disks = disksAfterEachCut(replay, patched.ops, markAt(patched.ops, 'placing'));
  const unseen = replay.unseenIn(patched.home.root, isJudged);
  if (unseen.length) throw Error(`BLOCKED: the shim didn't see how ${unseen.slice(0, 5).join(', ')} came to hold what it holds, so no cut can be judged`);
  if (disks.length > MOST_WRITES) throw Error(`INCONCLUSIVE: the cuts leave ${disks.length} different disks, past the ${MOST_WRITES} this suite reopens`);
  const judged = await eachOf(disks, async (disk: Disk) => {
    const home = makeHome();
    layDisk(disk, home.root, patched.home.root);
    const { rev, failures } = await reopened(home, saved.base);
    dropHome(home);
    return { rev, failures: failures.map((failure) => `${disk.cut.replaceAll(patched.home.root, '<hub>')}: ${failure}`) };
  });
  const current: Record<string, number> = {};
  for (const { rev } of judged) current[String(rev)] = (current[String(rev)] ?? 0) + 1;
  console.log(`#1790 save: ${disks.length} different disks after ${patched.ops.length} steps; current revision, by count: ${JSON.stringify(current)}`);
  return { current, failures: judged.flatMap((one) => one.failures) };
}

function jsonIn(bytes: Buffer): JsonValue | undefined {
  if (bytes[0] !== 0x7b) return undefined;
  try { return JSON.parse(bytes.toString('utf8')) as JsonValue; } catch { return undefined; }
}

function blobWrittenBy(saved: Saved, bytes: Buffer): Blob | undefined {
  const { added } = saved.revisions;
  const asset = added.find((one) => one.bytes.includes(bytes));
  if (asset) return asset;
  const value = jsonIn(bytes);
  if (!isObject(value)) return undefined;
  const isListing = Array.isArray(value['entries']) && value['doc'] === DOC && value['rev'] === 2;
  const isDocument = isObject(value['items']) && isObject(value['assets']) && bytes.includes(added[0]!.sha256);
  return isDocument || isListing ? { what: isDocument ? DOCUMENT : LISTING, sha256: sha256Of(bytes), bytes } : undefined;
}

function blobsOfSecondRevision(saved: Saved, patched: Patched): Blob[] {
  const store = join(patched.home.root, 'evidence');
  const written = patched.ops.flatMap((op) => (op.kind === 'write' && existsSync(fileOf(store, sha256Of(op.bytes))) ? [blobWrittenBy(saved, op.bytes)] : []));
  const named = (what: string): Blob => {
    const found = written.find((blob) => blob?.what === what);
    if (!found) throw Error(`BLOCKED: the shim saw no write of revision 2's ${what}`);
    return found;
  };
  return [named(DOCUMENT), named(LISTING), ...saved.revisions.added];
}

export function blobsNotSyncedBeforeTheRecord(saved: Saved, patched: Patched): string[] {
  const { ops, home } = patched;
  const blobs = blobsOfSecondRevision(saved, patched);
  const ledger = [join(home.root, 'ledger.db-wal'), join(home.root, 'ledger.db')];
  const toTheDrive = (op: Op): op is Extract<Op, { kind: 'sync' }> => op.kind === 'sync' && op.op === 'F_FULLFSYNC';
  const recorded = ops.findIndex((op, k) => k > markAt(ops, 'sent') && op.kind === 'write' && ledger.includes(op.path) && op.bytes.includes(blobs[0]!.sha256));
  const durable = ops.findIndex((op, k) => recorded >= 0 && k > recorded && toTheDrive(op) && ledger.includes(op.path));
  if (durable < 0) throw Error("BLOCKED: the shim saw no F_FULLFSYNC of the record after revision 2's event was written to it");
  const before = ops.slice(0, durable);
  const isSynced = (from: number, is: (op: Extract<Op, { kind: 'sync' }>) => boolean): boolean =>
    before.some((op, k) => k > from && toTheDrive(op) && is(op) && before.some((ended) => ended.kind === 'synced' && ended.id === op.id));
  return blobs.flatMap((blob) => {
    const path = fileOf(join(home.root, 'evidence'), blob.sha256);
    const named = before.findLastIndex((op) => op.kind === 'rename' && op.to === path);
    const rename = before[named];
    const paths = [path, ...(rename?.kind === 'rename' ? [rename.from] : [])];
    const written = before.findLastIndex((op) => op.kind === 'write' && paths.includes(op.path));
    const write = before[written];
    if (write?.kind !== 'write') return [`${blob.what}, ${blob.sha256}, isn't written before the record's sync that makes revision 2 durable`];
    return [
      ...(isSynced(written, (op) => op.ino === write.ino) ? [] : [`${blob.what}, ${blob.sha256}, has no F_FULLFSYNC before the record's that makes revision 2 durable`]),
      ...(isSynced(Math.max(named, written), (op) => op.path === dirname(path)) ? [] : [`the folder of ${blob.what}, ${blob.sha256}, has no F_FULLFSYNC before the record's that makes revision 2 durable`]),
    ];
  });
}

function filesLike(path: string): string {
  const folders = path.split('/');
  const name = folders.pop()!;
  if (folders.length > 1) return [folders[0], ...folders.slice(1).map(() => '*'), '*'].join('/');
  return [...folders, name.startsWith('.') ? '.*' : name].join('/');
}

function writesByFiles(patched: Patched): Map<string, number> {
  const { ops, home } = patched;
  const counts = new Map<string, number>();
  for (const op of ops.slice(markAt(ops, 'placing'), markAt(ops, 'answered'))) {
    if (op.kind !== 'write' || op.path.endsWith('-shm')) continue;
    const files = filesLike(op.path.slice(home.root.length + 1));
    counts.set(files, (counts.get(files) ?? 0) + 1);
  }
  return counts;
}

async function patchedWithWriteFailing(saved: Saved, failing: NthWrite): Promise<Refused | undefined> {
  for (let hubs = 0; hubs < HUBS_TRIED; hubs++) {
    const run = await patchedUnderShim(saved, failing);
    const refused = run.ops.find((op) => op.kind === 'refused');
    const again = refused && await reopened(run.home, saved.base);
    dropHome(run.home);
    if (!refused || !again) continue;
    const path = refused.path.slice(run.home.root.length + 1);
    return { ...failing, path, blob: path.startsWith('evidence/') ? blobWrittenBy(saved, refused.bytes) : undefined, outcome: run.outcome, said: run.said, reopened: again };
  }
  return undefined;
}

async function patchedWithLaterWritesFailing(saved: Saved, files: string, recorded: number): Promise<Refused[]> {
  const later: Refused[] = [];
  for (let n = recorded + 1; n <= MOST_WRITES; n++) {
    const run = await patchedWithWriteFailing(saved, { files, n });
    if (!run) return later;
    later.push(run);
  }
  throw Error(`INCONCLUSIVE: the patch makes more than ${MOST_WRITES} writes to ${files}, past what this suite fails one by one`);
}

export async function patchedWithEachWriteFailing(saved: Saved, patched: Patched): Promise<Refused[]> {
  const counts = [...writesByFiles(patched)];
  const writes = counts.flatMap(([files, count]) => Array.from({ length: count }, (_, k): NthWrite => ({ files, n: k + 1 })));
  if (writes.length > MOST_WRITES) throw Error(`INCONCLUSIVE: the patch makes ${writes.length} writes, past the ${MOST_WRITES} this suite fails one by one`);
  const runs = await eachOf(writes, (failing) => patchedWithWriteFailing(saved, failing));
  const later = await eachOf(counts, ([files, count]) => patchedWithLaterWritesFailing(saved, files, count));
  const refused = [...runs.filter((run): run is Refused => run !== undefined), ...later.flat()];
  const never = blobsOfSecondRevision(saved, patched).map((blob) => blob.what).filter((what) => !refused.some((run) => run.blob?.what === what));
  const unreached = writes.filter((_, k) => !runs[k]).map(({ files, n }) => `${n} to ${files}`);
  console.log(`#1790 save: recorded writes before the reply, by file: ${JSON.stringify(Object.fromEntries(counts))}; ${refused.length} made to fail; not reached in ${HUBS_TRIED} hubs: ${unreached.join(', ') || 'none'}; the blob writes among those failed: ${refused.flatMap((run) => (run.blob ? [`${run.n} to ${run.files} ${run.blob.what}`] : [])).join(', ')}`);
  if (never.length) throw Error(`INCONCLUSIVE: no failing write hit ${never.join(', ')}`);
  return refused;
}

export const reopenFailures = (runs: readonly Refused[]): string[] => runs.flatMap((run) => run.reopened.failures.map((failure) => `write ${run.n} to ${run.files}, of ${run.path}, failed: ${failure}`));

export function answerFailures(runs: readonly Refused[]): string[] {
  return runs.flatMap((run) => {
    if (!run.blob) return [];
    const what = `the patch to revision 2 of doc:${DOC}, whose ${run.blob.what}, ${run.blob.sha256}, failed to be written at write ${run.n} to ${run.files},`;
    return [
      ...(SAYS_IT_IS_SAVED.includes(run.outcome) ? [`${what} is answered ${run.outcome}: ${run.said}`] : []),
      ...(run.reopened.recorded.includes(2) ? [`${what} has a doc.patched event in the record`] : []),
    ];
  });
}
