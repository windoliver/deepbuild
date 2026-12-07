import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  CHECKOUT, CLI, NODE, ROLLBACK_MS, assert, call, current, deep, ended, events, fiveAndTick, hello, hook, hubStarts, launch, launchd, lines, makeBuild, promote,
  rollbacks, sandbox, session, sha7, shown, starts, tick, turn, unrecorded, until, wait, watchStatus, watched,
} from '../1334-redraft-2570/helpers.mjs';

export * from '../1334-redraft-2570/helpers.mjs';

export const PLANTED_SCHEMA = 2;
const RECORD_SOURCE = join(CHECKOUT, 'packages', 'record', 'dist', 'index.js');
const AT_ONE = 'const SCHEMA_VERSION = 1;';
const SCHEMA_TWO = pathToFileURL(fileURLToPath(new URL('./fixtures/schema-two.mjs', import.meta.url))).href;
const quoted = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
export const shownHome = (box, text) => String(text).split(box.home).join('~').split(box.dir).join('<tmp>');

export function makeSchemaMovingBuild(box, commit) {
  assert.ok(read(RECORD_SOURCE).includes(AT_ONE), `BLOCKED: the built record (${RECORD_SOURCE}) holds no "${AT_ONE}", so no build can be planted that moves it`);
  const build = makeBuild(box, 'schema', commit, 'misjudge');
  const program = join(build.folder, 'bin', 'deep');
  const run = `exec ${JSON.stringify(NODE)} ${JSON.stringify(CLI)}`;
  const text = read(program);
  assert.ok(text.includes(run), `BLOCKED: the planted bin/deep doesn't run this checkout's CLI as ${run}`);
  writeFileSync(program, text.replace(run, `T4586_SCHEMA_MOVED=${JSON.stringify(schemaLoadsFile(box))}\nexport T4586_SCHEMA_MOVED\nexec ${JSON.stringify(NODE)} --import ${JSON.stringify(SCHEMA_TWO)} ${JSON.stringify(CLI)}`));
  return build;
}

const schemaLoadsFile = (box) => join(box.dir, 'schema-two-loads.jsonl');
export const schemaLoads = (box) => lines(schemaLoadsFile(box));

export function recordAt(box, file) {
  if (!existsSync(file)) return { file, missing: true };
  const dir = mkdtempSync(join(box.dir, 'read-'));
  const copy = join(dir, 'ledger.db');
  copyFileSync(file, copy);
  if (existsSync(`${file}-wal`)) copyFileSync(`${file}-wal`, `${copy}-wal`);
  const db = new DatabaseSync(copy);
  try {
    const has = (table) => db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(table) !== undefined;
    const schema = has('meta') ? Number(db.prepare("SELECT value FROM meta WHERE key = 'schema'").get()?.value) : undefined;
    const ids = has('events') ? db.prepare('SELECT id FROM events').all().map((row) => row.id) : [];
    return { file, schema, ids };
  } catch (error) {
    return { file, unreadable: String(error) };
  } finally {
    db.close();
  }
}

export function ledgersUnder(root) {
  const found = [];
  const walk = (dir) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && !(dir === root && entry.name === 'versions')) walk(path);
      else if (entry.isFile() && entry.name === 'ledger.db') found.push(path);
    }
  };
  walk(root);
  return found;
}

export function hubRunsSince(box, since) {
  return starts(box).filter((s) => s.args === 'hub run' && s.t >= since);
}

async function killOnceTheNewBuildIsIn(child, box, commit, name) {
  let over = false;
  child.done.then(() => { over = true; });
  const switched = () => current(box)?.commit === commit;
  const started = () => hubStarts(box, name).length > 0;
  for (const deadline = Date.now() + 900_000; !over && Date.now() < deadline; await wait(20)) {
    if (!switched() && !started()) continue;
    const at = { t: Date.now(), switched: switched(), started: started() };
    try { process.kill(child.pid, 'SIGKILL'); } catch (error) { at.error = String(error); }
    return at;
  }
  return undefined;
}

async function startTheHubAgain(box, fx) {
  await wait(5000);
  const was = await until(() => hello(box, 1000), 60_000, 500);
  let pid;
  if (was) try { pid = (await call(box, 'hub.health')).pid; } catch { pid = undefined; }
  if (typeof pid === 'number') try { process.kill(pid, 'SIGKILL'); } catch { pid = undefined; }
  await until(async () => !(await hello(box, 500)), 30_000, 250);
  const at = Date.now();
  const run = await deep(box, ['hub', 'start'], { cwd: fx.mac });
  const now = await until(() => hello(box, 1000), 120_000, 500);
  return { at, was: was ? { start: was.start, pid } : undefined, run, now };
}

export async function killedPromotionScene(t) {
  const box = await sandbox(t);
  const fx = watched(box);
  const o = { box, fx };
  o.tick1 = await tick(box, fx);
  o.watch1 = await watchStatus(box, fx);
  o.good = makeBuild(box, 'good', fx.c1, 'good');
  o.first = await ended(promote(box, fx, o.good), 900_000);
  o.firstHello = await hello(box, 5000);
  if (o.first.status !== 0 || !o.firstHello) return o;
  o.second = await fiveAndTick(box, fx);
  o.c2 = o.second.head;
  o.planted = makeBuild(box, 'misjudge', o.c2, 'misjudge');
  const child = promote(box, fx, o.planted);
  o.kill = await killOnceTheNewBuildIsIn(child, box, o.c2, 'misjudge');
  o.promoted = await ended(child, 60_000);
  o.restart = await startTheHubAgain(box, fx);
  const settled = async () => {
    if (!(await hello(box, 1000)) || current(box)?.commit !== fx.c1 || hubRunsSince(box, o.restart.at).at(-1)?.build !== 'good') return false;
    const all = await events(box).catch(() => undefined);
    return all && rollbacks(all).length > 0;
  };
  o.settled = await until(settled, 2 * ROLLBACK_MS, 1000);
  await wait(3000);
  o.current = current(box);
  o.hello = await hello(box, 5000);
  o.after = o.hello ? await events(box).catch(() => undefined) : undefined;
  o.hubRuns = hubRunsSince(box, o.restart.at);
  return o;
}

async function promoteFromAnotherTerminal(t, box, fx, build) {
  const dir = join(box.dir, `promote-${build.name}`);
  mkdirSync(dir, { recursive: true });
  const at = (name) => quoted(join(dir, name));
  const command = `${quoted(NODE)} ${quoted(CLI)} hub promote ${quoted(build.folder)} >${at('out')} 2>${at('err')}`;
  const outer = launch(box, ['/bin/sh', '-c', `(while kill -0 $$ 2>/dev/null; do sleep 0.02; done; ${command} & echo $! >${at('pid')}; wait $!; echo $? >${at('status')}) </dev/null >/dev/null 2>&1 &`], { cwd: fx.mac });
  await ended(outer, 30_000);
  const finished = () => read(join(dir, 'status')).trim() !== '';
  const pid = await until(() => Number(read(join(dir, 'pid')).trim()) || undefined, 30_000, 50);
  const stop = () => { if (pid && !finished()) try { process.kill(pid, 'SIGKILL'); } catch { return; } };
  t.after(async () => stop());
  if (!(await until(finished, 900_000, 500))) stop();
  const status = read(join(dir, 'status')).trim();
  return { status: status === '' ? null : Number(status), signal: null, stdout: read(join(dir, 'out')), stderr: read(join(dir, 'err')), pid };
}

export async function schemaMovingScene(t) {
  const box = await sandbox(t);
  const fx = watched(box);
  const o = { box, fx };
  o.tick1 = await tick(box, fx);
  o.watch1 = await watchStatus(box, fx);
  o.good = makeBuild(box, 'good', fx.c1, 'good');
  o.first = await ended(promote(box, fx, o.good), 900_000);
  o.firstHello = await hello(box, 5000);
  if (o.first.status !== 0 || !o.firstHello) return o;
  o.s = session(box);
  o.s.started = await hook(box, o.s, 'SessionStart');
  o.s.first = await turn(box, o.s, 'before');
  o.s.recorded = await until(async () => { const all = await events(box).catch(() => undefined); return all && !unrecorded(all, o.s).length; }, 60_000, 1000);
  o.second = await fiveAndTick(box, fx);
  o.c2 = o.second.head;
  o.planted = makeSchemaMovingBuild(box, o.c2);
  o.before = await events(box).catch(() => []);
  o.promoted = await promoteFromAnotherTerminal(t, box, fx, o.planted);
  o.plantedAt = starts(box).find((s) => s.build === 'schema')?.t;
  o.schemaLoads = schemaLoads(box);
  const recordReads = async () => ((await hello(box, 1000)) && (await events(box).catch(() => undefined))) || undefined;
  o.working = await until(recordReads, 60_000, 1000);
  if (o.working) {
    await until(async () => { const all = await events(box).catch(() => undefined); return all && rollbacks(all).length > 0; }, 30_000, 1000);
    o.after = await events(box).catch(() => undefined);
  }
  o.current = current(box);
  o.hubRuns = hubRunsSince(box, o.plantedAt ?? Infinity);
  o.live = recordAt(box, join(box.root, 'ledger.db'));
  o.others = ledgersUnder(box.root).filter((file) => file !== join(box.root, 'ledger.db')).map((file) => recordAt(box, file));
  o.hubLog = read(join(box.root, 'logs', 'hub.log')).split('\n').filter((line) => /schema/.test(line)).slice(-3).join('\n');
  return o;
}

export function promotedBefore(o, id) {
  const { fx } = o;
  assert.ok(o.tick1.status === 0 && o.watch1.state === 'open', `BLOCKED: ${id} main watch didn't pass c1 ${sha7(fx.c1)}, so nothing could be promoted: ${shown(o.tick1)}\n${o.watch1.line}`);
  assert.ok(o.first.status === 0 && o.firstHello, `BLOCKED: ${id} the first promotion, of a build of ${sha7(fx.c1)} that main watch passed, didn't leave a hub answering: ${shown(o.first)}`);
  assert.equal(o.second?.status.state, 'open', `BLOCKED: ${id} main watch didn't pass c2 after five landings: ${shown(o.second?.run)}`);
}

export const toldOf = (o) => shownHome(o.box, [
  `deep hub promote of ${o.c2}: ${shown(o.promoted)}`,
  `planted bin/deep runs (build, ms, args): ${starts(o.box).map((s) => `${s.build} ${s.t} ${s.args}`).join('; ')}`,
  `launchd stand-in (event, ms): ${launchd(o.box).map((e) => `${e.event}${e.code !== undefined ? ` ${e.code}` : ''}${e.signal ? ` ${e.signal}` : ''} ${e.t}`).join('; ')}`,
  `versions/current: ${JSON.stringify(o.current)}`,
].join('\n'));

export const ledgersSaid = (o) => [o.live, ...(o.others ?? [])].map((r) => `${relative(o.box.root, r.file)}: ${r.missing ? 'missing' : r.unreadable ?? `schema ${r.schema}, ${r.ids.length} events`}`).join('; ');
