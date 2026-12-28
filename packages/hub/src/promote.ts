// `deep hub promote <build folder>` (#1334): the run's own hub and hooks run from a promoted build in a versioned
// folder, ~/.deepbuild/versions/<commit>/, through the `current` link the login service names, never from a worktree,
// a checkout or a temporary path. Run in the checkout main watch (#1333) watches: only the commit of its last clean
// run is promoted, and never while it reads main red. The promotion waits for a drain (the run's starts pause and its
// turns finish), then `current` switches, the hub restarts (#1865), the login service starts the new build, which
// reconciles, and a health check has that hub judge one fixture claim. A build that doesn't answer, doesn't stay up or
// reads the claim wrong is rolled back: the last good build comes back by itself and records one notice naming the
// promoted commit.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { installedPrograms, installedRoot, type Root, rootOf, rootToken } from './paths.js';
import { control, helloAt, startService } from './service.js';
import { startOf } from './wire.js';
import { PROMOTE_RESTARTS, readBudget, RESTARTS, spentWhy } from './restart-budget.js';
import { endPromotion, inNow, promoterRuns, readPromotion, recordCopy, switchTo, versionsOf, writePromotion, type Promotion } from './promotion.js';

const USAGE = 'Usage: deep hub promote <build folder>';
/** How long a build's hub has to answer once started, with a last good build to come back to: short enough that it answers again within 60 s. */
const UP_MS = 25_000;
/** With none to come back to, or for the build that comes back: as long as a slow start takes. */
const SLOW_UP_MS = 120_000;
/** How long a hub that judged the fixture claim must keep its start ID to count as staying up. */
const STAY_MS = 5_000;
/** The promoted builds kept for a rollback, the one in among them. */
const KEEP = 3;
/** What the health check's fixture claim reads on a good build (core.ts, healthClaim). */
const EXPECTED = 'PASS';
const NOTICE_MS = 30_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const refused = (text: string, code = 1): number => { process.stderr.write(`deep hub promote: ${text}\n`); return code; };

/** `deep hub promote <folder>`: exit 0 promoted, 1 refused or rolled back, 2 a usage error, 3 the hub couldn't be reached. */
export async function promoteCommand(args: readonly string[]): Promise<number> {
  if (args.length !== 1 || args[0]!.startsWith('-')) return refused(USAGE, 2);
  const from = resolve(args[0]!);
  let commit: unknown;
  try { commit = (JSON.parse(readFileSync(join(from, 'build.json'), 'utf8')) as { commit?: unknown }).commit; } catch (error) { return refused(`${from} holds no readable build.json: ${message(error)}`, 2); }
  if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) return refused(`${from}'s build.json names no commit as 40 hex digits: ${JSON.stringify(commit)}`, 2);
  const missing = ['bin/deep', 'bin/deep-hook'].filter((p) => !existsSync(join(from, p)));
  if (missing.length) return refused(`${from} is no build: it has no ${missing.join(' or ')}`, 2);

  // Main watch's gate, read in the checkout it watches: landings open, and this commit its last clean run.
  if (!existsSync('scripts/main-watch.mjs')) return refused('run it in the checkout main watch watches: there is no scripts/main-watch.mjs here');
  const watch = spawnSync(process.execPath, ['scripts/main-watch.mjs', 'status'], { encoding: 'utf8' });
  if (watch.status !== 0) return refused(`main watch reads main red here, so nothing is promoted: ${watch.stdout.split('\n')[0] || watch.stderr.trim()}`);
  const clean = /^last clean run: ([0-9a-f]{40})$/m.exec(watch.stdout)?.[1];
  if (clean !== commit) return refused(`${commit} isn't a commit main watch passed, so it isn't promoted: its last clean run here is ${clean ?? 'none yet'}`);

  const root = rootOf(installedRoot());
  const versions = versionsOf(root);
  const abandoned = readPromotion(versions);
  if (abandoned && !(await promoterRuns(abandoned))) {
    if (inNow(versions) === abandoned.commit) switchTo(versions, abandoned.previous);
    const back = (await restart(root)) ?? (await up(root, SLOW_UP_MS, false));
    return refused(`${commit} isn't promoted: the promotion of ${abandoned.commit} ended before its health check answered, and ${back ? `${abandoned.previous} didn't come back: ${back}` : `${abandoned.previous}, the last good build, is back`}; run deep hub promote again`, back ? 3 : 1);
  }
  const previous = inNow(versions);
  if (previous === commit) { process.stdout.write(`deep hub promote: ${commit} is already the build in\n`); return 0; }
  // The restart budget (#2973): a promotion may need two restarts, to the new build and back, so it starts only with
  // room for both, before anything changes. A hub from before #2973 reports none, and keeps no budget.
  const short = await shortOfRestarts(root);
  if (short) return refused(`${commit} isn't promoted: ${short}`);
  mkdirSync(versions, { recursive: true, mode: 0o700 });
  rmSync(join(versions, commit), { recursive: true, force: true });
  cpSync(from, join(versions, commit), { recursive: true });

  // The drain: no session starts, and the running turns finish while the hub keeps serving them. It is a lease the
  // hub lets lapse 30 s after the last renewal (#2974), held as this process so it shows whose it is; renewed each
  // second here, and lifted when the promotion is stopped or fails before the hub restarts.
  const started = await startOf(process.pid);
  const me = started ? { pid: process.pid, start: started } : undefined;
  const lift = () => control(root.socket, rootToken(root), 'hub.drain', { on: false }, 10_000, 10_000, me).catch(() => undefined);
  let renewal: Promise<unknown> = Promise.resolve();
  const renew = () => (renewal = control(root.socket, rootToken(root), 'hub.drain', {}, 10_000, 10_000, me));
  // The build that was in names `current` again, when this stops or the hub doesn't restart.
  let switched = false;
  let promotion: Promotion | undefined;
  const putBack = () => { if (previous) switchTo(versions, previous); else rmSync(join(versions, 'current'), { force: true }); };
  const rollingBack = (why: string) => { if (promotion) writePromotion(versions, { ...promotion, why }); };
  // Once stopped, the lift waits for a renewal under way, and none follows it: the loop parks until the exit. Up to
  // the restart, a stop also puts back the build that was in. A stopped promotion failed, so it exits 1 (exit.code@1).
  let stopping = false;
  const park = () => new Promise<never>(() => undefined);
  const interrupted = () => { stopping = true; void renewal.catch(() => undefined).then(() => { if (switched) { rollingBack('deep hub promote was stopped before its health check answered'); putBack(); } }).then(lift).finally(() => process.exit(1)); };
  const unhook = () => { process.removeListener('SIGINT', interrupted); process.removeListener('SIGTERM', interrupted); };
  process.once('SIGINT', interrupted);
  process.once('SIGTERM', interrupted);
  try {
    if (await helloAt(root.socket)) {
      for (let told = false; ;) {
        if (stopping) await park();
        const { turns } = await renew();
        if (stopping) await park();
        if (!turns) break;
        if (!told) process.stdout.write(`deep hub promote: waiting for ${String(turns)} running turn(s) to finish before the hub restarts on ${commit}\n`);
        told = true;
        await sleep(1000);
      }
    }
  } catch (error) {
    unhook();
    await lift();
    return refused(`the hub couldn't be drained, so ${commit} isn't promoted: ${message(error)}`, 3);
  }
  // Read again once drained: a token holder may have spent restarts while the turns finished.
  const late = await shortOfRestarts(root);
  if (late) {
    unhook();
    await lift();
    return refused(`${commit} isn't promoted: ${late}`);
  }
  if (previous) {
    let record: string | undefined;
    if (await helloAt(root.socket)) {
      record = recordCopy(versions);
      rmSync(record, { recursive: true, force: true });
      try {
        await control(root.socket, rootToken(root), 'record.backup', { folder: record }, 30_000, 600_000);
      } catch (error) {
        unhook();
        await lift();
        return refused(`${commit} isn't promoted: the record couldn't be copied before its first write: ${message(error)}`, 3);
      }
    }
    promotion = { commit, previous, pid: process.pid, start: started ? Date.parse(started) : 0, ...(record ? { record } : {}) };
    writePromotion(versions, promotion);
  }
  // `current` first, then a restart on the token alone (#1865), which the login service brings back on the build it names.
  switchTo(versions, commit);
  switched = true;
  // Renewed once more just before the restart, so the drain outlasts the old hub's last moments; once stopped, it parks
  // as the loop does, so no take follows the lift and no restart is asked for.
  const stuck = await restart(root, async () => {
    if (stopping) await park();
    await renew().catch(() => undefined);
    if (stopping) await park();
  });
  unhook();
  if (stuck) {
    endPromotion(versions);
    putBack();
    // The hub that stays in serves session starts again.
    await lift();
    return refused(`${commit} isn't promoted: ${stuck}`, 3);
  }
  const why = await up(root, previous ? UP_MS : SLOW_UP_MS, true);
  if (!why) {
    endPromotion(versions);
    prune(versions, [commit, previous]);
    process.stdout.write(`deep hub promote: ${commit} is in: its hub judged the health check's fixture claim ${EXPECTED} and stayed up\n`);
    return 0;
  }
  // The rollback: the build that was in comes back, and records the one notice.
  if (!previous) {
    rmSync(join(versions, 'current'), { force: true });
    const left = await restart(root);
    if (left) return refused(`${commit} wasn't promoted (${why}), and its hub is still up: ${left}`, 3);
    return refused(`${commit} wasn't promoted: ${why}; there is no last good build to come back to`);
  }
  rollingBack(why);
  switchTo(versions, previous);
  const kept = await restart(root);
  if (kept) return refused(`${commit} was rolled back (${why}), but its hub is still up: ${kept}`, 3);
  const back = await up(root, SLOW_UP_MS, false);
  if (back) return refused(`${commit} was rolled back (${why}), but ${previous} didn't come back: ${back}`, 3);
  for (const deadline = Date.now() + NOTICE_MS; readPromotion(versions);) {
    if (Date.now() >= deadline) return refused(`${commit} was rolled back (${why}) and ${previous} is back, but its notice wasn't recorded within ${NOTICE_MS / 1000} s`, 3);
    await sleep(250);
  }
  return refused(`${commit} was rolled back: ${why}; the last good build, ${previous}, is back`);
}

/** Why the running hub's restart budget has no room for a promotion's restarts; undefined with room, or no hub. */
async function shortOfRestarts(root: Root): Promise<string | undefined> {
  // With no hub up, the new build starts with no restart, and only a rollback would spend one: read from the file.
  if (!(await helloAt(root.socket))) return spentWhy(readBudget(root.dir, Date.now()));
  let restarts: { left?: unknown; frees?: unknown; unreadable?: unknown } | undefined;
  try { restarts = (await control(root.socket, rootToken(root), 'hub.health', {}, 30_000)).restarts as typeof restarts; } catch (error) { return `the hub's restart budget couldn't be read: ${message(error)}`; }
  if (!restarts || typeof restarts.left !== 'number') return undefined;
  if (typeof restarts.unreadable === 'string') return `the hub's restart budget, ${restarts.unreadable}, can't be read, so it counts as spent; stop and start the hub yourself with deep hub stop and deep hub start`;
  if (restarts.left >= PROMOTE_RESTARTS) return undefined;
  const when = typeof restarts.frees === 'string' ? `; the next frees up at ${restarts.frees}` : '';
  return `the hub's restart budget (${String(RESTARTS)} restarts in any 60 minutes) has ${String(restarts.left)} left, and a promotion needs ${String(PROMOTE_RESTARTS)}${when}; stop and start the hub yourself with deep hub stop and deep hub start`;
}
/**
 * Restarts the installed hub if one answers, on the token alone (#1865), and waits for its process to exit: the login
 * service starts it again on the build `current` names, and a start asked for while the old hub still exits would
 * start nothing. A hub from before #1865 knows no restart, and still stops on the token. Why the old hub still runs, or
 * undefined once it's gone.
 */
async function restart(root: Root, renew?: () => Promise<unknown>): Promise<string | undefined> {
  const before = await helloAt(root.socket);
  if (!before) return undefined;
  let pid: unknown;
  try { pid = (await control(root.socket, rootToken(root), 'hub.health', {}, 10_000)).pid; } catch { /* read below by its start */ }
  await renew?.();
  try {
    await control(root.socket, rootToken(root), 'hub.restart', {}, 10_000);
  } catch (error) {
    if (message(error).includes('"unknown_method"')) {
      try { await control(root.socket, rootToken(root), 'hub.stop', {}, 10_000); } catch { /* gone already */ }
    } else if ((await helloAt(root.socket))?.start === before.start) return message(error);
    // Otherwise the hub went meanwhile, and the login service starts it again all the same.
  }
  // Signal 0 only asks whether the hub's process still runs; without its PID, whether the same start still answers.
  const runs = async () => {
    if (typeof pid !== 'number') return (await helloAt(root.socket))?.start === before.start;
    try { process.kill(pid, 0); return true; } catch { return false; }
  };
  // A hub just up waits out its restart's minimum (server.ts, RESTART_AFTER_MS) before it goes.
  for (const deadline = Date.now() + 45_000; await runs();) {
    if (Date.now() >= deadline) return `the hub that was in (start ${String(before.start)}) didn't restart within 45 s`;
    await sleep(250);
  }
  return undefined;
}
/**
 * The login service starts the build `current` names; why it isn't up, or undefined once its hub answers, judges the
 * health check's fixture claim as a good build does (`judge`) and keeps its start ID for STAY_MS.
 */
async function up(root: Root, ms: number, judge: boolean): Promise<string | undefined> {
  const failed = startService([...installedPrograms(root.dir)!.deep, 'hub', 'run'], root.logs);
  if (failed) return `the login service didn't start it: ${failed}`;
  let hello: Record<string, unknown> | undefined;
  for (const deadline = Date.now() + ms; !(hello = await helloAt(root.socket)) && Date.now() < deadline;) await sleep(250);
  if (!hello) return `its hub didn't answer within ${ms / 1000} s`;
  if (!judge) return undefined;
  let check: Record<string, unknown>;
  try { check = await control(root.socket, rootToken(root), 'hub.check', {}, 30_000); } catch (error) { return `its hub didn't judge the health check's fixture claim: ${message(error)}`; }
  if (check.outcome !== EXPECTED) return `its hub judged the health check's fixture claim ${String(check.claim)} ${String(check.outcome)}, where a good build reads ${EXPECTED}`;
  await sleep(STAY_MS);
  const still = await helloAt(root.socket);
  return still?.start === hello.start ? undefined : `its hub didn't stay up: its start ${String(hello.start)} ${still ? `became ${String(still.start)}` : 'stopped answering'} within ${STAY_MS / 1000} s`;
}
/** Keeps the newest KEEP promoted builds, the one in and the one before it always among them. */
function prune(versions: string, keep: (string | undefined)[]): void {
  const builds = readdirSync(versions).filter((n) => /^[0-9a-f]{40}$/.test(n)).sort((a, b) => statSync(join(versions, b)).mtimeMs - statSync(join(versions, a)).mtimeMs);
  const kept = new Set(keep.filter((n): n is string => !!n));
  for (const name of builds) if (kept.size < KEEP) kept.add(name);
  for (const name of builds) if (!kept.has(name)) rmSync(join(versions, name), { recursive: true, force: true });
}
