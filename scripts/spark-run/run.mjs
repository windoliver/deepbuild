import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, existsSync, globSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, userInfo } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { LIMITS, isProof, pathsOf } from './plan.mjs';
import { judge, reporting, worst } from './verdict.mjs';

export const CHECKOUT = join(import.meta.dirname, '../..');
const HOME = homedir(), { username, uid, homedir: LOGIN_HOME } = userInfo();
const SCCACHE = join(HOME, '.cargo/bin/sccache');
const SLOTS = join(HOME, 'runs/kit/at');
const ADAPTER = '/usr/share/vulkan/icd.d/nvidia_icd.json';
const GIT = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
const PLAIN_GIT = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_NO_REPLACE_OBJECTS: '1' };
const RUNNER = ['scripts/spark-run.mjs', 'scripts/spark-run', 'scripts/throttle.mjs'];
const CARGO_CONFIGS = ['.cargo/config', '.cargo/config.toml'];
const RUSTC_QUESTIONS = ['-', 'missing input'];
const PROOF_LEFTOVER = /^(sh -c while kill -0 |rm -rf .*\/deep-proof-run-|sleep 1$)/;

export const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
export const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const short = (sha) => sha.slice(0, 10);
const freeGB = () => {
  const { bavail, bsize } = statfsSync(HOME);
  return Math.floor((bavail * bsize) / 2 ** 30);
};
const orElse = (read, other) => {
  try {
    return read();
  } catch {
    return other;
  }
};
const cacheLimit = () => {
  const text = orElse(() => readFileSync(join(HOME, '.config/sccache/config'), 'utf8'), '');
  return text.replace(/^ *#.*$/gm, '').replace(/\n+/g, '\n').trim().match(/^\[cache\.disk\]\nsize = (\d+)$/)?.[1];
};
const entries = (folder) => orElse(() => readdirSync(folder).map((name) => join(folder, name)), []);
const compiledIn = (tree, since) => {
  const inTarget = entries(join(tree, 'target')), prints = [...inTarget, ...inTarget.flatMap(entries)].flatMap((folder) => entries(join(folder, '.fingerprint')));
  return prints.filter((print) => entries(print).some((file) => statSync(file).mtimeMs >= since)).map((print) => basename(print).replace(/-[0-9a-f]+$/, ''));
};
const signalGroup = (pid, signal) => orElse(() => process.kill(-pid, signal), false);
const processStart = (pid) => orElse(() => {
  const [state, ...rest] = readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').split(' ');
  return state === 'Z' ? null : rest[18];
}, null);
const commandOf = (pid) => orElse(() => readFileSync(`/proc/${pid}/cmdline`, 'utf8').replaceAll('\0', ' ').trim(), '');

const spared = (pid) => pid === process.pid || /(^|\/)sccache$/.test(commandOf(pid)) || PROOF_LEFTOVER.test(commandOf(pid));

export function gitIn(cwd, args, env = process.env) {
  const { status, stdout, stderr } = spawnSync('git', [...GIT, ...args], { cwd, env, encoding: 'utf8', timeout: 60_000, maxBuffer: 1 << 28 });
  return { ok: status === 0, status, text: (stdout ?? '').trimEnd(), says: (stderr ?? '').trim() };
}
const blobNow = (file) => orElse(() => {
  const bytes = readFileSync(join(CHECKOUT, file));
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}, null);
export const runnerNow = () => {
  const [commit, files] = [['rev-parse', '--short=10', 'HEAD'], ['ls-tree', '-r', 'HEAD', '--', ...RUNNER]].map((args) => gitIn(CHECKOUT, args, { ...process.env, ...PLAIN_GIT }));
  const edited = files.text.split('\n').map((line) => line.split(/\s/)).filter(([, , blob, file]) => blobNow(file) !== blob).map(([, , , file]) => file);
  return commit.ok && files.ok ? [commit.text, ...edited].join(' ') : '';
};
const email = gitIn(CHECKOUT, ['config', 'user.email']).text;
export const redact = (text) => {
  const clean = [HOME, LOGIN_HOME].reduce((said, home) => said.replaceAll(home, '~'), text).replace(new RegExp(`\\b${username}\\b`, 'g'), '<user>');
  return email ? clean.replaceAll(email, '<email>') : clean;
};

export function ordersOf(name, text) {
  const lines = text.split('\n'), asked = lines.findLastIndex((line) => line.startsWith(`ASK ${name} `));
  if (asked < 0) return { ask: null, order: null, go: null, spent: false };
  const given = new RegExp(`^GO ${name} \\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\dZ coord-test-runs(?![\\w-])`);
  const order = lines.slice(asked + 1).findLast((line) => /^(GO|HOLD|DEFER|WITHDRAW|WITHDRAWN|STOP) /.test(line) && line.split(' ')[1].split('+').includes(name)) ?? null;
  return { ask: lines[asked], order, go: order && given.test(order) ? order : null, spent: lines.slice(0, asked).some((line) => given.test(line)) };
}

export const issueless = (folder, plan) => (plan.steps.some(isProof) && !existsSync(join(folder, 'issues', `${plan.issue}.md`)) ? `issues/${plan.issue}.md is missing from the run folder, and the proof reads the issue from it` : null);

export class Run {
  constructor({ folder, queue, plan, planMd5, runner }) {
    const name = basename(folder), cgroup = readFileSync('/proc/self/cgroup', 'utf8').match(/^0::(.+)$/m)?.[1] ?? '';
    Object.assign(this, { name, folder, queue, plan, planMd5, runner, readings: [], kept: [], testing: 0, halted: null, child: null, ended: false });
    Object.assign(this, { repo: join(folder, 'repo'), out: join(folder, 'out'), treesFolder: join(folder, 'trees'), issues: join(folder, 'issues') });
    this.cgroup = basename(cgroup) === `${name}.service` ? join('/sys/fs/cgroup', cgroup) : null;
  }

  caveats() {
    const capped = this.cgroup && orElse(() => readFileSync(join(this.cgroup, 'memory.max'), 'utf8').trim(), 'max') !== 'max';
    return [!capped && (this.cgroup ? 'its unit has no memory cap' : 'it has no unit of its own, so no cap on its memory, CPUs or time'), this.unnamed && 'its ASK does not name this plan and runner'].filter(Boolean).join(', and ');
  }

  say(word, text) {
    appendFileSync(this.queue, `${redact(`${word} ${this.name} ${now()} (${this.plan.session}) ${text}`).replace(/[^\x20-\x7e]+/g, ' ')}\n`);
  }

  told(word, text) {
    try {
      this.say(word, text);
      return true;
    } catch (error) {
      console.error(redact(`${word} ${this.name} not written to the queue (${error.message}): ${text}`));
      return false;
    }
  }

  halt(reason) {
    if (this.halted) return;
    this.halted = reason;
    this.stopChild(reason);
  }

  stopChild(reason) {
    const { child } = this;
    if (!child) return;
    child.stopped ??= reason;
    signalGroup(child.pid, 'SIGTERM');
    setTimeout(() => this.child === child && signalGroup(child.pid, 'SIGKILL'), 20_000).unref();
  }

  command(argv, log, { cwd = this.repo, env, seconds }) {
    return new Promise((done) => {
      const fd = openSync(log, 'a'), child = spawn(argv[0], argv.slice(1), { cwd, env, stdio: ['ignore', fd, fd], detached: true });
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
    const own = { ...this.env, ...PLAIN_GIT, GIT_TERMINAL_PROMPT: '0' };
    for (const role of ['AUTHOR', 'COMMITTER']) Object.assign(own, { [`GIT_${role}_NAME`]: this.name, [`GIT_${role}_EMAIL`]: `${this.name}@example.invalid` });
    return own;
  }

  async longGit(args, seconds, cwd = this.repo) {
    const { outer } = await this.command(['taskset', '-c', LIMITS.buildCpus, 'git', ...GIT, ...args], join(this.out, '_setup.log'), { cwd, env: this.gitEnv(), seconds });
    return outer === 0;
  }

  git(args, cwd = this.repo) {
    const read = gitIn(cwd, args, this.gitEnv());
    if (!read.ok) appendFileSync(join(this.out, '_setup.log'), `git ${args.join(' ')}: exit ${read.status}\n${read.says}\n`);
    return read;
  }

  environment() {
    const scratch = join(this.out, '_tmp');
    mkdirSync(scratch, { recursive: true });
    this.cacheLimit = cacheLimit();
    const throttle = ['DEEP_THROTTLE', 'DEEP_THROTTLE_TABLE'].filter((name) => process.env[name] !== undefined).map((name) => [name, process.env[name]]);
    this.env = {
      HOME, USER: username, LOGNAME: username, SHELL: '/bin/bash', LANG: 'C.UTF-8', TERM: 'dumb', NO_COLOR: '1', TMPDIR: scratch,
      PATH: [dirname(process.execPath), dirname(SCCACHE), join(HOME, '.local/bin'), '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
      XDG_RUNTIME_DIR: `/run/user/${uid}`, DBUS_SESSION_BUS_ADDRESS: `unix:path=/run/user/${uid}/bus`,
      CARGO_BUILD_JOBS: String(LIMITS.jobs), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', VK_ICD_FILENAMES: ADAPTER,
      RUSTC_WRAPPER: SCCACHE, SCCACHE_SERVER_UDS: join(this.out, '_sccache.sock'), SCCACHE_IDLE_TIMEOUT: '0', ...this.cacheLimit && { SCCACHE_DIRECT: 'false', SCCACHE_CACHE_SIZE: this.cacheLimit }, ...Object.fromEntries(throttle),
    };
  }

  unfit() {
    const { plan } = this, free = freeGB(), floor = LIMITS.diskGuardGB + plan.diskGB, lacking = issueless(this.folder, plan);
    if (free < floor) return `free ${free}G is under the ${floor}G this run needs (${plan.diskGB}G to write above the ${LIMITS.diskGuardGB}G guard)`;
    if (lacking) return lacking;
    if (!plan.steps.some(({ run }) => run[0] === 'cargo')) return null;
    for (const folder of [this.folder, SLOTS]) {
      for (let at = folder; at !== HOME && at !== dirname(at); at = dirname(at)) {
        const config = CARGO_CONFIGS.map((file) => join(at, file)).find(existsSync);
        if (config) return `${config} would change every cargo build here`;
      }
    }
    if (CARGO_CONFIGS.map((file) => join(HOME, file)).some((file) => existsSync(file) && /target-dir/.test(readFileSync(file, 'utf8')))) return '~/.cargo holds a config that moves the target folder';
    if (!this.cacheLimit) return '~/.config/sccache/config is not just a cache limit in bytes, and the run would hide the rest of it';
    return existsSync(SCCACHE) ? null : `${SCCACHE} is missing`;
  }

  async prepare() {
    const { plan } = this, forge = gitIn(CHECKOUT, ['remote', 'get-url', 'origin']);
    if (!forge.ok) return 'the checkout this runs from has no origin';
    if (!(await this.longGit(['clone', '-q', '--no-checkout', CHECKOUT, this.repo], 600, this.folder))) return 'the clone failed (_setup.log)';
    this.made = true;
    const pointed = [['remote', 'set-url', 'origin', forge.text], ['remote', 'set-url', '--push', 'origin', 'no-push://a-run-pushes-nothing']].every((args) => this.git(args).ok);
    if (!pointed) return 'the clone could not be pointed at the checkout\'s origin (_setup.log)';
    if (!(await this.longGit(['fetch', '-q', CHECKOUT, '+refs/player/*:refs/player/*'], 600))) return 'the player refs could not be read from the checkout (_setup.log)';
    const refs = ['heads/main:refs/remotes/origin/main', `heads/${plan.branch}:refs/remotes/origin/${plan.branch}`, 'tags/deep/approved/*:refs/tags/deep/approved/*', 'player/*:refs/player/*'];
    if (!(await this.longGit(['fetch', '-q', 'origin', ...refs.map((ref) => `+refs/${ref}`)], 600))) return `origin gave no main or no ${plan.branch} (_setup.log)`;
    const [main, head] = ['main', plan.branch].map((ref) => this.git(['rev-parse', `refs/remotes/origin/${ref}`]).text);
    if (head !== plan.head) return `the branch ${plan.branch} is at ${short(head)} on origin, not at the plan's ${short(plan.head)}`;
    if (!this.git(['merge-base', '--is-ancestor', plan.main, main]).ok) return `main ${short(main)} does not hold the plan's main ${short(plan.main)}`;
    this.trees = { head, main, base: this.git(['merge-base', head, main]).text };
    if (!this.trees.base) return 'the head and main have no merge base';
    for (const { name, at = 'head' } of plan.steps) {
      if (at === 'trial' && !this.trees.trial) {
        const tree = this.git(['merge-tree', '--write-tree', '--name-only', head, main]);
        if (![0, 1].includes(tree.status)) return `the trial merge with main ${short(main)} could not be tried (_setup.log)`;
        if (!tree.ok) return `the trial merge of the head with main ${short(main)} conflicts: ${tree.text.split('\n\n')[0].split('\n').slice(1).join(' ')}`;
        this.trees.trial = this.git(['commit-tree', tree.text, '-p', head, '-p', main, '-m', `Part of #${plan.issue}: run-only trial merge of the head with main, never pushed`]).text;
        if (!this.trees.trial) return 'the trial merge commit could not be made (_setup.log)';
      }
      if (/^[0-9a-f]{40}$/.test(at)) {
        if (!this.git(['merge-base', '--is-ancestor', at, head]).ok) return `step ${name} runs at ${short(at)}, which the head does not hold`;
        this.trees[at] = at;
      }
    }
    this.takeSlot();
    return null;
  }

  takeSlot() {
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
    writeFileSync(join(this.out, '_slot'), basename(this.slot));
  }

  leaveSlot() {
    const { slot } = this;
    if (!slot) return 'beside it in trees';
    try {
      if (this.child) throw Error('a step was still running');
      const [alive] = this.strays();
      if (alive) throw Error(`process ${alive} of this run was still alive`);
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

  folderAt(at) {
    const place = Object.keys(this.trees).filter((tree) => /^[0-9a-f]{40}$/.test(tree)).indexOf(at);
    return join(this.slot ?? this.treesFolder, place < 0 ? at : `at-${place + 1}`);
  }

  dirty(at) {
    const status = this.git(['status', '--porcelain'], this.folderAt(at));
    return status.ok ? status.text.split('\n').filter(Boolean) : ['git status failed'];
  }

  async enter(at) {
    if (existsSync(this.folderAt(at)) || await this.longGit(['worktree', 'add', '-q', '--detach', this.folderAt(at), this.trees[at]], 300)) return this.wrongAt(at);
    return `the checkout of ${at} ${short(this.trees[at])} failed (_setup.log)`;
  }

  wrongAt(at) {
    if (this.git(['rev-parse', 'HEAD'], this.folderAt(at)).text !== this.trees[at]) return `HEAD is not ${at} ${short(this.trees[at])} after the checkout`;
    const changed = this.dirty(at);
    return changed.length ? `the tree is not clean at ${at}: ${changed.slice(0, 3).join(' ')}` : null;
  }

  keep(step, at) {
    const changed = this.dirty(at), sha = this.trees[at], git = (...args) => this.git(args, this.folderAt(at));
    if (!changed.length && git('rev-parse', 'HEAD').text === sha) return null;
    const ref = `refs/kept/${this.name}/${step.name}`;
    const committed = !changed.length || (git('add', '-A').ok && git('commit', '-q', '--no-verify', '-m', `${this.name}: what step ${step.name} wrote`).ok);
    if (!committed || !git('update-ref', ref, 'HEAD').ok) {
      this.halt(`what ${step.name} wrote in the tree could not be kept`);
      return 'it left the tree changed, and that could not be kept';
    }
    this.kept.push(ref);
    const back = git('checkout', '-q', '--detach', sha).ok ? this.wrongAt(at) : `the return to ${at} after ${step.name} failed (_setup.log)`;
    if (back) this.halt(back);
    return `it left the tree changed (${changed.slice(0, 3).map((line) => line.slice(3)).join(' ') || 'HEAD moved'}${changed.length > 3 ? ` and ${changed.length - 3} more` : ''}), kept at ${ref}`;
  }

  outOfMemory() {
    return this.cgroup ? Number(readFileSync(join(this.cgroup, 'memory.events'), 'utf8').match(/^oom_kill (\d+)$/m)?.[1] ?? 0) : 0;
  }

  running() {
    const mine = `TMPDIR=${this.env.TMPDIR}`, held = this.cgroup ? readFileSync(join(this.cgroup, 'cgroup.procs'), 'utf8').split('\n').filter(Boolean) : [];
    const ours = (name) => orElse(() => readFileSync(`/proc/${name}/environ`, 'utf8').split('\0').some((entry) => entry === mine || entry.startsWith(`${mine}/`)), false);
    return [...new Set([...held, ...readdirSync('/proc').filter((name) => /^\d+$/.test(name) && ours(name))])].map(Number);
  }

  strays() {
    return this.running().filter((pid) => !spared(pid) && processStart(pid));
  }

  async sweep(step) {
    await sleep(1000);
    const left = this.running().filter((pid) => !spared(pid)).map((pid) => ({ pid, start: processStart(pid) })).filter(({ start }) => start);
    const alive = () => left.filter(({ pid, start }) => processStart(pid) === start);
    for (const { pid } of left) appendFileSync(join(this.out, '_left-running.log'), `${now()} after ${step.name}: ${pid} ${commandOf(pid)}\n`);
    for (const { pid } of alive()) orElse(() => process.kill(pid, 'SIGTERM'));
    for (let look = 0; look < 10 && alive().length; look++) await sleep(1000);
    for (const { pid } of alive()) orElse(() => process.kill(pid, 'SIGKILL'));
    return left.length;
  }

  bayRecords() {
    const root = join(HOME, 'deepbuild-bays');
    if (!existsSync(root)) return [];
    return readdirSync(root).filter((name) => /^\d+$/.test(name)).filter((bay) => existsSync(join(root, bay, 'command.json')) || ['base', 'change'].map((role) => join(root, bay, role, 'target/.deep-proof-builds')).some((folder) => existsSync(folder) && readdirSync(folder).some((name) => name.endsWith('.json'))));
  }

  unready(step, at, left) {
    if (this.halted) return ['INCONCLUSIVE', this.halted];
    if (step.kind !== 'build' && left < 60) return ['INCONCLUSIVE', `the testing hour is spent (${Math.round(this.testing)} s used)`];
    const missing = (step.needs ?? []).filter((name) => this.readings.find((other) => other.name === name)?.state !== 'PASS');
    if (missing.length) return ['BLOCKED', `${missing.join(', ')} did not pass`];
    const tree = this.folderAt(at), absent = pathsOf(step).find((places) => !places.some((path) => existsSync(join(tree, path)) || globSync(path, { cwd: tree }).length));
    if (absent) return ['BLOCKED', `${absent[0]} is not in the tree`];
    if (!isProof(step)) return null;
    if (freeGB() < LIMITS.proofFloorGB) return ['BLOCKED', `free ${freeGB()}G is under the proof's ${LIMITS.proofFloorGB}G`];
    const bays = this.bayRecords();
    return bays.length ? ['INCONCLUSIVE', `another proof's records are in the shared bays ${bays.join(', ')}`] : null;
  }

  envOf(step) {
    if (isProof(step)) {
      const { CARGO_INCREMENTAL, CARGO_PROFILE_DEV_DEBUG, RUSTC_WRAPPER, ...rest } = this.env;
      return { ...rest, DEEP_BUILD_CACHE_BYTES: 'off', DEEP_PROOF_ISSUES: this.issues };
    }
    return { ...this.env, ...step.run[0] === 'cargo' && step.run[1] === 'fetch' ? {} : { CARGO_NET_OFFLINE: 'true' }, ...step.bare ? { RUSTC_WRAPPER: '' } : {} };
  }

  async read(step, at) {
    const log = join(this.out, `${step.name}.log`), report = join(this.out, `${step.name}.tests.log`), mark = join(this.out, `${step.name}.json`), asked = Date.now();
    const tested = step.kind !== 'build', left = Math.floor(LIMITS.testingHour - this.testing);
    const unready = this.unready(step, at, left);
    if (unready) return { state: unready[0], says: `not run: ${unready[1]}` };
    const inside = [process.execPath, join(import.meta.dirname, 'inside.mjs'), mark, String(step.bound), 'taskset', '-c', tested ? LIMITS.testCpus : LIMITS.buildCpus, ...reporting(step, report)];
    const throttled = (kind, ...flags) => [process.execPath, join(CHECKOUT, 'scripts/throttle.mjs'), kind, '--wait', ...flags, '--', ...inside];
    const argv = { build: throttled('build', String(LIMITS.buildWaitMinutes), '--turns', '0'), test: throttled('test', String(Math.min(LIMITS.testWaitMinutes, Math.floor(left / 60)))), lane: inside }[step.kind];
    const checked = tested && !isProof(step), compiles = checked ? this.compiles() : 0;
    for (const file of [mark, report]) rmSync(file, { force: true });
    const memory = this.outOfMemory(), outer = await this.command(argv, log, { cwd: this.folderAt(at), env: this.envOf(step), seconds: tested ? left : undefined }), ended = Date.now();
    if (tested) this.testing += (ended - asked) / 1000;
    if (outer.stopped?.endsWith('s limit')) outer.stopped = 'the testing hour ran out';
    const marked = orElse(() => JSON.parse(readFileSync(mark, 'utf8')), {});
    const record = { ...marked.began >= asked ? marked : {}, ...outer, outOfMemory: this.outOfMemory() - memory }, began = record.began ?? ended;
    let [state, says] = judge(step, record, readFileSync(log, 'utf8'), orElse(() => readFileSync(report, 'utf8'), ''));
    const invalid = (why) => { [state, says] = ['INVALID', `${says}; ${why}`]; };
    const swept = await this.sweep(step), wrote = this.keep(step, at);
    if (state === 'PASS' && step.kind === 'build' && step.run[0] === 'cargo' && !['fetch', 'fmt'].includes(step.run[1]) && !step.bare && !existsSync(this.env.SCCACHE_SERVER_UDS)) invalid('this run\'s own sccache server never started, so what compiled is not known to have kept to its CPUs and memory');
    if (swept) says += `; ${swept} processes it left were stopped by PID`;
    if (wrote) invalid(wrote);
    const compiled = checked ? compiledIn(this.folderAt(at), began) : [], cached = checked ? this.compiles() - compiles : 0;
    if (compiled.length) invalid(`compiled ${compiled.length} crates outside a build step: ${compiled.slice(0, 5).join(' ')}`);
    if (cached > 0) invalid(`${cached} compiles outside a build step went through this run's sccache`);
    else if (cached !== 0 && ['PASS', 'RED'].includes(state)) invalid('this run\'s sccache gives no count, so it is not known whether it compiled');
    if (step.bare) says += `; built without sccache: ${step.bare}`;
    return { state, says, waited: Math.round((began - asked) / 1000), ran: Math.round((ended - began) / 1000) };
  }

  async work() {
    const guard = setInterval(() => {
      const free = orElse(freeGB, NaN);
      if (!(free >= LIMITS.diskGuardGB)) this.halt(`the disk guard: free ${free}G is under ${LIMITS.diskGuardGB}G`);
    }, 20_000);
    try {
      const { plan } = this;
      this.say('START', `runner ${short(this.runner)}, plan ${this.planMd5.slice(0, 8)}: ${plan.steps.length} steps, head ${short(plan.head)}, main ${short(plan.main)} or later; node ${process.version}, free ${orElse(freeGB, '?')}G, load ${loadavg()[0].toFixed(1)}${this.caveats() && `; ${this.caveats()}`}`);
      this.environment();
      const refused = this.unfit() ?? await this.prepare();
      if (refused) return this.finish(this.halted ? 'INCONCLUSIVE' : 'BLOCKED', this.halted ?? refused);
      let over = null;
      for (const step of plan.steps) {
        if (this.moved()) over ??= 'the checkout this runs from changed after its START';
        const at = step.at ?? 'head', wrong = this.halted ? null : over ?? await this.enter(at);
        const reading = { name: step.name, kind: step.kind, at, waited: 0, ran: 0, ...wrong ? { state: 'BLOCKED', says: `not run: ${wrong}` } : await this.read(step, at) };
        this.readings.push(reading);
        if (step.endsRun && reading.state !== 'PASS') over ??= `${step.name} did not pass, and it ends the run`;
      }
      this.finish(worst(this.readings.map(({ state }) => state)), this.halted && `stopped: ${this.halted}`);
    } catch (error) {
      this.finish('BLOCKED', `the runner itself failed: ${error.message}`);
    } finally {
      clearInterval(guard);
    }
  }

  moved() {
    return runnerNow() !== this.runner;
  }

  sccacheStats() {
    const { stdout } = spawnSync(SCCACHE, ['--show-stats', '--stats-format', 'json'], { env: this.env, encoding: 'utf8', timeout: 20_000 });
    return JSON.parse(stdout).stats;
  }

  compiles() {
    if (!existsSync(this.env.SCCACHE_SERVER_UDS)) return 0;
    return orElse(() => {
      const { requests_executed: cacheable, requests_not_cacheable: others, not_cached: reasons } = this.sccacheStats();
      return cacheable + others - RUSTC_QUESTIONS.reduce((sum, reason) => sum + (reasons[reason] ?? 0), 0);
    }, NaN);
  }

  cached() {
    if (!this.env || !existsSync(this.env.SCCACHE_SERVER_UDS)) return null;
    return orElse(() => {
      const stats = this.sccacheStats(), sum = ({ counts }) => Object.values(counts).reduce((all, one) => all + one, 0);
      return `sccache: ${stats.compile_requests} requests, ${sum(stats.cache_hits)} hits, ${sum(stats.cache_misses)} misses`;
    }, 'sccache gave no stats');
  }

  finish(state, why) {
    if (this.ended) return;
    this.ended = true;
    this.code = 1;
    const moved = this.moved() && 'the checkout this runs from changed after its START, so it is not known that what ran is the runner that was read';
    const { plan, readings, trees = {} } = this, unsaid = plan.steps.slice(readings.length).map(({ name }) => name);
    const ran = (builds) => readings.filter(({ kind }) => (kind === 'build') === builds).reduce((sum, reading) => sum + reading.ran, 0);
    const found = worst([state, ...readings.map((reading) => reading.state), moved ? 'INVALID' : 'PASS']), overall = found === 'RED' ? 'PASS' : found;
    const code = overall === 'PASS' ? 0 : this.halted ? 143 : 1;
    const told = this.told('RESULT', [
      `${overall}, PR ${plan.pr ?? 'not open'} for issue ${plan.issue}, ${plan.landing ? 'the landing run' : 'not a landing run, so no before or trace'}`, this.caveats(), why, moved,
      ...Object.entries(trees).map(([at, sha]) => `${at === sha ? 'commit' : at} ${short(sha)}${at === 'main' && sha !== plan.main ? ` (moved from the plan's ${short(plan.main)})` : ''}`), this.slot && `built in slot ${basename(this.slot)}`,
      ...readings.map(({ name, at, state: read, says, waited, ran: seconds }) => `${name} ${read}${at === 'head' ? '' : ` at ${short(at)}`} (${says}; waited ${waited} s, ran ${seconds} s)`),
      unsaid.length && `${this.halted ? 'INCONCLUSIVE' : 'BLOCKED'}, not run: ${unsaid.join(' ')}`, this.made && !this.halted && this.cached(),
      `builds ran ${ran(true)} s, tests and lanes ${ran(false)} s, ${Math.round(this.testing)} s of the testing hour used with waits; logs ${this.out}`,
    ].filter(Boolean).join('; '));
    if (this.env && existsSync(this.env.SCCACHE_SERVER_UDS)) spawnSync(SCCACHE, ['--stop-server'], { env: this.env, stdio: 'ignore', timeout: 20_000 });
    const place = this.leaveSlot();
    const standing = Object.keys(trees).filter((at) => existsSync(this.folderAt(at))).map((at) => `${basename(this.folderAt(at))} ${orElse(() => this.dirty(at).length ? 'changed' : 'clean', 'unread')}`);
    const raw = entries(this.out).filter((file) => file.endsWith('.log') && !orElse(() => lstatSync(file).isFile() && (writeFileSync(file, redact(readFileSync(file, 'utf8'))), true), false));
    const ended = this.told('END', `exit ${told ? code : 1}; ${this.made ? `clone kept at ${this.repo}, its trees ${place}: ${standing.join(', ') || 'none'}` : 'no clone made'}${this.kept.length ? `; kept in it: ${this.kept.join(' ')}` : ''}${raw.length ? `; logs not rewritten, so they may hold the home folder: ${raw.map((file) => basename(file)).join(' ')}` : ''}; nothing deleted, nothing pushed; free ${orElse(freeGB, '?')}G`);
    if (told && ended) this.code = code;
  }
}
