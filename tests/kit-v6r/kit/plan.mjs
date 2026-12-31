import { PACKAGES_BUILDS } from './builds.mjs';

export const LIMITS = {
  jobs: 4,
  proofJobs: 2,
  exitSeconds: 120,
  shortGiB: 7,
  buildCpus: '0-9',
  testCpus: '10-15',
  testingHour: 3600,
  proofSeconds: 3300,
  proofSecondsMost: 7200,
  wrongProgramsInTheHour: 20,
  secondsAWrongProgram: 60,
  longerProofsUntil: '2027-02-01',
  buildWaitMinutes: 240,
  testWaitMinutes: 30,
  gateSeconds: 86_400,
  diskGuardGB: 40,
  proofFloorGB: 70,
  secondProofGiB: 72,
  secondProofBusy: 3,
  busySeconds: 60,
};
export const TREES = ['head', 'trial', 'main', 'base'];
export const RUN_NAME = /^[a-z][a-z0-9]{2,19}$/;

const SHA = /^[0-9a-f]{40}$/;
const PRINTABLE = /^[\x20-\x7e]+$/;
const HELPERS = ['deep-hook', 'deep-js-list', 'deep-evidence'];
const VITEST = 'node_modules/vitest/vitest.mjs';
const TSC = 'node_modules/typescript/bin/tsc';

const words = (min, max) => (value) => typeof value === 'string' && PRINTABLE.test(value) && value.trim().length >= min && value.length <= max;
const whole = (min, max) => (value) => Number.isInteger(value) && value >= min && value <= max;
const TOP = {
  pr: { says: 'a pull request number, or null before one is open', ok: (value) => value === null || whole(1, 999_999)(value) },
  issue: { says: 'an issue number', ok: whole(1, 999_999) },
  branch: { says: 'a branch name', ok: (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value) && !value.includes('..') },
  head: { says: '40 hex digits', ok: (value) => SHA.test(value) },
  main: { says: '40 hex digits', ok: (value) => SHA.test(value) },
  session: { says: 'the name your queue lines carry, 3 to 120 printable characters, without coord-test-runs', ok: (value) => words(3, 120)(value) && !/coord-test-runs/i.test(value) },
  landing: { says: 'true or false', ok: (value) => typeof value === 'boolean' },
  diskGB: { says: 'the GB this run writes, 1 to 150', ok: whole(1, 150) },
  steps: { says: 'a list of 1 to 60 steps', ok: (value) => Array.isArray(value) && value.length >= 1 && value.length <= 60 },
};
const TOP_OPTIONAL = {
  reuse: { says: '"off", or left out', ok: (value) => value === 'off' },
  ruledProofSeconds: { says: "the seconds a RULING of the coordinator gives this run's one proof, 7201 to 14400, or left out", ok: whole(7201, 14_400) },
  earlierRecord: { says: "the name of an earlier run of this pull request, whose proof's record this run's one proof is given, or left out", ok: (value) => typeof value === 'string' && RUN_NAME.test(value) },
};
/** The only settings a plan may give a step: programs installed for this user and the converted file of #5510, each by its path under ~/.local/share. */
export const SETTINGS = ['TLA2TOOLS', 'JAVA', 'DEEP_5510_CONVERTED_GLB'];
/** The paths a plan's step may name as written (#6592): the canvas kit's ledger alone. */
export const WRITTEN = ['crates/deep-show/kit-ledger.json'];
const SHARED_PATH = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
const STEP = {
  name: { says: 'lower-case letters, digits and dashes, 2 to 32', ok: (value) => typeof value === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(value) },
  kind: { says: 'build, test or lane', ok: (value) => ['build', 'test', 'lane'].includes(value) },
  run: { says: 'the command as a list of printable words', ok: (value) => Array.isArray(value) && value.length >= 2 && value.every(words(1, 400)) },
  bound: { says: 'whole seconds, 10 to 14400', ok: whole(10, 14_400) },
};
const STEP_OPTIONAL = {
  at: { says: `${TREES.join(', ')} or 40 hex digits`, ok: (value) => TREES.includes(value) || SHA.test(value) },
  needs: { says: 'a list of build step names', ok: (value) => Array.isArray(value) && value.length > 0 && value.every((one) => typeof one === 'string') },
  fails: { says: 'the words the expected failure prints, 4 to 200 characters', ok: words(4, 200) },
  expects: { says: 'whole seconds, 60 to 14400', ok: whole(60, 14_400) },
  bare: { says: 'why this build must run without sccache, 10 to 200 characters', ok: words(10, 200) },
  noHelpers: { says: 'why this step needs neither the hub\'s helpers nor the built packages, 10 to 200 characters', ok: words(10, 200) },
  endsRun: { says: 'true, or left out', ok: (value) => value === true },
  writes: { says: `a list of the paths the step writes in the tree, of ${WRITTEN.join(', ')}`, ok: (value) => Array.isArray(value) && value.length > 0 && value.every((path, at) => WRITTEN.includes(path) && value.indexOf(path) === at) },
  standsFrom: { says: 'the name of an earlier run of this pull request whose step of this name wrote what this tree holds', ok: (value) => typeof value === 'string' && RUN_NAME.test(value) },
  env: {
    says: `an object with ${SETTINGS.join(' or ')}, each a path under ~/.local/share, written without that part`,
    ok: (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0 && Object.entries(value).every(([name, path]) => SETTINGS.includes(name) && typeof path === 'string' && path.length <= 200 && SHARED_PATH.test(path)),
  },
};

function keysOf(where, object, required, optional, errors) {
  if (object === null || typeof object !== 'object' || Array.isArray(object)) return errors.push(`${where} is not an object`);
  for (const key of Object.keys(object)) if (!Object.hasOwn(required, key) && !Object.hasOwn(optional, key)) errors.push(`${where} has an unknown key ${key}`);
  for (const key of Object.keys(required)) if (!Object.hasOwn(object, key)) errors.push(`${where} has no ${key}`);
  for (const [key, rule] of Object.entries({ ...required, ...optional })) if (Object.hasOwn(object, key) && !rule.ok(object[key])) errors.push(`${where}: ${key} must be ${rule.says}`);
}

const valuesOf = (args, ...flags) => args.flatMap((arg, at) => {
  const joined = flags.find((flag) => arg.startsWith(`${flag}=`));
  if (joined) return [arg.slice(joined.length + 1)];
  if (flags.includes(arg)) return [args[at + 1] ?? ''];
  return flags.includes('-j') && /^-j\d+$/.test(arg) ? [arg.slice(2)] : [];
});
const beforeDashes = (args) => (args.includes('--') ? args.slice(0, args.indexOf('--')) : args);

function cargoErrors(args) {
  const [command, ...rest] = args, own = beforeDashes(rest), errors = [];
  if (!['build', 'test', 'clippy', 'fmt', 'fetch'].includes(command)) return [`cargo ${command} is not one of build, test, clippy, fmt, fetch`];
  if (command !== 'fmt' && !own.includes('--locked') && !own.includes('--frozen')) errors.push('cargo runs with --locked or --frozen');
  const refused = own.find((arg) => /^(--config|--target-dir|--artifact-dir|-Z|-C)/.test(arg));
  if (refused) errors.push(`cargo ${refused} is refused`);
  if (command === 'clippy' && !(own.includes('--all-targets') && args.join(' ').endsWith('-- -D warnings'))) errors.push('cargo clippy runs with --all-targets and ends in -- -D warnings');
  if (valuesOf(own, '-j', '--jobs').some((jobs) => !/^[1-9]\d*$/.test(jobs) || Number(jobs) > LIMITS.jobs)) errors.push(`cargo runs at most ${LIMITS.jobs} jobs`);
  return errors;
}

const NPM_SCRIPTS = ['run generate -w @deepbuild/contracts', 'run build --workspaces --if-present'];
function npmErrors(args) {
  const [command, ...rest] = args;
  if (command === 'ci') return rest.every((arg) => ['--no-audit', '--no-fund'].includes(arg)) ? [] : ['npm ci takes only --no-audit and --no-fund'];
  return NPM_SCRIPTS.includes(args.join(' ')) ? [] : [`npm runs only ci, ${NPM_SCRIPTS.join(' or ')}`];
}

const nodeProgram = (args) => args.find((arg) => !arg.startsWith('-'));
const VITEST_FLAG = /^--(reporter=verbose|no-file-parallelism|(root|config|project|pool)=.+|(maxWorkers|testTimeout|hookTimeout)=\d+)$/;
function nodeErrors(args) {
  const at = args.findIndex((arg) => !arg.startsWith('-')), flags = at < 0 ? args : args.slice(0, at);
  const refused = flags.find((flag) => !/^(--test|--test-(reporter|concurrency|timeout|name-pattern)=.+|--experimental-transform-types|--no-warnings)$/.test(flag));
  if (refused) return [`node ${refused} is refused: a step runs a file of the checkout`];
  if (at < 0) return ['node names no file'];
  if (flags.includes('--test')) return args.slice(at).every((file) => /\.(m|c)?[jt]s$/.test(file)) ? [] : ['node --test names files or a glob ending in their extension, never a folder'];
  const program = args[at], rest = args.slice(at + 1);
  if (program === VITEST) {
    const errors = [];
    if (rest[0] !== 'run') errors.push('vitest runs as `vitest.mjs run`');
    if (!rest.includes('--reporter=verbose')) errors.push('vitest runs with --reporter=verbose, so a skipped test is named');
    const flags = rest.slice(1).filter((arg) => arg.startsWith('-')), paths = rest.slice(1).filter((arg) => !arg.startsWith('-'));
    errors.push(...flags.filter((flag) => !VITEST_FLAG.test(flag)).map((flag) => `vitest ${flag} is refused`));
    if (!paths.length || !paths.every((path) => /\/$|\.[mc]?[jt]sx?$/.test(path))) errors.push('vitest names the files it runs, or folders ending in /, so 31/ does not also run 310');
    return errors;
  }
  if (program === TSC) return rest.includes('--noEmit') ? [] : ['tsc runs with --noEmit'];
  if (/^scripts\/(throttle|budget-window|affected|train|release|preflight)\.mjs$/.test(program)) return [`${program} is not a step: the kit takes the grants, and whole suites, releases and merges are not this run's`];
  if (!/^scripts\/.+\.mjs$/.test(program) || /\.test\./.test(program)) return [`node ${program} is not one of the checkout's scripts/*.mjs; a test file runs with node --test or vitest, in a test step`];
  return [];
}

/** The paths of the checkout a step names, so one that is missing blocks the step rather than being skipped. */
export function pathsOf({ run: [program, ...args] }) {
  if (program !== 'node') return [];
  const at = args.findIndex((arg) => !arg.startsWith('-'));
  if (args.slice(0, at).includes('--test')) return args.slice(at).filter((path) => !/[*?[{]/.test(path)).map((path) => [path]);
  if (args[at] !== VITEST) return [[args[at]]];
  const root = valuesOf(args, '--root')[0] ?? '.';
  return [[VITEST], ...args.slice(at + 2).filter((arg) => !arg.startsWith('-')).map((path) => [path, `${root}/${path}`])];
}
const SHORT = ['npm ci --no-audit --no-fund', 'npm run generate -w @deepbuild/contracts', `node ${TSC} --noEmit -p tsconfig.json`, 'cargo fetch --locked'].map((line) => JSON.stringify(line.split(' ')));
/** Whether a build step is one of the four whose memory was read (kitshort1), word for word: it reserves `shortGiB` of memory in place of a whole run's. */
export const isShort = ({ kind, run }) => kind === 'build' && SHORT.includes(JSON.stringify(run));
export const proofLanes = (step) => (step.run[0] === 'node' && nodeProgram(step.run.slice(1)) === 'scripts/proof.mjs' ? step.run.slice(step.run.indexOf('scripts/proof.mjs') + 1) : null);
export const isProof = (step) => (proofLanes(step) ?? []).some((lane) => lane !== 'guard');

/** A step that needs no build grant's work and no test (#6608): a script's lane but the proof, or `cargo fmt --check` of any kind. */
export const isStatic = (step) => !isProof(step) && (step.kind === 'lane' || (step.run[0] === 'cargo' && step.run[1] === 'fmt' && step.run.includes('--check')));
/** The order the run takes a plan's steps in (#6608): a static step comes as soon as the steps its `needs` names are done, and for a script the npm ci the plan puts before it at its tree, and an npm ci comes forward for the static steps that wait for nothing else. The other steps keep the plan's order, since a build may read an earlier one that it does not name. */
export function inRunOrder(steps) {
  const left = [...steps], order = [];
  const installs = (step) => step.run[0] === 'npm' && step.run[1] === 'ci', treeOf = (step) => step.at ?? 'head';
  const modules = (step, other) => step.run[0] === 'node' && installs(other) && treeOf(other) === treeOf(step) && steps.indexOf(other) < steps.indexOf(step);
  const needed = (step) => left.filter((other) => (step.needs ?? []).includes(other.name) || modules(step, other));
  const take = (step) => order.push(...left.splice(left.indexOf(step), 1));
  while (left.length) {
    const ready = left.find((step) => isStatic(step) && !needed(step).length);
    const waiting = left.find((step) => isStatic(step) && needed(step).every(installs));
    take(ready ?? (waiting && needed(waiting).find((step) => !needed(step).length)) ?? left[0]);
  }
  return order;
}
/** The builds at a static step's own tree that the plan puts before it and the run after it (#6608), which `check` names: the step reads nothing of them now. */
export function overtaken(steps, step) {
  const order = inRunOrder(steps), after = (other) => order.indexOf(other) > order.indexOf(step);
  return isStatic(step) ? steps.slice(0, steps.indexOf(step)).filter((other) => other.kind === 'build' && !isStatic(other) && (other.at ?? 'head') === (step.at ?? 'head') && after(other)).map(({ name }) => name) : [];
}
export function counterOf({ run: [program, ...args] }) {
  if (program === 'cargo') return args[0] === 'test' && !beforeDashes(args).includes('--no-run') ? 'cargo' : 'exit';
  if (program !== 'node') return 'exit';
  if (args.includes('--test') && args.indexOf('--test') < args.findIndex((arg) => !arg.startsWith('-'))) return 'node';
  return { [VITEST]: 'vitest', 'scripts/proof.mjs': 'proof' }[nodeProgram(args)] ?? 'exit';
}

/** The seconds a proof gets past its 3300 for the wrong programs its issue lists (#6506): the owner's rule, until its end date, UTC. */
export const longerSeconds = (listed, ruled = 0) => (Date.now() < Date.parse(LIMITS.longerProofsUntil) ? Math.max(Math.min(Math.max(0, listed - LIMITS.wrongProgramsInTheHour) * LIMITS.secondsAWrongProgram, LIMITS.proofSecondsMost - LIMITS.proofSeconds), ruled - LIMITS.proofSeconds) : 0);
export const proofBound = (listed, ruled = 0) => Math.max(LIMITS.testingHour, LIMITS.proofSeconds + longerSeconds(listed, ruled));
/** A step's bound, and for a proof beside it what the session thinks the proof takes (#6606), as `check` prints them. */
export const boundSays = ({ bound, expects }) => `${bound} s${expects === undefined ? '' : ` (expects ${expects} s)`}`;
/** The seconds a plan says a RULING gives its one proof, past the two hours of #6506. The run reads the RULING itself before the proof starts. */
export const ruledOf = (plan) => plan.ruledProofSeconds ?? 0;
export function boundError(step, listed, ruled = 0) {
  const most = isProof(step) ? proofBound(listed, ruled) : LIMITS.testingHour;
  if (step.kind === 'build' || step.bound <= most) return null;
  if (most > LIMITS.proofSecondsMost) return `its bound is past ${most} s, which its plan says a RULING gives this proof`;
  return most > LIMITS.testingHour ? `its bound is past ${most} s, the most for a proof with ${listed} wrong programs` : `its bound is past the testing hour, ${LIMITS.testingHour} s`;
}

function commandErrors(step, listed, ruled) {
  const [program, ...args] = step.run, counter = counterOf(step), errors = [];
  if (!['cargo', 'npm', 'node'].includes(program)) return [`runs ${program}; a step runs cargo, npm or node, never a shell`];
  const outside = args.find((arg) => /(^|=)[/~]/.test(arg) || arg.split(/[/=]/).includes('..'));
  if (outside) errors.push(`${outside} names a path outside the checkout`);
  errors.push(...{ cargo: cargoErrors, npm: npmErrors, node: nodeErrors }[program](args));
  const counted = ['cargo', 'node', 'vitest'].includes(counter);
  if (step.kind === 'build' && counted) errors.push('runs tests, so its kind is test');
  if (step.kind === 'lane' && (counted || program === 'npm' || nodeProgram(args) === TSC || (program === 'cargo' && args[0] !== 'fmt'))) errors.push('needs a grant, so its kind is build or test');
  if (step.kind === 'test' && program === 'npm') errors.push('npm is a build step');
  if (step.kind !== 'build' && PACKAGES_BUILDS.includes(step.run.join(' '))) errors.push('builds the packages, so its kind is build');
  if (step.kind === 'test' && program === 'cargo' && !counted) errors.push('compiles, so its kind is build');
  if (counter === 'proof' && step.kind !== 'lane') errors.push('proof.mjs takes its own grants, so its kind is lane');
  if (step.fails !== undefined && !counted) errors.push('fails belongs to a test step that counts its tests');
  if (step.fails !== undefined && step.endsRun) errors.push('fails and endsRun do not go together: endsRun waits for a PASS');
  if (isProof(step) && !(step.expects <= step.bound)) errors.push(`a proof names in expects the seconds it is thought to take, 60 to its bound of ${step.bound} s`);
  if (!isProof(step) && step.expects !== undefined) errors.push('expects belongs to a proof');
  if (step.bare !== undefined && step.kind !== 'build') errors.push('bare belongs to a build step');
  if (step.standsFrom !== undefined && step.writes === undefined) errors.push('standsFrom belongs to a step that names what it writes');
  if (step.env !== undefined && step.kind !== 'test' && !isProof(step)) errors.push('env belongs to a test step or a proof');
  if (step.noHelpers !== undefined && !['vitest', 'node', 'proof'].includes(counter)) errors.push('noHelpers belongs to a vitest, node --test or proof step');
  const past = boundError(step, listed, ruled);
  if (past) errors.push(past);
  return errors;
}

function proofErrors(plan, step) {
  const lanes = proofLanes(step);
  if (!lanes) return [];
  if (!['guard', 'before', 'before trace'].includes(lanes.join(' '))) return ['proof.mjs runs as guard, before, or before trace'];
  if (!isProof(step)) return [];
  const errors = [];
  if (!plan.landing) errors.push('before and trace run only in a landing run (RULING proof-once 2026-12-27)');
  if (!['head', 'trial'].includes(step.at ?? 'head')) errors.push('before and trace run at the head or the trial merge');
  return errors;
}

const VALUED = ['-p', '--package', '--bin', '--test', '--example', '--exclude', '--features', '--manifest-path', '--profile'];
const cargoOptions = (step) => beforeDashes(step.run.slice(2)).filter((arg, at, all) => (arg.startsWith('-') ? !/^(-j\d*|--jobs(=.*)?|--no-run)$/.test(arg) : VALUED.includes(all[at - 1]))).join(' ');
const hubSuite = (step) => step.run.some((arg) => /^(--root=)?(\.\/)?(packages\/hub|packages\/cli|tests\/acceptance)(\/|$)/.test(arg));
const packagesOf = (step) => (step.run[0] === 'cargo' && step.run[1] === 'build' ? valuesOf(step.run, '-p', '--package') : []);
const usesModules = (step) => step.run[0] === 'npm' || step.run[0] === 'node';

function orderErrors(steps) {
  const errors = [];
  const trees = new Map();
  for (const step of steps) {
    const at = step.at ?? 'head', where = `step ${step.name}`;
    const earlier = trees.get(at) ?? trees.set(at, []).get(at);
    const needed = (step.needs ?? []).map((name) => earlier.find((other) => other.name === name && other.kind === 'build'));
    if (needed.includes(undefined)) errors.push(`${where} needs a step that is not a build before it at the same tree`);
    const builds = needed.filter(Boolean), counter = counterOf(step);
    if (step.kind !== 'build' && step.run[0] !== 'cargo' && !builds.length) errors.push(`${where} is a ${step.kind}, so needs names the builds it reads, npm ci at the least`);
    if (usesModules(step) && step.run[1] !== 'ci' && !earlier.some((other) => other.run[0] === 'npm' && other.run[1] === 'ci')) errors.push(`${where} runs before npm ci at this tree`);
    if (counter === 'cargo' && !builds.some((other) => other.run.includes('--no-run') && cargoOptions(other) === cargoOptions(step))) errors.push(`${where} needs a build step with the same cargo test options and --no-run, so nothing compiles under its test grant`);
    if (((['vitest', 'node'].includes(counter) && hubSuite(step)) || isProof(step)) && step.noHelpers === undefined) {
      if (!HELPERS.every((helper) => builds.some((other) => packagesOf(other).includes(helper)))) errors.push(`${where} reads the hub's helpers: needs names a cargo build of ${HELPERS.join(', ')}, or noHelpers says why not`);
      for (const [says, names] of [['the contracts', ['npm run generate -w @deepbuild/contracts']], ['the packages', PACKAGES_BUILDS]]) if (!builds.some((other) => names.includes(other.run.join(' ')))) errors.push(`${where} reads ${says}: needs names ${names.join(' or ')}, or noHelpers says why not`);
    }
    earlier.push(step);
  }
  return errors;
}

/** The plan, or what is wrong with it. `count` gives the wrong programs its issue lists, and is asked only for a plan with a proof. */
export function readPlan(text, count) {
  let plan;
  try {
    plan = JSON.parse(text);
  } catch (error) {
    return { errors: [`the plan is not JSON: ${error.message}`] };
  }
  const errors = [];
  if (text.replace(/("(?:[^"\\]|\\.)*")|\s+/g, '$1') !== JSON.stringify(plan)) errors.push('the plan repeats a key, or writes a number or a character in a second form');
  keysOf('the plan', plan, TOP, TOP_OPTIONAL, errors);
  if (errors.length) return { errors };
  plan.steps.forEach((step, at) => keysOf(`step ${step?.name ?? at + 1}`, step, STEP, STEP_OPTIONAL, errors));
  if (errors.length) return { errors };
  const names = plan.steps.map((step) => step.name), again = names.find((name, at) => names.indexOf(name) !== at);
  if (again) errors.push(`two steps are named ${again}`);
  const proofs = plan.steps.filter(isProof).length, listed = proofs ? count(plan) : 0;
  if (ruledOf(plan) && proofs !== 1) errors.push('ruledProofSeconds belongs to a plan with one proof');
  if (plan.earlierRecord && (plan.pr === null || plan.steps.filter(isProof).length !== 1)) errors.push('earlierRecord belongs to a plan of a pull request with one proof');
  if (plan.pr === null && plan.steps.some((step) => step.standsFrom !== undefined)) errors.push('standsFrom belongs to a plan of a pull request');
  for (const step of plan.steps) errors.push(...[...commandErrors(step, listed, ruledOf(plan)), ...proofErrors(plan, step)].map((error) => `step ${step.name}: ${error}`));
  errors.push(...orderErrors(plan.steps));
  return errors.length ? { errors } : { plan, errors, listed };
}

export function unitSeconds(plan, listed) {
  const builds = plan.steps.filter((step) => step.kind === 'build');
  const seconds = builds.reduce((sum, step) => sum + step.bound + LIMITS.buildWaitMinutes * 60 + 60, 0);
  return LIMITS.gateSeconds + seconds + LIMITS.testingHour + longerSeconds(listed, ruledOf(plan)) + 3600;
}
