import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, posix, resolve } from 'node:path';
import { TREES, isProof, pathsOf, readPlan } from '../v6b/plan.mjs';

const RUNS = join(homedir(), 'runs');
export const HERE = { repo: join(homedir(), 'deepbuild'), runs: RUNS, bays: join(homedir(), 'deepbuild-bays'), table: join(homedir(), '.deepbuild/throttle/table.json') };
const PAIRS = [1, 2, 3];
const MADE = /(^|\/)(node_modules|dist|target)\//;
const NEEDS_PHYSICS = /\.rs$|(^|\/)Cargo\.(toml|lock)$|^(crates|vendor|\.cargo)\/|^rust-toolchain|kit/i;
const SETS_SCCACHE = /\bSCCACHE_\w+['"\]]*\s*(:|=(?!=))/;
const buildsPhysics = ({ run: [program, command, ...words] }) => program === 'cargo' && command === 'build' && !words.some((word) => /^(--release|--profile|-r$)/.test(word)) && (words.some((word) => /^((--bin=)?deep-physics|--workspace|--bins)$/.test(word)) || words.includes('deep-physics-rapier') || !words.some((word) => /^(-p|--package|--bin|--lib|--test|--example)/.test(word)));
const alive = (pid) => orElse(() => process.kill(pid, 0), false);
const orElse = (read, other) => {
  try {
    return read();
  } catch {
    return other;
  }
};

function commits(repo, plan) {
  const git = (...args) => {
    const { status, stdout, error } = spawnSync('git', ['--no-replace-objects', '-c', 'core.fsmonitor=false', ...args], { cwd: repo, encoding: 'utf8', timeout: 30_000, maxBuffer: 1 << 28, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' } });
    return { ok: !error && status === 0, text: (stdout ?? '').trimEnd() };
  };
  const here = (sha) => git('cat-file', '-e', `${sha}^{commit}`).ok;
  const base = git('merge-base', plan.head, plan.main).text;
  const has = (sha, path) => git('cat-file', '-e', `${sha}:${posix.normalize(path).replace(/\/$/, '')}`).ok;
  const inTrial = (path) => {
    const [head, main, before] = [plan.head, plan.main, base].map((sha) => has(sha, path));
    return head && main ? true : head ? !before : main ? !before : false;
  };
  const shaOf = (at) => ({ head: plan.head, main: plan.main, base, trial: plan.head })[at] ?? at;
  return { git, here, base, shaOf, holds: (at, path) => (at === 'trial' ? inTrial(path) : has(shaOf(at), path)) };
}

function lastOfItsShape(plan, folder, runs) {
  const names = new Set(plan.steps.map(({ name }) => name)), found = [];
  for (const run of orElse(() => readdirSync(runs), [])) {
    const file = join(runs, run, 'plan');
    if (resolve(runs, run) === resolve(folder) || !existsSync(file) || !existsSync(join(runs, run, 'out'))) continue;
    const other = orElse(() => JSON.parse(readFileSync(file, 'utf8')), null) ?? {};
    if (other.issue !== plan.issue || other.landing !== plan.landing || !Array.isArray(other.steps)) continue;
    if (other.steps.filter((step) => names.has(step?.name)).length * 2 >= Math.max(names.size, other.steps.length)) found.push({ run, diskGB: other.diskGB, at: statSync(file).mtimeMs });
  }
  return found.sort((one, two) => two.at - one.at)[0];
}

function coldPair({ bays, table }) {
  const { grants } = JSON.parse(readFileSync(table, 'utf8')), held = new Set(grants.filter((grant) => grant.class === 'bay-pair' && alive(grant.pid)).map(({ index }) => index));
  const next = PAIRS.find((pair) => !held.has(pair)), missing = next ? ['base', 'change'].filter((role) => !existsSync(join(bays, String(next), `${role}.seal.json`))) : [];
  return missing.length ? { next, missing } : null;
}

export function look(text, folder, places = HERE) {
  const { plan, errors } = readPlan(text);
  if (errors?.length) return { refused: errors };
  const found = [], notes = [], add = (check, says) => found.push(`${check}: ${says}`);
  const { git, here, base, shaOf, holds } = commits(places.repo, plan), atOf = (step) => step.at ?? 'head';
  const proof = plan.steps.find(isProof), short = (sha) => sha.slice(0, 10);

  if (proof && !existsSync(join(folder, 'issues', `${plan.issue}.md`))) add('issue-file', `${proof.name} runs the proof, and ${basename(folder)}/issues/${plan.issue}.md is missing; the kit reads the run BLOCKED before its first step`);

  const remote = git('ls-remote', 'origin', `refs/heads/${plan.branch}`, 'refs/heads/main'), refs = Object.fromEntries(remote.text.split('\n').filter(Boolean).map((line) => line.split('\t').reverse()));
  const branch = refs[`refs/heads/${plan.branch}`], main = refs['refs/heads/main'];
  if (!remote.ok) add('github', 'not checked: git ls-remote gave no answer');
  else {
    if (!branch) add('github', `GitHub has no branch ${plan.branch}`);
    else if (branch !== plan.head) add('github', `the branch ${plan.branch} is at ${short(branch)} on GitHub, not at the plan's head ${short(plan.head)}`);
    if (main !== plan.main && !git('merge-base', '--is-ancestor', plan.main, 'origin/main').ok) add('github', `main ${short(plan.main)} is not in the history of origin/main as ${basename(places.repo)} holds it, so the kit may refuse it at START`);
  }

  const missing = [...new Set([plan.head, plan.main, ...plan.steps.map((step) => shaOf(atOf(step))).filter(Boolean)])].filter((sha) => !here(sha));
  if (missing.length) add('files', `not checked: ${missing.map(short).join(' ')} is not in ~/${basename(places.repo)}; run git -C ~/${basename(places.repo)} fetch origin main ${plan.branch}, then look again`);
  else {
    for (const step of plan.steps) if (/^[0-9a-f]{40}$/.test(atOf(step)) && !git('merge-base', '--is-ancestor', atOf(step), plan.head).ok) add('files', `${step.name} runs at ${short(atOf(step))}, which the head does not hold, so the kit reads the whole run BLOCKED`);
    for (const step of plan.steps) {
      for (const [path, ...others] of pathsOf(step)) {
        if ([path, ...others].some((place) => MADE.test(place) || holds(atOf(step), place))) continue;
        add('files', `${step.name} names ${path}, which ${TREES.includes(atOf(step)) ? `${atOf(step)} ${atOf(step) === 'trial' ? '' : short(shaOf(atOf(step)))}`.trim() : short(atOf(step))} does not have`);
      }
    }
    const changed = git('diff', '--name-only', '--no-renames', base, plan.head).text.split('\n').filter(Boolean), physics = changed.find((path) => NEEDS_PHYSICS.test(path));
    plan.steps.forEach((step, number) => {
      if (!step.run.includes('scripts/repo-rules.mjs')) return;
      const built = plan.steps.slice(0, number).some((other) => buildsPhysics(other) && atOf(other) === atOf(step));
      if (built) return;
      if (physics) add('physics', `${step.name} runs repo-rules at ${atOf(step)} with no step before it that runs cargo build --locked --bin deep-physics there, and the PR changes ${physics}`);
      else notes.push(`${step.name} runs repo-rules without deep-physics: say in the ASK that the PR touches no Rust, Cargo, crates, vendor or kit file`);
    });
    for (const step of plan.steps) {
      const script = pathsOf(step).map(([path]) => path).find((path) => !MADE.test(path) && /\.[mc]?[jt]s$/.test(path) && git('rev-parse', `${shaOf(atOf(step))}:${path}`).text !== git('rev-parse', `${plan.main}:${path}`).text && SETS_SCCACHE.test(git('show', `${shaOf(atOf(step))}:${path}`).text));
      if (script) add('sccache', `${step.name} runs ${script}, which sets an SCCACHE_ variable and is not main's`);
    }
  }
  for (const step of plan.steps) if (step.run.some((word) => /SCCACHE_/.test(word))) add('sccache', `${step.name} names an SCCACHE_ variable, which no plan on v6b does`);

  for (const step of plan.steps) if (step.fails !== undefined && ['head', 'trial', plan.head].includes(atOf(step))) add('fails', `${step.name} expects a failure at ${atOf(step) === plan.head ? 'the head' : atOf(step)}, so a green there reads UNEXPECTED; take "fails" out, or say in the ASK why the head is to fail`);

  const last = lastOfItsShape(plan, folder, places.runs);
  if (last && plan.diskGB < last.diskGB) notes.push(`diskGB ${plan.diskGB} is under the ${last.diskGB} of ${last.run}, the last run of this shape: say in the ASK what that one wrote`);

  if (plan.landing && proof) {
    const cold = orElse(() => coldPair(places), 'unread');
    if (cold === 'unread') add('cold-bay', 'not checked: the throttle table could not be read');
    else if (cold) add('cold-bay', `as the bays stand now ${proof.name} would claim pair ${cold.next}, which has no ${cold.missing.map((role) => `${role}.seal.json`).join(' and no ')}, and a cold pair has outlasted the proof's 3300 s; ask for a warm-up first (~/runs/kit/warm-bays/README.md)`);
  }
  return { found, notes };
}

if (import.meta.main) {
  const [, , plan, folder = plan && dirname(resolve(plan))] = process.argv;
  if (!plan) {
    console.error('usage: look.mjs <plan> [run folder]');
    process.exit(2);
  }
  const { refused, found = [], notes = [] } = look(readFileSync(plan, 'utf8'), folder);
  for (const line of refused ?? []) console.log(`REFUSED ${line}`);
  for (const line of found) console.log(`FINDING ${line}`);
  for (const line of notes) console.log(`note ${line}`);
  if (!refused && !found.length) console.log('no finding; this is advice, not a GO');
  process.exit(refused ? 2 : found.length ? 1 : 0);
}
