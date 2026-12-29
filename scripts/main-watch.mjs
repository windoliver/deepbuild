// Main is watched (#1333). By rule nothing runs after a merge, so the host's scheduler (launchd or cron, say hourly)
// runs a tick here, in a checkout of the watched repository:
//
//   node scripts/main-watch.mjs tick     one scheduled run
//   node scripts/main-watch.mjs status   the gate a landing reads: `landings open` (exit 0) or `landings paused: …` (1);
//                                        open, a second line names the last clean run, which `deep hub promote` takes
//
// A tick fetches origin's main and, once 5 landings reached it or 6 hours passed since the last run, or while landings
// are paused, runs the unit and lint lanes of that head's own scripts/lanes.mjs, in a checkout of it, through its
// runLanes: under the machine's throttle grants and `deep lease`, with no hosted CI and no model. A failure that
// known-failures.json doesn't list runs again alone. One that passes on a repeat is flaky: INCONCLUSIVE, filed with its
// runs, and nothing pauses. One that holds pauses landings, and is bisected with only the failing test over the
// landings since the last clean run, to name the landing and its issue. A `timing` ID's failure is excused only with
// under one core idle over the run, as INCONCLUSIVE, whatever the load (#4689); and a listed test that passed or a listed skip that ran fails the tick,
// naming the entry (#1873). A pull request reverts that landing and is merged once the failing test passes on it and
// nothing else fails there; the issue reopens naming the failure, and landings open again. A revert that conflicts or
// doesn't clear main starts an attempt on that issue, a headless agent run, and only once that has ended with main
// still red is a person asked, once: a GitHub issue titled `Ask: …`.
// State is kept under ~/.deepbuild/main-watch/, one file per watched repo, owner/name, shared by its worktrees (#4415). Each run of main's head also writes
// settled.json there: the acceptance suites of closed issues that were clean in its last 10 runs, which affected.mjs
// leaves to this job (#3064).
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { idleMark, idleSince } from './benchmark.mjs';
import { readKnown } from './known-lists.mjs';

const LANDINGS = 5;
const HOURS = 6;
const REPEATS = 3;
const LANES = ['unit', 'lint'];
const ATTEMPT_HOURS = 4;
const SETTLED_RUNS = 10;
const TARGET_LIMIT = 100e9;

const git = (cwd, ...args) => {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 2 ** 28 });
  if (run.status !== 0) throw Error(`git ${args.join(' ')}: ${(run.stderr || run.stdout).trim()}`);
  return run.stdout.trim();
};
const tryGit = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 2 ** 28 });
const short = (sha) => sha.slice(0, 10);
const say = (line) => console.log(line);

const repo = (() => {
  const top = tryGit(process.cwd(), 'rev-parse', '--show-toplevel');
  if (top.status !== 0) {
    console.log('BLOCKED main-watch: not in a git repository');
    process.exit(2);
  }
  return top.stdout.trim();
})();
const home = join(homedir(), '.deepbuild', 'main-watch');
const origin = tryGit(repo, 'remote', 'get-url', 'origin').stdout?.trim() ?? '';
const key = createHash('sha256').update(/github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/.exec(origin)?.[1] ?? repo).digest('hex').slice(0, 16);
const stateFile = join(home, `${key}.json`);
const tree = join(home, key, 'tree');

function load() {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8'));
  } catch {
    return { reds: {}, filed: {} };
  }
}
// Written whole and renamed into place, so `status` never reads half a file while a tick runs.
function save(state) {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(`${stateFile}.tmp`, `${JSON.stringify(state, null, 2)}\n`);
  renameSync(`${stateFile}.tmp`, stateFile);
}
const paused = (state) => Object.values(state.reds ?? {});

function gh(...args) {
  const run = spawnSync('gh', args, { cwd: repo, encoding: 'utf8', maxBuffer: 2 ** 28 });
  if (run.status !== 0) throw Error(`gh ${args.slice(0, 2).join(' ')}: ${(run.error?.message ?? run.stderr).trim()}`);
  return run.stdout.trim();
}
const numberOf = (url) => Number(url.match(/(\d+)\s*$/)?.[1]);

/** The checkout the lanes run in, at `sha`: kept between runs, so ignored builds (node_modules, target) stay warm. */
function checkout(sha) {
  if (!existsSync(join(tree, '.git'))) {
    mkdirSync(join(home, key), { recursive: true });
    tryGit(repo, 'worktree', 'prune');
    git(repo, 'worktree', 'add', '--detach', '--force', tree, sha);
  } else {
    git(tree, 'checkout', '-q', '--detach', '--force', sha);
  }
  git(tree, 'clean', '-fdq');
  prepare();
  return tree;
}

/** A Node workspace's dependencies and builds, which its tests import, and the deep-hook its hubs start from target/, through the throttle and the lease as the lanes. */
function prepare() {
  const manifest = join(tree, 'package.json');
  if (!existsSync(manifest) || !JSON.parse(readFileSync(manifest, 'utf8')).workspaces) return;
  const lock = existsSync(join(tree, 'package-lock.json')) ? createHash('sha256').update(readFileSync(join(tree, 'package-lock.json'))).digest('hex') : '';
  const marker = join(home, key, 'installed');
  const steps = [...(existsSync(join(tree, 'node_modules')) && existsSync(marker) && readFileSync(marker, 'utf8') === lock ? [] : [['npm', 'ci', '--no-audit', '--no-fund']]), ['npm', 'run', 'build', '--workspaces', '--if-present'], ['cargo', 'build', '--locked', '-p', 'deep-hook']];
  for (const step of steps) {
    const run = spawnSync(process.execPath, [join(tree, 'scripts/throttle.mjs'), 'build', '--wait', '30', '--', join(tree, 'scripts/lease'), ...step], { cwd: tree, stdio: ['ignore', 'inherit', 'inherit'] });
    if (run.status !== 0) say(`NOTE main-watch: ${step.join(' ')} exited ${run.status ?? run.signal}; the lanes report what that leaves`);
    else if (step[1] === 'ci') writeFileSync(marker, lock);
  }
}

function trimTarget() {
  const target = join(tree, 'target');
  if (!existsSync(target)) return;
  const size = (path) => {
    const du = spawnSync('du', ['-sk', path], { encoding: 'utf8' });
    const kib = Number(du.stdout?.split(/\s/)[0]);
    return du.stdout && Number.isFinite(kib) ? kib * 1024 : null;
  };
  const gb = (bytes) => `${(bytes / 1e9).toFixed(1)} GB`;
  try {
    const used = size(target);
    if (used === null) return say(`NOTE main-watch: target/ at ${target} couldn't be measured with du, so it stays as it is`);
    if (used <= TARGET_LIMIT) return;
    const real = realpathSync(target);
    const lsof = spawnSync('lsof', ['-n', '-P', '-F', 'n'], { encoding: 'utf8', maxBuffer: 2 ** 30 });
    if (lsof.error || lsof.status === null || !lsof.stdout) return say(`NOTE main-watch: target/ at ${target} is ${gb(used)}, over ${gb(TARGET_LIMIT)}, but lsof couldn't list the open files, so it stays as it is`);
    const open = new Set(lsof.stdout.split('\n').filter((line) => line.startsWith(`n${real}/`)).map((line) => line.slice(1)));
    const above = new Set([...open].flatMap((path) => path.slice(real.length + 1).split('/').slice(0, -1).map((_, k, parts) => join(real, ...parts.slice(0, k + 1)))));
    let removed = 0, failed = 0;
    const clear = (dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        try {
          if (!open.has(path) && !above.has(path)) rmSync(path, { recursive: true, force: true });
          else if (entry.isDirectory() && !entry.isSymbolicLink()) {
            clear(path);
            if (!open.has(path) && !readdirSync(path).length) rmdirSync(path);
            continue;
          } else continue;
          removed++;
        } catch {
          failed++;
        }
      }
    };
    clear(real);
    const left = size(target);
    const kept = [...open].map((path) => path.slice(real.length + 1));
    say(`CLEARED main-watch: target/ at ${target} was ${gb(used)}, over ${gb(TARGET_LIMIT)}; removed ${removed} entries of it before the lanes, leaving ${left === null ? 'a size du couldn\'t read' : gb(left)}${kept.length ? `; kept ${kept.length} a running process has open: ${kept.slice(0, 5).join(', ')}${kept.length > 5 ? ', …' : ''}` : ''}${failed ? `; ${failed} couldn't be removed` : ''}`);
  } catch (error) {
    say(`NOTE main-watch: target/ at ${target} wasn't cleared: ${error.message}`);
  }
}

// Runs `lanes` (names in checks, or lane objects) of the checkout's own lanes.mjs through its runLanes, in a child so
// each commit's module loads fresh, and reads the evidence record each lane wrote. A lint lane's failures are its
// findings, read as affected.mjs reads them when the checkout can load it.
const RUNNER = `import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [cwd, spec, out] = process.argv.slice(1);
const mod = await import(pathToFileURL(join(cwd, 'scripts/lanes.mjs')).href);
const wanted = JSON.parse(spec);
const lanes = wanted.names ? mod.checks.filter(({ name }) => wanted.names.includes(name)) : wanted.lanes;
const tree = mod.exactTree(cwd);
const outputs = {}, print = console.log;
let current;
console.log = (...parts) => {
  const line = parts.join(' ');
  current = line.match(/^RUN (.+)$/)?.[1] ?? current;
  if (current) outputs[current] = (outputs[current] ?? '') + line + '\\n';
  print(...parts);
};
const status = mod.runLanes(lanes, { cwd, timedWait: 5 });
console.log = print;
const read = (name) => { try { return JSON.parse(readFileSync(join(homedir(), '.deepbuild', 'lanes', tree + '-' + name.replace(/\\W+/g, '-') + '.json'), 'utf8')); } catch { return null; } };
let lintFindings;
try { ({ lintFindings } = await import(pathToFileURL(join(cwd, 'scripts/affected.mjs')).href)); } catch {}
const verdicts = ['FAIL', 'INVALID', 'BLOCKED', 'INCONCLUSIVE', 'PASS', 'RUN', 'LISTED', 'NOTE', 'SKIP'];
const result = lanes.map(({ name }) => {
  const record = read(name);
  // runLanes prints each lane's verdict after every lane ran; those lines aren't the lane's own findings.
  const own = (outputs[name] ?? '').split('\\n').filter((line) => !verdicts.some((word) => line.startsWith(word + ' ' + name + ' ') || line.startsWith(word + ' ' + name + ':') || line === word + ' ' + name)).join('\\n');
  const findings = name === 'lint' && lintFindings && record && record.state !== 'PASS' ? lintFindings(cwd, name, own, 1) : null;
  return { name, record, findings };
});
writeFileSync(out, JSON.stringify({ status, lanes: result }));
`;

/**
 * What a run of `lanes` at `sha` found: each failing ID with its message, the IDs that passed, the listed failures, and
 * the lanes that read neither PASS nor FAIL, so proved nothing. `lanes` may be a function of the checkout. `excuse`, set
 * only for the tick's own run of main's head, excuses a listed timing budget's FAIL with under one core idle; every run after it
 * (repeats, bisection, a revert's) reads a budget strictly, as any unlisted one.
 */
function runAt(sha, lanes = { names: LANES }, excuse = false) {
  const cwd = checkout(sha);
  if (typeof lanes === 'function') lanes = lanes();
  if (!lanes) return { failing: new Map(), passed: new Set(), listed: [], unproven: [], stale: new Set(), excused: new Set() };
  const scratch = mkdtempSync(join(tmpdir(), 'deep-main-watch-'));
  try {
    const out = join(scratch, 'result.json');
    const mark = excuse ? idleMark() : null;
    spawnSync(process.execPath, ['--input-type=module', '-e', RUNNER, cwd, JSON.stringify(lanes), out], { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
    const idle = mark && idleSince(mark);
    const result = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { lanes: [] };
    const known = (() => {
      try {
        return { failures: {}, lint: {}, timing: [], skips: [], ...readKnown(cwd) };
      } catch {
        return { failures: {}, lint: {}, timing: [], skips: [] };
      }
    })();
    // A timing budget is excused only with under one core idle over the run, as classify in affected.mjs reads it
    // (#4689); with a core or more idle, or no reading, its failure is new (#1873). The load is a reading only.
    const loadNow = process.env.DEEP_MAIN_WATCH_LOAD ? Number(process.env.DEEP_MAIN_WATCH_LOAD) : loadavg()[0];
    const loaded = excuse && typeof idle === 'number' && idle < 1000;
    const failing = new Map(), passed = new Set(), listed = [], unproven = [], stale = new Set(), excused = new Set();
    for (const { name, record, findings } of result.lanes) {
      if (!record) {
        failing.set(`lane ${name}`, 'the lane left no evidence record');
        continue;
      }
      if (record.state === 'PASS') passed.add(`lane ${name}`);
      else if (record.state !== 'FAIL') unproven.push(`${record.state} ${name}`);
      for (const test of record.tests ?? []) {
        // An entry whose test ran to an end it doesn't list is no longer true, and takes the tick down with it (#1873).
        // A skip a `skips` entry covers reads LISTED (readRun, lanes.mjs), so a PASS or FAIL is a test that ran.
        if ((test.state === 'PASS' || test.state === 'FAIL') && known.skips.some(({ id }) => id === test.id)) stale.add(`${test.id} is listed in skips, but its test ran to ${test.state}`);
        if (test.state === 'PASS') {
          passed.add(test.id);
          if (Object.hasOwn(known.failures, test.id)) stale.add(`${test.id} is listed in failures, but its test passed`);
          if (known.timing.includes(test.id)) stale.add(`${test.id} is listed in timing, but its test passed`);
        } else if (test.state !== 'FAIL') continue;
        else if (known.failures[test.id]) listed.push(test.id);
        else if (loaded && known.timing.includes(test.id)) {
          excused.add(test.id);
          unproven.push(`INCONCLUSIVE ${test.id}: a timing budget, unmeasured with ${idle / 1000} cores idle over the run (load ${loadNow.toFixed(1)})`);
        } else failing.set(test.id, test.note ?? '');
      }
      if (record.state !== 'FAIL' || (record.tests ?? []).some(({ state }) => state === 'FAIL')) continue;
      if (!findings) failing.set(`lane ${name}`, `the ${name} lane failed outside any test`);
      else {
        const counts = new Map();
        for (const { state, key: finding } of findings) {
          if (state !== 'FAIL') continue;
          counts.set(finding, (counts.get(finding) ?? 0) + 1);
          if (counts.get(finding) > (known.lint[finding] ?? 0)) failing.set(finding, 'lint');
          else listed.push(finding);
        }
      }
    }
    if (!result.lanes.length) failing.set('lane runner', 'the lanes could not be run');
    return { failing, passed, listed, unproven, stale, excused, tests: result.lanes.flatMap(({ record }) => record?.tests ?? []) };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const isTest = (id) => /^(cargo .+|\S+) › /.test(id);
const laneOf = (id) => (id.startsWith('lane ') ? id.slice(5) : id.startsWith('cargo ') || isTest(id) ? null : 'lint');
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * Failures run again apart from the lanes: tests by their runner, one command a runner, a lint finding's lane, or the
 * lane that failed outside a test; null when this checkout has none of their test files.
 */
function aloneLanes(ids) {
  const lane = (commands) => ({ lanes: [{ name: 'main-watch', commands, fix: 'Repair the behavior named by the failing test.' }] });
  const whole = laneOf(ids[0]);
  if (whole) return { names: [whole] };
  const commands = [], vitest = { files: new Set(), names: new Set() }, node = { files: new Set(), names: new Set() };
  for (const id of ids) {
    if (id.startsWith('cargo ')) {
      const [target, name] = id.slice(6).split(' › ');
      commands.push(['cargo', 'test', '--locked', ...target.split(' '), ...(name ? ['--', '--exact', name] : [])]);
      continue;
    }
    const [file, ...names] = id.split(' › ');
    if (!existsSync(join(tree, file))) continue;
    const runner = file.endsWith('.ts') || /from ['"]vitest['"]/.test(readFileSync(join(tree, file), 'utf8')) ? vitest : node;
    runner.files.add(file);
    runner.names.add(escape(names.at(-1)));
  }
  const pattern = ({ names }) => [...names].join('|');
  if (vitest.files.size) commands.push([process.execPath, 'node_modules/vitest/vitest.mjs', 'run', ...vitest.files, '-t', pattern(vitest)]);
  if (node.files.size) commands.push([process.execPath, '--test', `--test-name-pattern=${pattern(node)}`, ...node.files]);
  return commands.length ? lane(commands) : null;
}
/** Whether a run shows `id` cleared: a test or lane that passed, or a lint finding no longer found. */
const cleared = ({ failing, passed }, id) => !failing.has(id) && (passed.has(id) || !(isTest(id) || id.startsWith('lane ')));
const verdictOf = (run, id) => (run.failing.has(id) ? true : cleared(run, id) ? false : null);
/** Whether `id` fails run alone at `sha`: true, false, or null when that commit doesn't run it. */
const failsAt = (sha, id) => verdictOf(runAt(sha, () => aloneLanes([id])), id);
const laneRuns = new Map();
function failsInRound(round, sha, id) {
  const lane = laneOf(id), key = `${round} ${sha} ${lane}`;
  if (!lane) return failsAt(sha, id);
  if (!laneRuns.has(key)) laneRuns.set(key, runAt(sha, { names: [lane] }));
  return verdictOf(laneRuns.get(key), id);
}
function failTogether(round, sha, ids) {
  if (ids.length === 1 || !ids.every(isTest)) return new Map(ids.map((id) => [id, failsInRound(round, sha, id)]));
  const run = runAt(sha, () => aloneLanes(ids));
  return new Map(ids.map((id) => [id, verdictOf(run, id)]));
}

/** A landing's issue and pull request, from its message, or the body of the pull request its subject names. */
function issueOf(sha) {
  const message = git(repo, 'log', '-1', '--format=%B', sha);
  const pr = Number(message.match(/^Merge pull request #(\d+)/)?.[1]) || undefined;
  const ref = /\b(?:Closes|Fixes|Resolves|Part of)\s+#(\d+)/i;
  let issue = Number(message.match(ref)?.[1]) || undefined;
  if (!issue && pr) {
    try {
      issue = Number(gh('pr', 'view', String(pr), '--json', 'body', '-q', '.body').match(ref)?.[1]) || undefined;
    } catch {}
  }
  return { issue, pr };
}

/** Files an issue and returns its number. */
const file = (title, body) => numberOf(gh('issue', 'create', '--title', title, '--body', body));

/**
 * Bisects the first-parent landings after the last clean run, up to the head the failure was found on, with only the
 * failing test. A failure that also fails at the last clean run's commit, or with no clean run, has no landing.
 */
function bisect(red, clean) {
  if (!clean) return null;
  const line = git(repo, 'rev-list', '--first-parent', '--reverse', `${clean}..${red.since}`).split('\n').filter(Boolean);
  if (!line.length || failsAt(clean, red.id)) return null;
  let good = -1, bad = line.length - 1;
  while (bad - good > 1) {
    const mid = Math.floor((good + bad) / 2);
    if (failsAt(line[mid], red.id)) bad = mid;
    else good = mid;
  }
  return line[bad];
}

/** A pull request reverting the landing on main's head, merged once the failing test passes and nothing else fails. */
function revert(red, head, failingAtHead) {
  checkout(head);
  const merge = git(repo, 'rev-list', '--parents', '-n', '1', red.landing).split(' ').length > 2;
  const reverted = tryGit(tree, 'revert', '--no-edit', ...(merge ? ['-m', '1'] : []), red.landing);
  if (reverted.status !== 0) {
    tryGit(tree, 'revert', '--abort');
    say(`NOTE main-watch: the revert of ${short(red.landing)} conflicts on main`);
    return 'conflicts';
  }
  const branch = `main-watch/revert-${short(red.landing)}`;
  git(tree, 'push', '-q', '--force', 'origin', `HEAD:refs/heads/${branch}`);
  const pr = numberOf(gh('pr', 'create', '--base', 'main', '--head', branch, '--title', `Revert ${short(red.landing)}: ${red.id} fails on main`,
    '--body', `${red.id} fails on main since ${short(red.landing)}${red.issue ? ` (#${red.issue})` : ''}, found by the main watch (#1333). It lands once that test passes here and nothing else fails.`));
  red.revertPr = pr;
  const commit = git(tree, 'rev-parse', 'HEAD');
  const run = runAt(commit);
  const others = [...run.failing.keys()].filter((id) => !failingAtHead.has(id));
  if (!cleared(run, red.id) || others.length || run.unproven.length) {
    say(`NOTE main-watch: the revert #${pr} doesn't clear main: ${run.failing.has(red.id) ? `${red.id} still fails` : others.length ? `it fails ${others.join(', ')}` : run.unproven.length ? `its lanes read ${run.unproven.join(', ')}` : `${red.id} didn't run`}`);
    try { gh('pr', 'close', String(pr), '--comment', 'The revert does not clear main, so an attempt on the issue takes over.'); } catch {}
    return 'stays red';
  }
  gh('pr', 'merge', String(pr), '--merge');
  say(`PASS main-watch: the revert #${pr} of ${short(red.landing)} landed`);
  if (red.issue) gh('issue', 'reopen', String(red.issue), '--comment', `Reopened by the main watch: ${red.id} fails on main since this issue's landing ${short(red.landing)}, which #${pr} reverted.`);
  return 'landed';
}

/**
 * A headless agent run on the issue, in a checkout of main's head; it ends when the agent exits. The agent runs under
 * its own settings and the user-level DeepBuild hooks, so it can't change a check.
 */
function attempt(reds, issue, head, why) {
  const bin = ['claude', 'codex'].find((name) => spawnSync('sh', ['-c', `command -v ${name}`]).status === 0);
  if (!bin) {
    say(`NOTE main-watch: no claude or codex on PATH, so no attempt on #${issue} starts`);
    return;
  }
  checkout(head);
  const [red] = reds, one = reds.length === 1;
  const prompt = `Main is red: ${one ? `${red.id} fails` : `${reds.length} failures`} on main at ${short(head)}${red.landing ? `, since landing ${short(red.landing)}` : ''}, and ${why}.${one ? '' : `\n\n${listOf(reds)}\n\n`} Work issue #${issue}: make ${one ? 'that test' : 'each of them'} pass on main without weakening, skipping or editing any check, on a branch of your own, and open a pull request that says Fixes #${issue}.`;
  say(`RUN main-watch: an attempt on #${issue} with ${bin}`);
  spawnSync(bin, bin === 'claude' ? ['-p', prompt] : ['exec', prompt], { cwd: tree, stdio: ['ignore', 'inherit', 'inherit'], timeout: ATTEMPT_HOURS * 3_600_000 });
}

function fetchHead() {
  git(repo, 'fetch', '-q', 'origin', 'main');
  return git(repo, 'rev-parse', 'origin/main');
}

const listOf = (reds) => reds.map(({ id }) => `- ${id}`).join('\n');
const titleOf = (reds) => (reds.length === 1 ? reds[0].id : `${reds.length} failures with no landing to blame`);

function name(state, red) {
  if (red.named) return;
  red.landing = bisect(red, state.clean) ?? undefined;
  Object.assign(red, red.landing ? issueOf(red.landing) : {});
  red.named = true;
  if (red.landing) say(`FAIL main-watch: ${red.id} fails on main since landing ${short(red.landing)}${red.issue ? ` (#${red.issue}` : ' (no issue'}${red.pr ? `, PR #${red.pr})` : ')'}`);
  else say(`FAIL main-watch: ${red.id} fails on main, and no landing since the last clean run ${state.clean ? short(state.clean) : '(none yet)'} caused it`);
  save(state);
}

function settle(state, reds, head, failingAtHead) {
  const [red] = reds, one = reds.length === 1;
  const mark = (fields) => {
    for (const each of reds) Object.assign(each, fields);
    save(state);
  };
  if (!red.issue) mark({ issue: file(`Main is red: ${titleOf(reds)}`, `The main watch (#1333) found ${one ? red.id : `these ${reds.length}`} failing on main at ${short(red.since)}${red.landing ? `, since landing ${short(red.landing)}` : ', with no landing to blame'}.\n\n${one ? red.message ?? '' : listOf(reds)}`) });
  if (red.landing && !red.revert) {
    mark({ revert: revert(red, head, failingAtHead) });
    if (red.revert === 'landed') return 'landed';
  }
  if (!red.attempted) {
    attempt(reds, red.issue, head, red.landing ? (red.revert === 'conflicts' ? 'its revert conflicts' : 'its revert does not clear main') : `no landing since the last clean run caused ${one ? 'it' : 'them'}`);
    mark({ attempted: Date.now() });
  }
  if (!red.asked) {
    const now = fetchHead(), left = reds.filter(({ id }) => failsInRound('ask', now, id) !== false);
    if (!left.length) {
      say(`NOTE main-watch: ${titleOf(reds)} ${one ? 'passes' : 'pass'} on main at ${short(now)} after the attempt; the next tick runs the lanes there`);
      return 'red';
    }
    mark({ asked: file(`Ask: main is red: ${titleOf(left)} (#${red.issue})`, `${left.length === 1 ? `${left[0].id} fails` : `These ${left.length} fail`} on main at ${short(now)}${red.landing ? `, since landing ${short(red.landing)}` : ''}. The automatic recoveries ended without clearing ${left.length === 1 ? 'it' : 'them'}: ${red.revert === 'conflicts' ? 'its revert conflicts' : red.revert ? 'its revert does not clear main' : 'there was no landing to revert'}, and the attempt on #${red.issue} ended. Landings stay paused until main is clean.${left.length === 1 ? '' : `\n\n${listOf(left)}`}`) });
    say(`ASK main-watch: #${red.asked} for ${titleOf(left)}; landings stay paused`);
  }
  return 'red';
}

/**
 * The settled list (#3064; docs/parallel-proof.md, section 12b), written after each run of main's head: each suite
 * tests/acceptance/<issue>/ whose issue is closed as completed and which was clean in the last SETTLED_RUNS runs, by the
 * ID of its folder in the tree that ran. A suite is clean in a run when every test file of its folder reported a test
 * and every test they reported read PASS; any other run, and a change to the folder, start its count again. affected.mjs
 * leaves a listed suite to this job. A list that can't be worked out is removed and every count starts again, so
 * nothing stays settled on an old one.
 */
function writeSettled(state, head, tests) {
  const file = join(home, 'settled.json');
  try {
    const folders = git(repo, 'ls-tree', head, 'tests/acceptance/').split('\n').flatMap((line) => {
      const [, id, path] = line.match(/^\d+ tree (\w+)\t(tests\/acceptance\/\d+)$/) ?? [];
      return id ? [[`${path}/`, id]] : [];
    });
    const files = git(repo, 'ls-tree', '-r', '--name-only', head, 'tests/acceptance/').split('\n').filter((path) => /\.test\.(?:mjs|js|ts)$/.test(path));
    const before = state.suites ?? {};
    state.suites = {};
    // A row of the test runner's own that names no file, as a report that ends before its run did or an unhandled error
    // (reportResults, lanes.mjs), leaves every file's tests unknown: no suite was clean in such a run. A report with a
    // line that doesn't parse leaves no row at all (testsOf), so its command's suites have no reporting file.
    const whole = !tests.some((test) => /^vitest (?:report|› unhandled error)$/.test(test.id));
    for (const [folder, id] of folders) {
      const own = files.filter((path) => path.startsWith(folder)), results = tests.filter((test) => test.id.startsWith(folder));
      const clean = whole && own.length > 0 && own.every((path) => results.some((test) => test.id.startsWith(`${path} `))) && results.every((test) => test.state === 'PASS');
      state.suites[folder] = { files: id, runs: clean ? (before[folder]?.files === id ? before[folder].runs : 0) + 1 : 0 };
    }
    const due = folders.filter(([folder]) => state.suites[folder].runs >= SETTLED_RUNS);
    let closed = new Set(), unread = '';
    if (due.length) {
      try {
        closed = new Set(JSON.parse(gh('issue', 'list', '--state', 'closed', '--limit', '100000', '--json', 'number,stateReason')).filter(({ stateReason }) => stateReason === 'COMPLETED').map(({ number }) => String(number)));
      } catch (error) {
        unread = `; ${due.length} had ${SETTLED_RUNS} clean runs, but which issues are closed can't be read (${error.message})`;
      }
    }
    const suites = Object.fromEntries(due.filter(([folder]) => closed.has(folder.split('/')[2])));
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ tree: git(repo, 'rev-parse', `${head}^{tree}`), suites }, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
    say(`SETTLED main-watch: ${Object.keys(suites).length} of ${folders.length} suites on main at ${short(head)}${unread}`);
  } catch (error) {
    state.suites = {};
    for (const path of [file, `${file}.tmp`]) rmSync(path, { force: true });
    say(`NOTE main-watch: no settled list for ${short(head)}: ${error.message}`);
  }
}

function tick() {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const lock = join(home, `${key}.lock`);
  let held;
  try {
    held = openSync(lock, 'wx');
    writeFileSync(held, String(process.pid));
  } catch {
    let pid, alive = false;
    try { pid = Number(readFileSync(lock, 'utf8')); } catch { return tick(); }
    // Signal 0 only asks whether the holder still runs.
    try { process.kill(pid, 0); alive = true; } catch {}
    if (alive) return say(`main-watch: a tick is already running (pid ${pid})`);
    rmSync(lock, { force: true });
    return tick();
  }
  try {
    run();
  } finally {
    closeSync(held);
    rmSync(lock, { force: true });
  }
}

function run() {
  const state = load();
  state.reds ??= {};
  state.filed ??= {};
  const head = fetchHead();
  if (state.last && !paused(state).length) {
    const count = tryGit(repo, 'rev-list', '--first-parent', '--count', `${state.last.head}..${head}`);
    const landings = count.status === 0 ? Number(count.stdout.trim()) : Infinity;
    const hours = (Date.now() - state.last.at) / 3_600_000;
    if (landings < LANDINGS && hours < HOURS) return say(`main-watch: not due: ${landings} of ${LANDINGS} landings since ${short(state.last.head)}, ${hours.toFixed(1)} of ${HOURS} hours`);
  }
  say(`RUN main-watch: the ${LANES.join(' and ')} lanes on main at ${short(head)}`);
  trimTarget();
  const { failing, listed, unproven, stale, excused, tests } = runAt(head, undefined, true);
  state.last = { head, at: Date.now() };
  writeSettled(state, head, tests);
  // The counts are kept with the list, whatever becomes of the tick after it; the rest of the state is saved as before.
  save({ ...load(), suites: state.suites });
  for (const id of listed) say(`KNOWN ${id}`);
  // A stale entry would read a later failure of its test as known: the tick fails, naming it, so the list is mended.
  // It pauses no landing, since nothing on main broke, but the run isn't a clean one.
  for (const line of stale) say(`FAIL main-watch: ${line} on main at ${short(head)}: take it out of scripts/known-failures.json`);
  if (stale.size) process.exitCode = 1;
  for (const lane of unproven) say(`INCONCLUSIVE main-watch: ${lane} on main at ${short(head)}, so this run isn't a clean one`);
  // A held failure no longer failing is cleared, unless it failed unmeasured with under one core idle (#1873); a new one runs again
  // alone, and pauses landings only if it holds. A tree the landing queue read back as other than its verdict's (#1331)
  // is no test's: it holds until its revert lands.
  for (const [id, red] of Object.entries(state.reds)) if (!failing.has(id) && !excused.has(id) && !red.readBack) delete state.reds[id];
  const fresh = [...failing].filter(([id]) => !state.reds[id]);
  for (const group of Map.groupBy(fresh, ([id, message]) => (isTest(id) && message ? message : `${id}\n`)).values()) {
    const ids = group.map(([id]) => id), [[, message]] = group, together = ids.length > 1;
    const runs = new Map(ids.map((id) => [id, [`FAIL on ${short(head)} in the ${LANES.join(' and ')} lanes`]]));
    const flaky = [];
    for (let k = 1; k <= REPEATS && flaky.length < ids.length; k++) {
      const left = ids.filter((id) => !flaky.includes(id)), verdicts = failTogether(`repeat ${k}`, head, left);
      for (const id of left) {
        const passes = verdicts.get(id) === false;
        if (passes) flaky.push(id);
        runs.get(id).push(`${passes ? 'PASS' : 'FAIL'} on ${short(head)} run ${together ? `again with the ${left.length - 1} others left of the ${ids.length} failing with its message` : 'alone'}, repeat ${k} of ${REPEATS}`);
      }
    }
    for (const id of flaky) say(`INCONCLUSIVE main-watch: ${id} failed on main at ${short(head)} and passed run ${together ? 'again' : 'alone'}, so it reads flaky; landings stay open`);
    const unfiled = flaky.filter((id) => !state.filed[id]);
    if (unfiled.length) {
      const one = unfiled.length === 1, [first] = unfiled;
      const issue = one
        ? file(`Flaky: ${first}`, `INCONCLUSIVE: ${first} failed on main at ${short(head)} and passed when run ${together ? 'again' : 'alone again'} (the main watch, #1333).\n\n${message}\n\nRuns:\n${runs.get(first).map((line) => `- ${line}`).join('\n')}`)
        : file(`Flaky: ${unfiled.length} tests failing with one message`, `INCONCLUSIVE: these ${unfiled.length} tests failed on main at ${short(head)} with one message and passed when run again together (the main watch, #1333).\n\n${message}\n\nTests, with their runs again repeat by repeat:\n${unfiled.map((id) => `- ${id}: ${runs.get(id).slice(1).map((line) => line.split(' ')[0]).join(', ')}`).join('\n')}`);
      for (const id of unfiled) state.filed[id] = issue;
      save(state);
    }
    for (const id of ids.filter((each) => !flaky.includes(each))) {
      state.reds[id] = { id, since: head, message: failing.get(id), runs: runs.get(id) };
      say(`FAIL main-watch: ${id} fails on main at ${short(head)} on every repeat; landings paused`);
      save(state);
    }
  }
  let landed = false;
  for (const red of paused(state)) {
    name(state, red);
    // A revert's run reads budgets strictly, so what the head's run excused is the head's too, not the revert's (#1873).
    if (!red.landing || settle(state, [red], head, new Set([...failing.keys(), ...excused])) !== 'landed') continue;
    // The revert's tree was run whole. Main is clean there if it holds nothing else and nothing else landed since;
    // otherwise the failure stays held until a tick runs the lanes on main without it.
    landed = true;
    const now = fetchHead();
    if (paused(state).length === 1 && git(repo, 'rev-parse', `${now}^{tree}`) === git(tree, 'rev-parse', 'HEAD^{tree}')) {
      delete state.reds[red.id];
      if (!stale.size) state.clean = now;
      state.last = { head: now, at: Date.now() };
    }
    break;
  }
  const unblamed = landed ? [] : paused(state).filter(({ landing }) => !landing);
  for (const reds of Map.groupBy(unblamed, ({ issue }) => issue).values()) settle(state, reds, head);
  if (!landed && !paused(state).length && !unproven.length && !stale.size) state.clean = head;
  save(state);
  say(paused(state).length ? `landings paused: main is red: ${paused(state).map(({ id }) => id).join(', ')}` : 'landings open');
}

function status() {
  const state = load();
  const reds = paused(state);
  // The commit `deep hub promote` may take (#1334): the head of the last run that found nothing new failing.
  if (!reds.length) return say(`landings open${state.clean ? `\nlast clean run: ${state.clean}` : ''}`);
  say(`landings paused: main is red: ${reds.map(({ id, landing, issue }) => `${id}${landing ? ` since ${short(landing)}` : ''}${issue ? ` (#${issue})` : ''}`).join('; ')}`);
  process.exitCode = 1;
}

const command = process.argv[2];
if (command === 'tick') {
  process.env.CARGO_INCREMENTAL = '0';
  tick();
}
else if (command === 'status') status();
else {
  console.log('usage: node scripts/main-watch.mjs tick|status');
  process.exitCode = 2;
}
