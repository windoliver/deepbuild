import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, rmSync, rmdirSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { freemem, loadavg, userInfo } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { Builds, buildsPackages, differing, outputsOf } from './builds.mjs';
import { LIMITS, boundError, counterOf, inRunOrder, isProof, isShort, isStatic, longerSeconds, pathsOf, ruledOf } from './plan.mjs';
import { firstFailure, judge, worst } from './verdict.mjs';

export const KIT = import.meta.dirname;
export const VERSION = basename(KIT);
export const QUEUE = '/var/tmp/prq/queue.txt';
const SLOTS = join(KIT, '../at');
const KEPT_BUILDS = join(KIT, '../js-builds');
const URL_OF_REPO = 'https://github.com/windoliver/deepbuild';
const HOME = userInfo().homedir;
const SHARED = join(HOME, '.local/share');
const { username } = userInfo();

export const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
export const now = (at = Date.now()) => new Date(at).toISOString().replace(/\.\d+Z$/, 'Z');
export const folderOf = (name) => join(HOME, 'runs', name);
const GIT = ['-c', 'core.hooksPath=/dev/null', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const email = spawnSync('git', ['config', '--global', 'user.email'], { encoding: 'utf8' }).stdout?.trim();
export const redact = (text) => {
  let clean = text.replaceAll(HOME, '~').replace(new RegExp(`\\b${username}\\b`, 'g'), '<user>');
  if (email) clean = clean.replaceAll(email, '<email>');
  return clean;
};
export const say = (text) => appendFileSync(QUEUE, `${redact(text).replace(/\u203a/g, '>').replace(/[^\x20-\x7e]+/g, ' ')}\n`);
const SCCACHE = join(HOME, '.cargo/bin/sccache');
const ADAPTER = '/usr/share/vulkan/icd.d/nvidia_icd.json';
const orElse = (read, other) => {
  try {
    return read();
  } catch {
    return other;
  }
};
const freeGB = () => {
  const { bavail, bsize } = statfsSync(HOME);
  return Math.floor((bavail * bsize) / 2 ** 30);
};

/** The wrong programs that an issue's suites list at a commit: the names in their `twins.json`, each once a suite. A file that the proof lane would refuse names none. */
const namedIn = (text) => {
  const twins = JSON.parse(text), lists = Object.values(twins), names = lists.flat();
  return !Array.isArray(twins) && lists.every(Array.isArray) && names.every((name) => typeof name === 'string' && /^(?!\.{1,2}$)[\w.-]+$/.test(name)) ? new Set(names).size : 0;
};
const listedAt = (git, sha, issue) => {
  const suite = new RegExp(`^tests/acceptance/${issue}(-[^/]+)?/twins\\.json$`), files = git('ls-tree', '-r', '--name-only', sha, 'tests/acceptance/').split('\n').filter((file) => suite.test(file));
  return files.reduce((sum, file) => sum + orElse(() => namedIn(git('show', `${sha}:${file}`)), 0), 0);
};
/** Git in ~/deepbuild before a run has a clone. What it fetches or writes goes to the run's own folder, and ~/deepbuild stays as it is. It throws when git fails, with what could not be read. */
const gitBeside = (folder, source, what) => {
  const inSource = (env, ...args) => {
    const { status, stdout, stderr } = spawnSync('git', [...GIT, ...args], { cwd: source, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 28 });
    if (status !== 0) throw Error(`${what} could not be read: ${(stderr ?? '').trim().split('\n').at(-1)}`);
    return stdout.trimEnd();
  };
  const own = join(folder, 'count'), env = { GIT_OBJECT_DIRECTORY: own, GIT_ALTERNATE_OBJECT_DIRECTORIES: inSource({}, 'rev-parse', '--path-format=absolute', '--git-path', 'objects') }, git = (...args) => inSource(env, ...args);
  mkdirSync(own, { recursive: true });
  return git;
};
/** The same count at the plan's head, before there is a clone. */
export function listedAtHead({ issue, head }, folder, source = join(HOME, 'deepbuild'), url = URL_OF_REPO) {
  const git = gitBeside(folder, source, `the head ${head.slice(0, 10)}, whose wrong programs are counted,`);
  if (orElse(() => git('cat-file', '-e', `${head}^{tree}`), null) === null) git('fetch', '-q', '--no-tags', '--no-write-fetch-head', url, head);
  return listedAt(git, head, issue);
}

/** The newest ASK of a run and the last order after it, as the queue holds them. */
export function ordersOf(name, text = readFileSync(QUEUE, 'utf8')) {
  const lines = text.split('\n');
  const asked = lines.findLastIndex((line) => line.startsWith(`ASK ${name} `));
  if (asked < 0) return { ask: null, order: null, go: null, spent: false };
  const given = new RegExp(`^GO ${name} \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ coord-test-runs\\b`);
  const orders = lines.slice(asked + 1).filter((line) => /^(GO|HOLD|DEFER|WITHDRAW|WITHDRAWN|STOP) /.test(line) && line.split(' ')[1].split('+').includes(name));
  const order = orders.at(-1) ?? null;
  return { ask: lines[asked], order, go: order && given.test(order) ? order : null, spent: lines.slice(0, asked).some((line) => given.test(line)) };
}

/** Why a plan's ruled proof bound does not hold: the newest RULING line for the run, after the run's newest ASK, is not the coordinator's or does not begin by giving one proof those seconds. */
export function unruled(name, plan, text = readFileSync(QUEUE, 'utf8')) {
  const seconds = ruledOf(plan), lines = text.split('\n'), asked = lines.findLastIndex((line) => line.startsWith(`ASK ${name} `));
  const newest = asked < 0 ? '' : lines.slice(asked + 1).findLast((line) => line.startsWith(`RULING ${name} `)) ?? '';
  const given = new RegExp(`^RULING \\S+ \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ coord-test-runs\\b[^:]*: one proof of at most ${seconds} s\\b`);
  return !seconds || given.test(newest) ? null : `the newest RULING ${name} line after the ASK is not the coordinator's, beginning with one proof of at most ${seconds} s`;
}

const RECORD = 'proof-record.json';
/** An earlier run that a plan names, as the queue and its folder hold it: one that a kit of version `kits` or later ran to its END, by the plan its folder still holds, of the same pull request and issue, that the coordinator read after it ended. Its plan, or why it does not count. */
function endedRun(earlier, plan, lines, kits, keeps) {
  const TIME = '\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ';
  const last = (pattern) => lines.findLastIndex((line) => new RegExp(`^${pattern}`).test(line));
  const started = last(`START ${earlier} ${TIME} \\(.*\\): kit v(${kits}|[7-9]|\\d\\d)\\S* [0-9a-f]{8}, plan [0-9a-f]{8}: `);
  if (started < 0) return { why: `the queue holds no START of a kit that keeps ${keeps} for it` };
  const ended = last(`END ${earlier} ${TIME} `);
  if (ended < started) return { why: 'the queue holds no END for it after its START' };
  if (last(`RESULT-READ ${earlier} ${TIME} coord-test-runs\\b`) < ended) return { why: 'the coordinator has not read it since it ended' };
  const theirs = orElse(() => readFileSync(join(folderOf(earlier), 'plan'), 'utf8'), '');
  if (!lines[started].includes(`, plan ${md5(theirs).slice(0, 8)}: `)) return { why: 'its plan is not the one it started with' };
  const read = orElse(() => JSON.parse(theirs), null) ?? {};
  if (read.pr !== plan.pr || read.issue !== plan.issue) return { why: 'it is not a run of this pull request and issue' };
  return { plan: read, lines: lines.slice(started, ended + 1) };
}
/** Whether this run's newest order is a GO of the coordinator that names an earlier run and an id whole. */
const goNames = (name, text, ...words) => words.every((word) => (ordersOf(name, text).go ?? '').split(/[^A-Za-z0-9]+/).includes(word));

/** The record of the earlier run a plan names for its proof (docs/parallel-proof.md, Where a record comes from), or why it is not given. The earlier run is one a kit that keeps records ran (endedRun); its record is the file its own out folder holds, and no link; and the GO of the run that takes it names that run and the sha256 of the record, which the coordinator read in that run's own proof log. `asked` leaves the GO out, for a plan that is only being checked. */
export function earlierRecord(name, plan, text = readFileSync(QUEUE, 'utf8'), asked = false) {
  const earlier = plan.earlierRecord, refused = (why) => ({ refused: `the record of ${earlier} is not given: ${why}` });
  const run = endedRun(earlier, plan, text.split('\n'), '6[n-z]', 'records');
  if (run.why) return refused(run.why);
  const file = join(folderOf(earlier), 'out', 'record', RECORD), own = orElse(() => realpathSync(file), '') === file && orElse(() => statSync(file).isFile(), false);
  const bytes = own ? orElse(() => readFileSync(file), null) : null;
  if (!bytes) return refused('its out folder holds no record of its own');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (!asked && !goNames(name, text, earlier, sha256)) return refused(`this run's newest order is no GO that names it and its record's sha256 ${sha256}`);
  return { name: earlier, sha256, bytes };
}

/** The paths that the wrong programs of an issue's suites plant at a commit: the files each lays over the tree, and those its `lines.json` edits. */
const plantedAt = (git, sha, issue) => {
  const inside = new RegExp(`^tests/acceptance/${issue}(?:-[^/]+)?/twins/[^/]+/(.+)$`);
  return git('ls-tree', '-r', '-z', '--name-only', sha, 'tests/acceptance/').split('\0').flatMap((file) => {
    const path = file.match(inside)?.[1];
    return path === 'lines.json' ? Object.keys(JSON.parse(git('show', `${sha}:${file}`))) : path ?? [];
  });
};
/** The main that the earlier run of a plan's `earlierRecord` took, for this run to take too (#6625), or why it can't. A proof carries lines only from a record of the same merge base whose tree git holds. The main is the one the earlier run's RESULT line names; main must still hold it, it must hold the plan's own, and the head must have taken no newer one. The tree is made again, by the merge the earlier run made, and has to be the one the record names, and the merge base of this proof has to be the record's. The planted paths are those at the head and at the held main, since a proof at `trial` runs the suites of both. `changed` are the paths main changed since; when the pull request or a wrong program of its issue touches one (`shared`), the proof would give no basis on the newest main, and the run is refused. `git` gives what git prints, or null when it fails. */
export function heldMain(git, plan, record, newest, text = readFileSync(QUEUE, 'utf8')) {
  const from = plan.earlierRecord, ten = (id) => id.slice(0, 10), refused = (why) => ({ refused: `the main of ${from} is not held: ${why}` });
  const run = endedRun(from, plan, text.split('\n'), '6[n-z]', 'records');
  if (run.why) return refused(run.why);
  const named = run.lines.findLast((line) => line.startsWith(`RESULT ${from} `))?.match(/; head [0-9a-f]{10}, main ([0-9a-f]{10})[ ,]/)?.[1];
  if (!named) return refused('its RESULT line in the queue names no main');
  const theirs = run.plan.head, lacks = [newest, plan.head, theirs].filter((id) => git('cat-file', '-e', `${id}^{tree}`) === null);
  if (lacks.length && git('fetch', '-q', '--no-tags', '--no-write-fetch-head', URL_OF_REPO, ...lacks) === null) return refused(`${lacks.map(ten).join(' and ')} could not be fetched`);
  const main = git('rev-parse', '--verify', '-q', `${named}^{commit}`), holds = (newer, older) => git('merge-base', '--is-ancestor', older, newer) !== null;
  if (!main || !holds(newest, main)) return refused(`main does not hold ${named}, which its RESULT line names`);
  if (!holds(main, plan.main)) return refused(`it is ${ten(main)}, which does not hold the plan's main ${ten(plan.main)}`);
  const taken = git('merge-base', plan.head, newest);
  if (!taken || !holds(main, taken)) return refused(`the head has taken main ${ten(taken ?? 'unread')}, which ${ten(main)} does not hold, so main's own commits would count as the pull request's`);

  const at = run.plan.steps?.findLast(isProof)?.at ?? 'head', wanted = orElse(() => JSON.parse(record.bytes).tree, null);
  const tree = at === 'trial' ? git('merge-tree', '--write-tree', theirs, main) : git('rev-parse', '--verify', '-q', `${theirs}^{tree}`);
  if (!tree || tree !== wanted) return refused(`the tree of its proof, made again, is ${tree ?? 'none'}, and its record names ${wanted ?? 'none'}`);
  const expected = (plan.steps.find(isProof)?.at ?? 'head') === 'trial' ? main : git('merge-base', plan.head, main), base = orElse(() => JSON.parse(record.bytes).base, null);
  if (!expected || base !== expected) return refused(`its record is of the merge base ${base ?? 'none'}, and this run's proof would have ${expected ?? 'none'}, so it would carry nothing`);

  const paths = (...args) => git('diff', '--name-only', '--no-renames', '-z', ...args).split('\0').filter(Boolean);
  const moved = orElse(() => ({ changed: paths(main, newest), touched: new Set([...paths(`${newest}...${plan.head}`), ...[plan.head, main].flatMap((sha) => plantedAt(git, sha, plan.issue))]) }), null);
  if (!moved) return refused('what main changed since it could not be read');
  const held = { from, main, newest, changed: moved.changed, shared: moved.changed.filter((path) => moved.touched.has(path)) };
  return held.shared.length ? { ...held, ...refused(`main changed ${held.shared.length} path${held.shared.length > 1 ? 's' : ''} since that the pull request or its wrong programs touch (${held.shared.slice(0, 3).join(' ')}), so the proof would give no basis on the newest main; take the newest main and a whole proof`) } : held;
}
/** The same before there is a clone, for a plan that is checked or waits at its gate. */
export function heldBefore(plan, record, folder, source = join(HOME, 'deepbuild')) {
  const beside = orElse(() => gitBeside(folder, source, 'the main it ran on'), () => null), git = (...args) => orElse(() => beside(...args), null);
  const newest = git('ls-remote', URL_OF_REPO, 'refs/heads/main')?.slice(0, 40);
  return newest ? heldMain(git, plan, record, newest) : { refused: 'GitHub gave no main by ls-remote' };
}

/** The tree an earlier run's step of the same name, kind, command and settings kept, when that step passed as a writer (#6592), or why this step does not stand from it and runs. The earlier run is one a kit that keeps what a step wrote ran (endedRun); its reading of the step is a PASS that names the kept ref; that ref, in its own clone, holds the tree the reading names; its RESULT line in the queue names that ref and tree too; the plan checks the ledger at this step's tree with scripts/kit-ledger.mjs and no other word; this step's `tree` is the kept tree; and this run's GO names the earlier run and the tree. With a `tree` of null, for a plan that is only being checked, the last two are left out. */
export function standsFrom(name, plan, step, tree, text = readFileSync(QUEUE, 'utf8')) {
  const earlier = step.standsFrom, at = step.at ?? 'head', asked = (one) => JSON.stringify([one?.kind, one?.run, one?.env]);
  const run = endedRun(earlier, plan, text.split('\n'), '6[o-z]', 'what a step wrote');
  if (run.why) return { why: run.why };
  const theirs = (run.plan.steps ?? []).find((other) => other?.name === step.name);
  if (asked(theirs) !== asked(step)) return { why: `its step ${step.name} has another command, or it has none` };
  const reading = (orElse(() => JSON.parse(readFileSync(join(folderOf(earlier), 'out', '_readings.json'), 'utf8')), null) ?? []).find?.((one) => one?.name === step.name);
  const ref = `refs/kept/${earlier}/${step.name}`;
  if (reading?.state !== 'PASS' || reading.wrote?.ref !== ref) return { why: `its step ${step.name} read ${reading?.state ?? 'nothing'}${reading?.state === 'PASS' ? ' and wrote nothing' : ''}` };
  const kept = spawnSync('git', ['-C', join(folderOf(earlier), 'repo'), 'rev-parse', '--verify', '-q', `${ref}^{tree}`], { encoding: 'utf8' }).stdout?.trim();
  if (!/^[0-9a-f]{40,64}$/.test(kept ?? '') || kept !== reading.wrote?.tree) return { why: `its clone does not hold the tree its reading names at ${ref}` };
  if (!run.lines.some((line) => line.startsWith(`RESULT ${earlier} `) && line.includes(`kept at ${ref}, tree ${kept}`))) return { why: `its RESULT line in the queue does not name the tree ${kept} kept at ${ref}` };
  if (!plan.steps.some((other) => JSON.stringify(other.run) === LEDGER_CHECK && (other.at ?? 'head') === at)) return { why: 'this plan has no scripts/kit-ledger.mjs step at this tree' };
  if (tree === null) return { run: earlier, tree: kept };
  if (tree !== kept) return { why: `its kept tree ${kept} is not this tree ${tree}` };
  if (!goNames(name, text, earlier, kept)) return { why: `this run's newest order is no GO that names it and the tree ${kept}` };
  return { run: earlier, tree: kept };
}
const LEDGER_CHECK = JSON.stringify(['node', 'scripts/kit-ledger.mjs']);

const processStart = (pid) => {
  try {
    const [state, ...rest] = readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ');
    return state === 'Z' ? null : rest[18];
  } catch {
    return null;
  }
};
/** Whether a process runs now, no zombie, with the start time a grant has. */
const startedAt = (pid, start) => {
  const [, state, began] = spawnSync('ps', ['-o', 'stat=,lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).stdout?.match(/^\s*(\S+)\s+(.+?)\s*$/) ?? [];
  return Boolean(state) && !state.startsWith('Z') && began === start;
};
/** The lanes a process runs `node .../scripts/proof.mjs` with, and nothing for any other process. */
const proofLanesOf = (pid) => {
  const [program, ...rest] = readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0$/, '').split('\0'), at = rest.findIndex((arg) => !arg.startsWith('-'));
  return basename(program) === 'node' && /(^|\/)scripts\/proof\.mjs$/.test(rest[at] ?? '') ? rest.slice(at + 1) : null;
};
const unitOf = (pid) => basename(readFileSync(`/proc/${pid}/cgroup`, 'utf8').match(/^0::(.+)$/m)?.[1] ?? '');
/** Whether a bay grant's process is still that proof, of another run: in an active user unit that is not this run's. Its start is read before and after, so what is read between is of that process. */
const isLiveProof = ({ pid, start }, own) => {
  if (!Number.isSafeInteger(pid) || pid < 2 || !startedAt(pid, start) || !proofLanesOf(pid)) return false;
  const unit = unitOf(pid);
  const active = () => spawnSync('systemctl', ['--user', 'is-active', '-q', '--', unit], { env: { ...process.env, XDG_RUNTIME_DIR: `/run/user/${userInfo().uid}` } }).status === 0;
  return unit !== '' && unit !== own && active() && startedAt(pid, start);
};
/** The units, or the process where there is none, of the proofs under way outside this run, whether or not they hold a bay yet. The guard alone is no proof, and neither is one that a test starts on a fixture, below a run's out folder. */
const proofsUnderWay = (own, home) => {
  const found = readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map((pid) => orElse(() => {
    const lanes = proofLanesOf(pid);
    if (!lanes || lanes.join(' ') === 'guard') return '';
    const place = relative(realpathSync(home), realpathSync(`/proc/${pid}/cwd`)), unit = unitOf(pid);
    return unit === own || place.startsWith('..') || /^runs\/[^/]+\/out(\/|$)/.test(place) ? '' : unit || pid;
  }, ''));
  return [...new Set(found.filter(Boolean))];
};
/** How many of some CPUs were busy between two readings of /proc/stat. */
export const busyBetween = (before, after, [first, last]) => {
  const timesOf = (text) => new Map(text.split('\n').flatMap((line) => {
    const [name, ...times] = line.trim().split(/\s+/), cpu = Number(name.match(/^cpu(\d+)$/)?.[1] ?? NaN), spent = times.slice(0, 8).map(Number), idle = spent[3] + spent[4];
    return cpu >= first && cpu <= last ? [[cpu, { idle, all: spent.reduce((sum, time) => sum + time, 0) }]] : [];
  }));
  const was = timesOf(before);
  return [...timesOf(after)].reduce((sum, [cpu, { idle, all }]) => sum + 1 - (idle - was.get(cpu).idle) / (all - was.get(cpu).all), 0);
};
const busyTestCpus = async () => {
  const stat = () => readFileSync('/proc/stat', 'utf8'), before = stat();
  await sleep(LIMITS.busySeconds * 1000);
  return busyBetween(before, stat(), LIMITS.testCpus.split('-').map(Number));
};
/** The bays that live proofs of other runs hold, by folder name, as the throttle's table gives them out. What cannot be read there holds no bay. */
const heldBays = (table, own) => {
  const grants = orElse(() => JSON.parse(readFileSync(table, 'utf8')).grants.filter(({ class: cls, index }) => cls === 'bay-pair' && Number.isSafeInteger(index)), []);
  return new Set(grants.filter((grant) => orElse(() => isLiveProof(grant, own), false)).map(({ index }) => String(index)));
};
/** What a folder holds: nothing when it is not there, and closed when it cannot be listed. */
const listed = (folder) => {
  try {
    return { names: readdirSync(folder), closed: false };
  } catch (error) {
    return { names: [], closed: error.code !== 'ENOENT' };
  }
};
/** A bay's record: absent, whole when it names its processes as bays.mjs writes them, or else unreadable. */
const recordAt = (file) => {
  const named = (entry) => Number.isSafeInteger(entry?.pid) && entry.pid > 1 && typeof entry.start === 'string' && entry.start.trim() !== '';
  try {
    const record = JSON.parse(readFileSync(file, 'utf8'));
    return (basename(file) === 'command.json' ? [record] : [record?.owner, record?.supervisor, record?.group]).every(named) ? 'whole' : 'unreadable';
  } catch (error) {
    return error.code === 'ENOENT' ? 'absent' : 'unreadable';
  }
};
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 3)}...` : text);
const place = (at) => (at === 'head' ? '' : ` at ${at.slice(0, 10)}`);
const short = ({ name, at, state: read, says, exit, first, note }) => `${name} ${read}${place(at)} (${[exit !== undefined && !/^exit /.test(says) && `exit ${exit}`, cut(redact(says), 260), first && `first: ${first}`, note].filter(Boolean).join('; ')})`;
const commandOf = (pid) => {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ').trim();
  } catch {
    return '';
  }
};

/** The shared cache's limit in bytes, from sccache's config file. The kit has to name it: SCCACHE_DIRECT in the environment makes sccache drop that file's whole disk section, and its own limit is 10 GiB. Nothing when the file is missing or sets anything else, which would be dropped unseen. */
const cacheLimit = () => {
  const text = orElse(() => readFileSync(join(HOME, '.config/sccache/config'), 'utf8'), '');
  return text.replace(/^ *#.*$/gm, '').replace(/\n+/g, '\n').trim().match(/^\[cache\.disk\]\nsize = (\d+)$/)?.[1];
};

export class Run {
  constructor(name, plan, planMd5, kitMd5) {
    Object.assign(this, { name, plan, planMd5, kitMd5 });
    this.folder = folderOf(name);
    this.repo = join(this.folder, 'repo');
    this.out = join(this.folder, 'out');
    this.treesFolder = join(this.folder, 'trees');
    this.who = `(${plan.session})`;
    this.readings = [];
    this.kept = [];
    this.testing = 0;
    this.halted = null;
    this.child = null;
    this.builds = null;
    this.ended = false;
    const cgroup = readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.+)$/m)?.[1] ?? '';
    this.cgroup = basename(cgroup) === `${name}.service` ? join('/sys/fs/cgroup', cgroup) : null;
  }

  line(kind, text) {
    say(`${kind} ${this.name} ${now()} ${this.who}: ${text}`);
  }

  /** Writes one of the run's last lines, or gives it to the unit's journal when the queue takes no more. */
  told(kind, text) {
    try {
      this.line(kind, text);
      return true;
    } catch (error) {
      console.error(redact(`${kind} ${this.name} not written to the queue (${error.message}): ${text}`));
      return false;
    }
  }

  /** Tells the session at once that a static step fails where the plan did not expect it (#6608). The line is the kit's own and addressed to the session, since a session's watch skips each line that carries its own signature. It changes no reading. */
  early(step, reading) {
    if (!isStatic(step) || step.fails !== undefined || !['head', 'trial'].includes(reading.at) || reading.state !== 'FAIL') return;
    const text = `NOTE ${this.name} ${now()} kit ${VERSION} to the ${this.plan.session}: ${short(reading)}; a static step, told before the run's end; ${step.endsRun || this.halted ? 'the run ends here' : 'the run goes on'}`;
    try {
      say(text);
    } catch (error) {
      console.error(redact(`not written to the queue (${error.message}): ${text}`));
    }
  }

  halt(reason) {
    if (this.halted) return;
    this.halted = reason;
    this.stopChild(reason);
  }

  stopChild(reason) {
    if (!this.child) return;
    const { child } = this;
    child.stopped ??= reason;
    const signalGroup = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {}
    };
    signalGroup('SIGTERM');
    setTimeout(() => this.child === child && signalGroup('SIGKILL'), 20_000).unref();
  }

  command(argv, log, { cwd = this.repo, env, seconds }) {
    return new Promise((done) => {
      const fd = openSync(log, 'a');
      const child = spawn(argv[0], argv.slice(1), { cwd, env, stdio: ['ignore', fd, fd], detached: true });
      closeSync(fd);
      this.child = child;
      if (this.halted) this.stopChild(this.halted);
      const timer = seconds && setTimeout(() => this.stopChild(`its ${seconds} s limit`), seconds * 1000);
      const end = (outer) => {
        clearTimeout(timer);
        this.child = null;
        done({ outer, stopped: child.stopped });
      };
      child.on('error', (error) => end(error.code));
      child.on('exit', (code, signal) => end(signal ?? code));
    });
  }

  gitEnv() {
    const own = { ...this.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
    for (const role of ['AUTHOR', 'COMMITTER']) Object.assign(own, { [`GIT_${role}_NAME`]: this.name, [`GIT_${role}_EMAIL`]: `${this.name}@example.invalid` });
    return own;
  }

  longGit(args, seconds, cwd = this.repo) {
    return this.command(['taskset', '-c', LIMITS.buildCpus, 'git', ...GIT, ...args], join(this.out, '_setup.log'), { cwd, env: this.gitEnv(), seconds });
  }

  git(args, cwd = this.made ? this.repo : this.folder) {
    const { status, stdout, stderr } = spawnSync('git', [...GIT, ...args], { cwd, env: this.gitEnv(), encoding: 'utf8', timeout: 60_000, maxBuffer: 1 << 28 });
    if (status !== 0) appendFileSync(join(this.out, '_setup.log'), `git ${args.join(' ')}: exit ${status}\n${stderr ?? ''}\n`);
    return { ok: status === 0, status, text: (stdout ?? '').trimEnd() };
  }

  /** The folders, disk, pins, clone and trees; the reason in words when one of them doesn't hold. */
  async prepare() {
    const { plan } = this;
    const earlier = [this.out, this.repo, this.treesFolder].filter(existsSync);
    if (earlier.length) return `~/runs/${this.name} holds an earlier run's ${earlier.map((path) => basename(path)).join(' and ')}; nothing was written there`;
    const scratch = join(this.out, '_tmp');
    mkdirSync(scratch, { recursive: true });
    const cargo = join(HOME, '.cargo/bin');
    const limit = cacheLimit();
    this.env = {
      HOME, USER: username, LOGNAME: username, SHELL: '/bin/bash', LANG: 'C.UTF-8', TERM: 'dumb', NO_COLOR: '1',
      PATH: [dirname(process.execPath), cargo, join(HOME, '.local/bin'), '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
      XDG_RUNTIME_DIR: `/run/user/${userInfo().uid}`, DBUS_SESSION_BUS_ADDRESS: `unix:path=/run/user/${userInfo().uid}/bus`,
      CARGO_BUILD_JOBS: String(LIMITS.jobs), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0',
      TMPDIR: scratch, RUSTC_WRAPPER: SCCACHE, SCCACHE_SERVER_UDS: join(this.out, '_sccache.sock'), SCCACHE_IDLE_TIMEOUT: '0', SCCACHE_DIRECT: 'false', SCCACHE_CACHE_SIZE: limit, VK_ICD_FILENAMES: ADAPTER,
    };
    const config = ['runs', 'runs/kit', 'runs/kit/at', `runs/${this.name}`].flatMap((folder) => ['config', 'config.toml'].map((file) => join(folder, '.cargo', file))).find((file) => existsSync(join(HOME, file)));
    if (config) return `~/${config} would change every cargo build here`;
    const moved = ['config', 'config.toml'].map((file) => join(HOME, '.cargo', file)).find((file) => existsSync(file) && /target-dir/.test(readFileSync(file, 'utf8')));
    if (moved) return '~/.cargo holds a config that moves the target folder';
    if (!limit) return '~/.config/sccache/config is not just a cache limit in bytes, and the kit would hide the rest of it';
    if (!existsSync(SCCACHE)) return '~/.cargo/bin/sccache is missing';
    const free = freeGB(), floor = LIMITS.diskGuardGB + plan.diskGB;
    if (free < floor) return `free ${free}G is under the ${floor}G this run needs (${plan.diskGB}G to write above the ${LIMITS.diskGuardGB}G guard)`;
    if (plan.steps.some(isProof) && !existsSync(this.issueFile())) return `~/runs/${this.name}/issues/${plan.issue}.md is missing, and the proof reads the issue from it`;

    const evidence = `refs/evidence/${plan.issue}`;
    const listed = this.git(['ls-remote', URL_OF_REPO, 'refs/heads/main', `refs/heads/${plan.branch}`, evidence, `${evidence}-*`]);
    const remote = (ref) => listed.text.split('\n').find((line) => line.endsWith(`\trefs/heads/${ref}`))?.slice(0, 40);
    let main = remote('main');
    const head = remote(plan.branch), recordings = [...listed.text.matchAll(/\t(refs\/evidence\/\S+)$/gm)].map(([, ref]) => `+${ref}:${ref}`);
    if (!listed.ok || !main) return 'GitHub gave no main by ls-remote';
    if (head !== plan.head) return `the branch ${plan.branch} is at ${head?.slice(0, 10) ?? 'no commit'} on GitHub, not at the plan's ${plan.head.slice(0, 10)}`;

    const cloned = await this.longGit(['clone', '-q', '--no-checkout', join(HOME, 'deepbuild'), this.repo], 600, this.folder);
    if (cloned.outer !== 0) return this.halted ?? 'the clone failed (_setup.log)';
    this.made = true;
    const pointed = [['remote', 'set-url', 'origin', URL_OF_REPO], ['remote', 'set-url', '--push', 'origin', 'no-push://a-run-pushes-nothing'], ['config', 'user.name', this.name], ['config', 'user.email', `${this.name}@example.invalid`]].every((args) => this.git(args).ok);
    if (!pointed) return 'the clone could not be pointed at GitHub (_setup.log)';
    const player = await this.longGit(['fetch', '-q', join(HOME, 'deepbuild'), '+refs/player/*:refs/player/*'], 600);
    if (player.outer !== 0) return this.halted ?? 'the player refs could not be read from ~/deepbuild (_setup.log)';
    const fetched = await this.longGit(['fetch', '-q', 'origin', `+${main}:refs/remotes/origin/main`, `+${head}:refs/remotes/origin/${plan.branch}`, '+refs/tags/deep/approved/*:refs/tags/deep/approved/*', '+refs/player/*:refs/player/*'], 600);
    if (fetched.outer !== 0) return this.halted ?? 'the fetch failed (_setup.log)';
    if (recordings.length) await this.longGit(['fetch', '-q', 'origin', ...recordings], 600);
    if (this.git(['rev-parse', 'refs/remotes/origin/main']).text !== main) return 'origin/main in the clone is not the main ls-remote read';
    if (plan.earlierRecord) {
      const earlier = this.earlier(), held = earlier.refused ? earlier : heldMain((...args) => { const { ok, text } = this.git(args); return ok ? text : null; }, plan, earlier, main);
      if (held.refused) return held.refused;
      this.held = held;
      main = held.main;
      if (!this.git(['update-ref', 'refs/remotes/origin/main', main]).ok) return 'origin/main in the clone could not be set to the held main (_setup.log)';
    }
    if (!this.git(['merge-base', '--is-ancestor', plan.main, main]).ok) return `main ${main.slice(0, 10)} does not hold the plan's main ${plan.main.slice(0, 10)}`;

    this.trees = { head, main, base: this.git(['merge-base', head, main]).text };
    if (!this.trees.base) return 'the head and main have no merge base';
    for (const { name, at = 'head' } of plan.steps) {
      if (at === 'trial' && !this.trees.trial) {
        const tree = this.git(['merge-tree', '--write-tree', '--name-only', head, main]);
        if (![0, 1].includes(tree.status)) return `the trial merge with main ${main.slice(0, 10)} could not be tried (_setup.log)`;
        if (!tree.ok) return `the trial merge of the head with main ${main.slice(0, 10)} conflicts: ${tree.text.split('\n').slice(1, 6).join(' ')}`;
        const commit = this.git(['commit-tree', tree.text, '-p', head, '-p', main, '-m', `Part of #${plan.issue}: run-only trial merge of the head with main, never pushed`]);
        if (!commit.ok) return 'the trial merge commit could not be made (_setup.log)';
        this.trees.trial = commit.text;
      }
      if (/^[0-9a-f]{40}$/.test(at)) {
        if (!this.git(['merge-base', '--is-ancestor', at, head]).ok) return `step ${name} runs at ${at.slice(0, 10)}, which the head does not hold`;
        this.trees[at] = at;
      }
    }
    await this.serve();
    if (!existsSync(this.env.SCCACHE_SERVER_UDS)) return "this run's own sccache server did not start (_setup.log)";
    this.take();
    return null;
  }

  /** Takes the lowest free slot to build in. A crate's path is part of what sccache knows it by, so a run finds what earlier runs compiled only at a path they had. Making the folder takes the slot: no other run gets it until this one has moved its trees out. */
  take() {
    mkdirSync(SLOTS, { recursive: true });
    for (let number = 1; !this.slot; number++) {
      const slot = join(SLOTS, String(number));
      try {
        mkdirSync(slot);
        this.slot = slot;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
    }
    writeFileSync(join(this.out, '_slot'), this.slot);
  }

  /** Moves the trees from their slot to the run's own folder, frees the slot, and says where they are. The slot stays taken while anything of this run may still write there, or a tree is still in it. */
  leave() {
    const { slot } = this;
    if (!slot) return 'beside it in trees';
    try {
      if (this.child) throw Error('a step was still running');
      const [left] = this.alive();
      if (left) throw Error(`process ${left.pid} of this run was still alive`);
      mkdirSync(this.treesFolder);
      for (const tree of readdirSync(slot)) if (!this.git(['worktree', 'move', join(slot, tree), join(this.treesFolder, tree)]).ok) throw Error(`git could not move ${tree} (_setup.log)`);
      rmdirSync(slot);
      this.slot = null;
      return 'beside it in trees';
    } catch (error) {
      const moved = orElse(() => readdirSync(this.treesFolder), []);
      return `${moved.length ? `beside it in trees (${moved.join(', ')}) and ` : ''}still at ${slot}, which stays taken, since ${error.message}`;
    }
  }

  /** Starts this run's own sccache server on the build CPUs with the run's scratch as its temp folder, so no step's own temp folder becomes the server's. A run whose server left no socket is refused. */
  serve() {
    return this.command(['taskset', '-c', LIMITS.buildCpus, SCCACHE, '--start-server'], join(this.out, '_setup.log'), { cwd: this.out, env: this.env, seconds: 60 });
  }

  /** What this run's own sccache server did, or that it never started. */
  cached() {
    const { env } = this;
    if (!env?.SCCACHE_SERVER_UDS || !existsSync(env.SCCACHE_SERVER_UDS)) return 'its sccache server never started';
    const { stdout } = spawnSync(SCCACHE, ['--show-stats', '--stats-format', 'json'], { env, encoding: 'utf8', timeout: 20_000 });
    const sum = (counts) => Object.values(counts?.counts ?? {}).reduce((all, one) => all + one, 0);
    try {
      const { stats } = JSON.parse(stdout);
      return `its own sccache: ${stats.compile_requests} requests, ${sum(stats.cache_hits)} hits, ${sum(stats.cache_misses)} misses`;
    } catch {
      return 'its sccache server gave no stats';
    }
  }

  toolchain() {
    return `rust ${this.git(['show', `${this.trees.head}:rust-toolchain.toml`]).text.match(/^channel *= *"(.+)"/m)?.[1] ?? 'channel not named'}`;
  }

  issueFile() {
    return join(this.folder, 'issues', `${this.plan.issue}.md`);
  }

  /** Where a tree is. One at a commit is named by its place among the plan's commits, so its path is no other than an earlier run's. */
  folderAt(at) {
    const place = Object.keys(this.trees).filter((tree) => /^[0-9a-f]{40}$/.test(tree)).indexOf(at);
    return join(this.slot ?? this.treesFolder, place < 0 ? at : `at-${place + 1}`);
  }

  dirty(at) {
    const status = this.git(['status', '--porcelain'], this.folderAt(at));
    return status.ok ? status.text.split('\n').filter(Boolean) : ['git status failed'];
  }

  /** Gives a tree its own worktree, so no build of another commit is in it, and says what is wrong when it is not exactly that commit. */
  async enter(at) {
    const sha = this.trees[at];
    if (existsSync(this.folderAt(at))) return this.wrongAt(at);
    const made = await this.longGit(['worktree', 'add', '-q', '--detach', this.folderAt(at), sha], 300);
    return made.outer === 0 ? this.wrongAt(at) : `the checkout of ${at} ${sha.slice(0, 10)} failed (_setup.log)`;
  }

  wrongAt(at) {
    const sha = this.trees[at];
    if (this.git(['rev-parse', 'HEAD'], this.folderAt(at)).text !== sha) return `HEAD is not ${at} ${sha.slice(0, 10)} after the checkout`;
    const changed = this.dirty(at);
    return changed.length ? `the tree is not clean after the checkout of ${at}: ${changed.slice(0, 3).join(' ')}` : null;
  }

  /** Whatever a step wrote in the tree goes to a commit under refs/kept, and the tree back to its commit. */
  keep(step, at) {
    const changed = this.dirty(at), sha = this.trees[at], git = (...args) => this.git(args, this.folderAt(at));
    if (!changed.length && git('rev-parse', 'HEAD').text === sha) return null;
    const ref = `refs/kept/${this.name}/${step.name}`;
    const committed = !changed.length || (git('add', '-A').ok && git('commit', '-q', '--no-verify', '-m', `${this.name}: what step ${step.name} wrote`).ok);
    const kept = committed && git('update-ref', ref, 'HEAD').ok;
    if (!kept) return this.halt(`what ${step.name} wrote in the tree could not be kept`), { says: 'wrote in the tree, not kept' };
    this.kept.push(ref);
    const back = git('checkout', '-q', '--detach', sha).ok ? this.wrongAt(at) : `the return to ${at} after ${step.name} failed (_setup.log)`;
    if (back) this.halt(back);
    const says = `it left the tree changed (${changed.slice(0, 3).map((line) => line.slice(3)).join(' ') || 'HEAD moved'}${changed.length > 3 ? ` and ${changed.length - 3} more` : ''}), kept at ${ref}`;
    const differs = git('diff', '--name-status', '--no-renames', '-z', sha, ref), words = differs.text.split('\0').filter(Boolean);
    const whole = !back && differs.ok && words.length % 2 === 0;
    return { says, ref, tree: whole ? git('rev-parse', `${ref}^{tree}`).text : null, changes: words.flatMap((status, at) => (at % 2 ? [] : [[status, words[at + 1]]])) };
  }

  /** The most memory this run's unit has held so far and its cap, in GiB to a tenth; null for one that cannot be read, as outside a unit. */
  memory() {
    const gib = (file) => {
      const bytes = Number(orElse(() => readFileSync(join(this.cgroup, file), 'utf8'), ''));
      return bytes > 0 ? Math.round(bytes / 2 ** 30 * 10) / 10 : null;
    };
    return { peakGiB: gib('memory.peak'), maxGiB: gib('memory.max') };
  }

  outOfMemory() {
    if (!this.cgroup) return 0;
    return Number(readFileSync(join(this.cgroup, 'memory.events'), 'utf8').match(/^oom_kill (\d+)$/m)?.[1] ?? 0);
  }

  /** What is alive in this run's own unit, but for the runner, its sccache server and what a proof leaves to clean up after itself. */
  alive() {
    const spared = (pid) => pid === process.pid || /(^|\/)sccache$/.test(commandOf(pid)) || /^(sh -c while kill -0 |rm -rf .*\/deep-proof-run-)/.test(commandOf(pid)) || commandOf(pid) === 'sleep 1';
    const listed = readFileSync(join(this.cgroup, 'cgroup.procs'), 'utf8').split('\n').filter(Boolean).map(Number);
    return listed.filter((pid) => !spared(pid)).map((pid) => ({ pid, start: processStart(pid), command: commandOf(pid) })).filter(({ start }) => start);
  }

  /** Stops, by PID and start time, what a step left running in this run's own unit. */
  async sweep(step) {
    if (!this.cgroup) return 0;
    await sleep(1000);
    const left = this.alive();
    const signalLeft = (signal) => {
      const alive = left.filter(({ pid, start }) => processStart(pid) === start);
      for (const { pid } of alive) try { process.kill(pid, signal); } catch {}
      return alive.length;
    };
    for (const { pid, command } of left) appendFileSync(join(this.out, '_left-running.log'), `${now()} after ${step.name}: ${pid} ${command}\n`);
    if (!signalLeft('SIGTERM')) return 0;
    for (let look = 0; look < 10 && left.some(({ pid, start }) => processStart(pid) === start); look++) await sleep(1000);
    signalLeft('SIGKILL');
    return left.length;
  }

  /** The records in the bays that no live proof of another run answers for, and whatever there cannot be read, in a held bay too. */
  bayRecords(root = join(HOME, 'deepbuild-bays'), table = join(HOME, '.deepbuild/throttle/table.json')) {
    const bays = listed(root);
    if (bays.closed) return ['the bays folder, unreadable'];
    const records = bays.names.filter((name) => /^\d+$/.test(name)).flatMap((bay) => {
      const command = { bay, says: `bay ${bay} command.json`, state: recordAt(join(root, bay, 'command.json')) };
      const builds = ['base', 'change'].flatMap((role) => {
        const folder = join(root, bay, role, 'target/.deep-proof-builds'), { names, closed } = listed(folder);
        if (closed) return [{ bay, says: `bay ${bay} ${role} build records`, state: 'unreadable' }];
        return names.filter((name) => name.endsWith('.json')).map((name) => ({ bay, says: `bay ${bay} build record`, state: recordAt(join(folder, name)) }));
      });
      return command.state === 'absent' ? builds : [command, ...builds];
    });
    const held = records.length ? heldBays(table, `${this.name}.service`) : new Set();
    return records.filter(({ bay, state }) => state === 'unreadable' || !held.has(bay)).map(({ says, state }) => `${says}${state === 'unreadable' ? ', unreadable' : ''}`);
  }

  /** What another proof under way asks of this one (RULING two-proofs, 2026-12-29): what is missing, or what was there. Nothing when no other proof is under way. All but the CPUs is read after their minute, so a proof that starts meanwhile is seen. The pair is the one that the throttle gives next, after those that proofs without a bay yet will take. */
  async company({ home = HOME, root = join(HOME, 'deepbuild-bays'), table = join(HOME, '.deepbuild/throttle/table.json'), available = () => freemem() / 2 ** 30, busy = busyTestCpus } = {}) {
    const own = `${this.name}.service`, under = () => proofsUnderWay(own, home);
    if (!under().length) return {};
    const cpus = await busy(), units = under(), memory = available();
    if (!units.length) return {};
    const beside = `beside the proof of ${units.map((unit) => basename(unit, '.service')).join(' and ')}`;
    if (units.length > 1) return { missing: `${beside} there is no place for a third` };
    const given = orElse(() => new Set(JSON.parse(readFileSync(table, 'utf8')).grants.filter(({ class: cls, pid, start }) => cls === 'bay-pair' && startedAt(pid, start)).map(({ index }) => index)), null);
    const pair = [1, 2, 3].filter((index) => given && !given.has(index))[units.length - Math.min(units.length, heldBays(table, own).size)];
    const cold = ['base', 'change'].filter((role) => !pair || !orElse(() => readFileSync(join(root, `${pair}`, `${role}.seal.json`)).length, 0) || !listed(join(root, `${pair}`, role, 'target/debug')).names.length);
    const missing = [
      memory < LIMITS.secondProofGiB && `${Math.floor(memory)} GiB of memory are available, under ${LIMITS.secondProofGiB}`,
      cold.length && (pair ? `bay pair ${pair} has no seal or no build (${cold.join(' and ')})` : given ? 'no bay pair is free' : "the throttle's table cannot be read"),
      cpus > LIMITS.secondProofBusy && `CPUs ${LIMITS.testCpus} were busy ${cpus.toFixed(1)} of 6 over the last minute, over ${LIMITS.secondProofBusy}`,
    ].filter(Boolean).join('; ');
    return missing ? { missing: `${beside}, ${missing}` } : { says: `${beside}: ${Math.floor(memory)} GiB available, CPUs ${LIMITS.testCpus} busy ${cpus.toFixed(1)} of 6, bay pair ${pair} sealed and built` };
  }

  unruled() {
    return unruled(this.name, this.plan);
  }

  standing(step, at) {
    return standsFrom(this.name, this.plan, step, this.git(['rev-parse', `${this.trees[at]}^{tree}`]).text);
  }
  earlier() {
    return earlierRecord(this.name, this.plan);
  }
  /** What the START line says of the earlier record, so the queue holds its name and sha256 before a step runs. */
  recordAsked() {
    const earlier = this.plan.earlierRecord ? this.earlier() : null;
    const held = this.held ? ` main ${this.held.main.slice(0, 10)} is held from ${this.held.from}, the newest is ${this.held.newest.slice(0, 10)},` : '';
    return earlier ? ` ${earlier.refused ?? `its proof is given the record of ${earlier.name}, sha256 ${earlier.sha256}`},${held}` : '';
  }

  async read(step, at) {
    const log = join(this.out, `${step.name}.log`), mark = join(this.out, `${step.name}.json`);
    const tested = step.kind !== 'build', listed = isProof(step) ? listedAt((...args) => this.git(args).text, this.trees[at], this.plan.issue) : 0;
    const ruled = isProof(step) ? ruledOf(this.plan) : 0;
    const left = Math.floor(LIMITS.testingHour + longerSeconds(listed, ruled) - this.testing);
    const asked = Date.now(), reading = { name: step.name, kind: step.kind, at, waited: 0, ran: 0 };
    const unread = (state, says) => Object.assign(reading, { state, says });
    if (this.halted) return unread('INCONCLUSIVE', `not run: ${this.halted}`);
    const short = (seconds) => (isProof(step) && seconds < step.expects ? unread('INCONCLUSIVE', `not run: the proof expects ${step.expects} s and ${Math.max(0, seconds)} s of the testing hour are left`) : null);
    if (tested && !isProof(step) && left < 60) return unread('INCONCLUSIVE', `not run: the testing hour is spent (${Math.round(this.testing)} s used)`);
    const missing = (step.needs ?? []).filter((name) => this.readings.find((other) => other.name === name)?.state !== 'PASS');
    if (missing.length) return unread('BLOCKED', `not run: ${missing.join(', ')} did not pass`);

    const absent = pathsOf(step).find((places) => !places.some((path) => existsSync(join(this.folderAt(at), path))));
    if (absent) return unread('BLOCKED', `not run: ${absent[0]} is not in the tree`);
    const past = boundError(step, listed, ruled) ?? (ruled ? this.unruled() : null);
    if (past) return unread('BLOCKED', `not run: ${past}`);
    if (short(left)) return reading;
    const earlier = isProof(step) && this.plan.earlierRecord ? this.earlier() : null;
    if (earlier?.refused) return unread('BLOCKED', `not run: ${earlier.refused}`);
    const stands = step.standsFrom ? this.standing(step, at) : null;
    if (stands?.tree) return Object.assign(unread('PASS', `stands from ${stands.run}, whose step ${step.name} wrote the tree ${stands.tree}; its command did not run here`), { stands });
    if (stands) reading.note = `not taken from ${step.standsFrom}, so it ran: ${stands.why}`;

    const settings = Object.entries(step.env ?? {}).map(([name, path]) => [name, join(SHARED, path)]);
    const lost = settings.find(([, path]) => !orElse(() => realpathSync(path), '').startsWith(`${SHARED}/`));
    if (lost) return unread('BLOCKED', `not run: ${lost[0]} names ${lost[1]}, which is not there or leads out of ~/.local/share`);
    if (settings.length) reading.note = [reading.note, `with ${settings.map((setting) => setting.join('=')).join(' ')}`].filter(Boolean).join('; ');

    const shelf = this.shelf(step, at);
    const taken = shelf.entry && !shelf.due && this.takeBuild(step, at, shelf);
    if (taken) return Object.assign(unread('PASS', taken), { ran: Math.round((Date.now() - asked) / 1000) });

    const offline = isProof(step) || (step.run[0] === 'cargo' && step.run[1] === 'fetch') ? {} : { CARGO_NET_OFFLINE: 'true' };
    let env = { ...this.env, ...offline, ...step.bare ? { RUSTC_WRAPPER: '' } : {}, ...Object.fromEntries(settings) };
    if (isProof(step)) {
      if (freeGB() < LIMITS.proofFloorGB) return unread('BLOCKED', `not run: free ${freeGB()}G is under the proof's ${LIMITS.proofFloorGB}G`);
      const records = this.bayRecords();
      if (records.length) return unread('INCONCLUSIVE', `not run: the shared bays hold records that no live proof answers for (${records.slice(0, 3).join(', ')})`);
      const company = await this.company();
      if (this.halted || company.missing) {
        this.testing += (Date.now() - asked) / 1000;
        return this.halted ? unread('INCONCLUSIVE', `not run: ${this.halted}`) : unread('BLOCKED', `not run: ${company.missing}`);
      }
      if (short(left - Math.floor((Date.now() - asked) / 1000))) {
        this.testing += (Date.now() - asked) / 1000;
        return reading;
      }
      if (company.says) reading.note = [reading.note, company.says].filter(Boolean).join('; ');
      const { CARGO_INCREMENTAL, CARGO_PROFILE_DEV_DEBUG, RUSTC_WRAPPER, ...rest } = env;
      env = { ...rest, CARGO_BUILD_JOBS: String(LIMITS.proofJobs), CARGO_PROFILE_DEV_DEBUG: 'line-tables-only', DEEP_BUILD_CACHE_BYTES: 'off', DEEP_PROOF_ISSUES: dirname(this.issueFile()), DEEP_PROOF_RECORD: join(this.out, 'record') };
      if (earlier) {
        env.DEEP_PROOF_EARLIER = join(this.out, 'earlier');
        mkdirSync(env.DEEP_PROOF_EARLIER, { recursive: true });
        writeFileSync(join(env.DEEP_PROOF_EARLIER, RECORD), earlier.bytes);
        reading.note = [reading.note, `given the record of ${earlier.name}, sha256 ${earlier.sha256}`].filter(Boolean).join('; ');
      }
    }
    const cpus = step.kind === 'build' ? LIMITS.buildCpus : LIMITS.testCpus;
    const inside = [process.execPath, join(KIT, 'inside.mjs'), mark, String(step.bound), String(counterOf(step) === 'vitest' ? LIMITS.exitSeconds : 0), log, isProof(step) ? join(this.out, `${step.name}.times`) : '', 'taskset', '-c', cpus, ...step.run];
    const wait = Math.min(LIMITS.testWaitMinutes, Math.floor(left / 60));
    const throttle = [process.execPath, join(KIT, 'throttle.mjs')];
    const argv = {
      build: [...throttle, 'build', '--wait', String(LIMITS.buildWaitMinutes), '--turns', '0', ...isShort(step) ? ['--reserve', String(LIMITS.shortGiB)] : [], '--', ...inside],
      test: [...throttle, 'test', '--wait', String(wait), '--', ...inside],
      lane: inside,
    }[step.kind];
    const memory = this.outOfMemory();
    const outer = await this.command(argv, log, { cwd: this.folderAt(at), env, seconds: tested ? Math.max(1, left - Math.floor((Date.now() - asked) / 1000)) : undefined });
    const ended = Date.now();
    if (tested) this.testing += (ended - asked) / 1000;
    if (outer.stopped?.endsWith('s limit')) outer.stopped = 'the testing hour ran out';
    const record = { ...existsSync(mark) ? JSON.parse(readFileSync(mark, 'utf8')) : {}, ...outer, outOfMemory: this.outOfMemory() - memory };
    reading.waited = Math.round(((record.began ?? ended) - asked) / 1000);
    reading.ran = Math.round((ended - (record.began ?? ended)) / 1000);
    const [state, says] = judge(step, record, readFileSync(log, 'utf8'));
    unread(state, says);
    const held = this.memory();
    if (held.peakGiB) reading.memory = held;
    if (record.code !== undefined) reading.exit = record.code;
    if (step.kind === 'test' && state !== 'PASS') reading.first = firstFailure(redact(readFileSync(log, 'utf8')));
    const swept = await this.sweep(step);
    if (step.kind === 'build' && step.run[0] === 'cargo' && !['fetch', 'fmt'].includes(step.run[1]) && !step.bare && !existsSync(this.env.SCCACHE_SERVER_UDS)) unread(worst([state, 'INVALID']), `${reading.says}; this run's own sccache server never started, so what compiled is not known to have kept to its CPUs and memory`);
    const add = (words) => { reading.note = [reading.note, cut(redact(words), 300)].filter(Boolean).join('; '); };
    if (swept) add(`${swept} processes it left were stopped by PID`);
    const wrote = this.keep(step, at);
    const own = wrote?.tree && reading.state === 'PASS' && wrote.changes.length > 0 && wrote.changes.every(([status, path]) => ['A', 'M'].includes(status) && step.writes?.includes(path));
    if (own) {
      reading.wrote = { ref: wrote.ref, tree: wrote.tree };
      add(`wrote ${wrote.changes.map(([, path]) => path).join(' ')}, as its plan names, kept at ${wrote.ref}, tree ${wrote.tree}`);
    } else if (wrote) unread(worst([reading.state, 'INVALID']), `${reading.says}; ${wrote.says}`);
    if (step.bare) add(`built without sccache: ${step.bare}`);
    this.shelve(step, at, shelf, swept, reading, add);
    writeFileSync(join(this.out, `${step.name}.redacted.log`), redact(readFileSync(log, 'utf8')));
    return reading;
  }

  /** What the kept builds hold for a step that builds the packages: its key, and the build to take or compare. Empty for every other step, in a landing, and where the plan turned reuse off. */
  shelf(step, at) {
    if (!buildsPackages(step) || this.plan.landing || this.plan.reuse === 'off') return {};
    try {
      this.builds ??= new Builds(KEPT_BUILDS);
      const installed = this.readings.findLast(({ name, at: tree }) => tree === at && this.plan.steps.find((other) => other.name === name).run.slice(0, 2).join(' ') === 'npm ci');
      if (installed?.state !== 'PASS') return { why: 'npm ci did not pass at this tree' };
      const key = this.builds.keyOf({ tree: this.folderAt(at), git: (args, cwd) => this.git(args, cwd), env: this.env, more: [this.kitMd5, step.run] });
      const stopped = this.builds.stopped(), entry = this.builds.entry(key);
      if (stopped) return { why: `reuse is stopped: ${stopped}` };
      return { key, entry, due: entry ? this.builds.isDue(`${this.name}/${step.name}`) : false };
    } catch (error) {
      return { why: error.message };
    }
  }

  /** Copies a kept build into the tree in place of building it, and says so; nothing when it could not be used, and then the tree is as it was, and the packages are built and kept anew. */
  takeBuild(step, at, shelf) {
    const { entry } = shelf, log = join(this.out, `${step.name}.log`);
    let laying;
    try {
      laying = this.builds.laying(entry, this.folderAt(at));
      laying.lay();
      const wrote = this.keep(step, at);
      if (wrote) throw Error(wrote.says);
      const says = `reused, not built here: built by ${entry.run} (${entry.step} at ${entry.sha.slice(0, 10)}, ${now(entry.made)}), ${entry.files.length} files, each hash checked, key ${entry.key.slice(0, 12)}`;
      for (const file of [`${step.name}.redacted.log`, `${step.name}.log`]) writeFileSync(join(this.out, file), `${says}\n`);
      return says;
    } catch (error) {
      laying?.undo();
      rmSync(log, { force: true });
      orElse(() => this.builds.drop(entry.key));
      Object.assign(shelf, { entry: null, why: `the build of ${entry.run} was not used: ${error.message}` });
      return null;
    }
  }

  /** After a build of the packages: compares it with a kept one of the same key, or keeps it. A difference, a failure where another run's build passed, and a comparison that could not be made whole are no PASS, and end all reuse. */
  shelve(step, at, { key, entry, why }, swept, reading, add) {
    if (why) add(`built here, since ${why}`);
    if (!key) return;
    const { builds } = this, tree = this.folderAt(at), other = entry ?? builds.entry(key), passed = reading.state === 'PASS' && !swept;
    const refuse = (says) => {
      Object.assign(reading, { state: worst([reading.state, 'INVALID']), says: `${reading.says}; ${says}` });
      add(builds.refuse(key, `${now()} ${this.name}/${step.name}, key ${key}: ${says}`) ? 'no run reuses a build from now on' : 'and the stop of all reuse could not be written, so say it in the queue');
    };
    if (other && reading.state === 'FAIL') return refuse(`it fails here, though ${other.run} built it from the same inputs`);
    if (!passed) return other && add(`not compared with the kept build of ${other.run}${entry ? ', so the next hit is' : ''}`);
    if (!other) {
      if (builds.stopped()) return add('not kept for other runs: reuse was stopped meanwhile');
      try {
        builds.keep({ key, tree, git: (args, cwd) => this.git(args, cwd), by: { run: this.name, step: step.name, sha: this.trees[at] } });
        return add(`kept as ${key.slice(0, 12)}`);
      } catch (error) {
        return add(`not kept for other runs: ${error.message}`);
      }
    }
    try {
      const off = differing(outputsOf(tree), other.files);
      if (off.length) return refuse(`the same inputs built other files here than in ${other.run}: ${off.slice(0, 3).join(' ')}${off.length > 3 ? ` and ${off.length - 3} more` : ''}`);
    } catch (error) {
      return refuse(`it could not be compared with the kept build of ${other.run}: ${error.message}`);
    }
    if (entry) orElse(() => builds.compared());
    add(`built here, and equal to the kept build of ${other.run} in all ${other.files.length} files`);
  }

  async work() {
    const guard = setInterval(() => {
      const free = orElse(freeGB, NaN);
      if (!(free >= LIMITS.diskGuardGB)) this.halt(`the disk guard: free ${free}G is under ${LIMITS.diskGuardGB}G`);
    }, 20_000);
    try {
      const { plan } = this;
      this.line('START', `kit ${VERSION} ${this.kitMd5.slice(0, 8)}, plan ${this.planMd5.slice(0, 8)}: ${plan.steps.length} steps, head ${plan.head.slice(0, 10)}, main ${this.held ? `${this.held.main.slice(0, 10)}, held` : `${plan.main.slice(0, 10)} or later`};${plan.steps.filter(({ env }) => env).map(({ name, env }) => ` ${name} sets ${Object.keys(env).join(' and ')},`).join('')}${this.recordAsked()} node ${process.version}, free ${orElse(freeGB, '?')}G, load ${loadavg()[0].toFixed(1)}`);
      const refused = await this.prepare();
      if (refused) return this.finish(this.halted ? 'INCONCLUSIVE' : 'BLOCKED', `${refused}; no step ran`);
      const { head, main, base, trial } = this.trees;
      this.ids = [`head ${head.slice(0, 10)}`, `main ${main.slice(0, 10)}${this.held ? ` (held from ${this.held.from}, the newest was ${this.held.newest.slice(0, 10)})` : main === this.plan.main ? '' : ` (moved from the plan's ${this.plan.main.slice(0, 10)})`}`, `merge base ${base.slice(0, 10)}`, ...trial ? [`trial tree ${this.git(['rev-parse', `${trial}^{tree}`]).text.slice(0, 10)}`] : [], this.toolchain(), basename(ADAPTER), `built in slot ${basename(this.slot)}`].join(', ');
      let over = null;
      for (const step of inRunOrder(this.plan.steps)) {
        const at = step.at ?? 'head';
        const wrong = this.halted ? null : over ?? await this.enter(at);
        this.readings.push(wrong ? { name: step.name, kind: step.kind, at, waited: 0, ran: 0, state: 'BLOCKED', says: `not run: ${wrong}` } : await this.read(step, at));
        this.early(step, this.readings.at(-1));
        if (step.endsRun && this.readings.at(-1).state !== 'PASS') over ??= `${step.name} did not pass, and it ends the run`;
        writeFileSync(join(this.out, '_readings.json'), redact(JSON.stringify(this.readings, null, 1)));
      }
      this.finish(worst(this.readings.map(({ state }) => state)), '');
    } catch (error) {
      this.finish('BLOCKED', `the kit itself failed: ${error.message}`);
    } finally {
      clearInterval(guard);
    }
  }

  /** What RESULT says of a proof that did not pass and left lines to carry (#6625): a session that takes a newer main for its correction loses them. */
  carries() {
    const { plan, readings } = this, unpassed = plan.landing && plan.pr && plan.steps.some((step) => isProof(step) && readings.some(({ name, state }) => name === step.name && state !== 'PASS'));
    const passed = unpassed ? orElse(() => { const { finished, tests } = JSON.parse(readFileSync(join(this.out, 'record', RECORD), 'utf8')); return finished === true ? tests.filter(({ state }) => state === 'PASS').length : 0; }, 0) : 0;
    return passed && `its proof's record holds ${passed} PASS line${passed > 1 ? 's' : ''}, which a later run's proof can carry only if the head takes no newer main and changes only test files (earlierRecord)`;
  }

  finish(state, why) {
    if (this.ended) return;
    this.ended = true;
    this.code = 1;
    const { plan, readings } = this;
    const said = new Set(readings.map(({ name }) => name));
    const unsaid = plan.steps.filter(({ name }) => !said.has(name)).map(({ name }) => name);
    const found = worst([state, ...readings.map((reading) => reading.state)]), overall = found === 'RED' ? 'PASS' : found;
    const seconds = (kind) => readings.filter((reading) => (kind === 'build') === (reading.kind === 'build')).reduce((sum, { ran }) => sum + ran, 0);
    const whole = ({ name, at, state: read, says, first, note, waited, ran }) => `${name} ${read}${place(at)} (${[says, first && `first: ${first}`, note].filter(Boolean).join('; ')}; waited ${waited} s, ran ${ran} s)`;
    const plain = ({ state: read, says, note, stands }) => read === 'PASS' && !note && !stands && !says.startsWith('reused') && !says.includes('ignored and not run');
    const stood = readings.filter(({ stands }) => stands).length, passed = readings.filter(({ state: read }) => read === 'PASS').length - stood;
    const top = [
      `${overall}, PR ${plan.pr ?? 'not open'} for issue ${plan.issue}, ${plan.landing ? 'the landing run' : 'not a landing run, so no before or trace'}`,
      this.ids, why, this.halted && !why.includes(this.halted) && `stopped: ${this.halted}`,
    ];
    const rest = unsaid.length && `${this.halted ? 'INCONCLUSIVE' : 'BLOCKED'}, not run: ${unsaid.join(' ')}`;
    const kit = `kit ${VERSION} ${this.kitMd5.slice(0, 8)}, plan ${this.planMd5.slice(0, 8)}`;
    const all = [
      ...top, ...readings.map(whole), rest, this.carries(),
      this.made && !this.halted && orElse(() => this.cached(), 'its sccache stats could not be read'),
      `builds ran ${seconds('build')} s, tests and lanes ${seconds('test')} s, ${Math.round(this.testing)} s of the testing hour used with waits`,
      `${kit}, load ${loadavg()[0].toFixed(1)}, logs ~/runs/${this.name}/out`,
    ].filter(Boolean).join('; ');
    const listed = this.env && orElse(() => (writeFileSync(join(this.out, '_result.txt'), `${redact(all)}\n`), true), false);
    const parts = [...top, `${passed} of ${plan.steps.length} steps PASS${stood ? `, and ${stood} more did not run and stand from an earlier run` : ''}`, ...readings.filter((reading) => !plain(reading)).map(short), rest, this.carries(), kit, listed && readings.length > 0 && `every step in ~/runs/${this.name}/out/_readings.json and _result.txt`].filter(Boolean);
    const code = overall === 'PASS' ? 0 : this.halted ? 143 : 1;
    const told = this.told('RESULT', listed ? parts.join('; ') : all);
    const moved = this.leave();
    const standing = Object.keys(this.trees ?? {}).filter((at) => existsSync(this.folderAt(at))).map((at) => orElse(() => {
      const changed = this.dirty(at).length;
      return `${basename(this.folderAt(at))} at ${this.git(['rev-parse', '--short=10', 'HEAD'], this.folderAt(at)).text || 'no readable HEAD'} ${changed ? `with ${changed} paths changed` : 'clean'}`;
    }, `${at.slice(0, 10)} unread`));
    const clone = this.made ? `clone kept at ~/runs/${this.name}/repo, its trees ${moved}: ${standing.join(', ') || 'none'}` : 'no clone made';
    const ended = this.told('END', `exit ${told ? code : 1}; ${clone}${this.kept.length ? `; kept in it: ${this.kept.join(' ')}` : ''}; nothing deleted${this.builds?.dropped ? ` but ${this.builds.dropped} folders of the kit's own store of builds` : ''}, nothing pushed; free ${orElse(freeGB, '?')}G`);
    if (told && ended) this.code = code;
    if (this.env) for (const name of ['_setup', '_left-running']) if (existsSync(join(this.out, `${name}.log`))) writeFileSync(join(this.out, `${name}.redacted.log`), redact(readFileSync(join(this.out, `${name}.log`), 'utf8')));
  }
}
