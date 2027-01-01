// The proof lanes (#569): `node scripts/proof.mjs [--release] [lane ...]` proves the change in the git
// repository at its working folder against its issue. The guard refuses unapproved edits of tagged
// tests and of your decisions; before runs each tagged test on the merge base and its planted wrong
// programs; trace refuses `Closes #n` until every criterion has a test that ran and failed on a wrong
// program; mutation (release and on demand) mutates the lines the change adds. Lifecycle, crash and
// replay run when the change touches their paths (the replay: the verdict engine's or the review
// check's, #87), and lifecycle and crash in full at release.
import { exactTree, writeRecord } from './lanes.mjs';
import { Blocked, listFiles, readApprovals, readChange, readIssue } from './proof-change.mjs';
import { guard } from './proof-guard.mjs';
import { unkeptReports } from './proof-reports.mjs';
import { before, mutation, prepareRuns, removeTemporaries } from './proof-runs.mjs';
import { ENGINE, REVIEW, STORAGE, TABLES, crash, lifecycle, replay, reviewReplay } from './proof-suites.mjs';

const LANES = ['guard', 'before', 'trace', 'mutation', 'lifecycle', 'crash', 'replay'];
const args = process.argv.slice(2);
const release = args.includes('--release');
const named = args.filter((arg) => arg !== '--release');
const unknown = named.filter((lane) => !LANES.includes(lane));
if (unknown.length) {
  console.log(`BLOCKED proof: no lane named ${unknown.join(', ')}; the lanes are ${LANES.join(', ')}\n  Fix: Name lanes from the list, or none to run every lane of the mode.`);
  process.exit(1);
}
// Named lanes run with the lanes they read: trace reads before.
const lanes = new Set(named.length ? named : LANES.filter((lane) => release || lane !== 'mutation'));
if (lanes.has('trace')) lanes.add('before');

let failed = false;
const print = (line) => console.log(line);
function say(state, lane, detail, fix) {
  print(`${state} ${lane}: ${detail}`);
  if (state !== 'PASS') {
    failed = true;
    print(`  Fix: ${fix}`);
  }
}

const root = process.cwd();
const started = Date.now();
try {
  const change = readChange(root);
  const issue = readIssue(root, change);
  const approvals = readApprovals(root, change, issue);
  if (lanes.has('guard')) guard({ root, change, issue: issue?.blocked && !issue.number ? null : issue }, approvals, say);

  if (lanes.has('before') || lanes.has('mutation')) {
    const tree = lanes.has('trace') && exactTree(root);
    const runs = prepareRuns({ root, change, issue: issue?.number ? issue : null }, { coverage: lanes.has('mutation'), settled: lanes.has('before') ? (settling) => before(settling, new Map(), say, print, false) : undefined });
    const unkept = () => unkeptReports() && say('BLOCKED', 'reports', unkeptReports(), 'Name a folder this run can write in DEEP_PROOF_REPORTS and in DEEP_PROOF_RECORD, or unset them.');
    const early = unkeptReports();
    unkept();
    const kills = lanes.has('mutation') ? mutation({ root, change }, runs, say, print) : new Map();
    const proven = lanes.has('before') ? before(runs, kills, say, print) : before(runs, kills, () => {}, () => {});
    if (!early) unkept();
    if (lanes.has('trace')) trace(issue, runs, proven, tree);
  }

  const touched = change.whole.map(({ path }) => path);
  if (lanes.has('lifecycle')) {
    const files = new Set(listFiles(root));
    const tables = (release ? [...files] : touched.filter((path) => files.has(path))).filter((path) => TABLES.test(path));
    if (tables.length) lifecycle(root, tables, say);
    else print(release ? 'lifecycle: no lifecycle table in the repository' : 'lifecycle: not run, the change touches no lifecycle table');
  }
  if (lanes.has('crash')) {
    if (release || touched.some(STORAGE)) crash({ root, change }, say);
    else print("crash: not run, the change touches none of packages/hub/src/vfs.ts, packages/hub/src/synced-write.ts and packages/record/src");
  }
  if (lanes.has('replay')) {
    if (touched.some(ENGINE)) replay({ root, change }, approvals, say);
    if (touched.some(REVIEW)) reviewReplay({ root, change }, approvals, say);
    if (!touched.some(ENGINE) && !touched.some(REVIEW)) print('replay: not run, the change touches neither the verdict engine under packages/verdicts/src nor the review check under packages/checks-review/src');
  }
} catch (error) {
  if (!(error instanceof Blocked)) throw error;
  for (const lane of lanes) say('BLOCKED', lane, error.message, 'Fetch main so the merge base exists: git fetch origin main');
} finally {
  // A cleanup failure is printed, never thrown: it would replace the lanes' own result.
  const left = removeTemporaries();
  if (left) print(`cleanup: ${left}`);
  // A reading, never a criterion (parallel-proof, section 10).
  print(`proof: wall time ${((Date.now() - started) / 1000).toFixed(1)} s`);
}
process.exitCode = failed ? 1 : 0;

// A criterion is proven when one of its tagged tests ran on the change, passed, wasn't skipped, and
// failed on a wrong program in this run.
function trace(issue, runs, proven, tree) {
  const fix = 'Tag a test with each open criterion and make it fail on a wrong program, say Part of #n instead of Closes #n, or drop the tag of a criterion the issue no longer holds.';
  if (!issue) return say('PASS', 'trace', 'the change names no issue (no Closes #n or Part of #n line)');
  if (issue.blocked) return say('BLOCKED', 'trace', issue.blocked, 'Name one issue in the change, and sign in to gh or set DEEP_PROOF_ISSUES to a folder holding <n>.md.');
  if (!issue.criteria.length) return say('BLOCKED', 'trace', `#${issue.number} lists no criterion as a - [ ] line under ### Acceptance criteria, so nothing can be traced`, 'Give the issue its acceptance criteria under ### Acceptance criteria.');
  let state = 'PASS';
  const fail = (detail) => {
    state = 'FAIL';
    say('FAIL', 'trace', detail, fix);
  };
  const ids = new Set(issue.criteria.map(({ id }) => id));
  const prefix = `#${issue.number}.`;
  for (const path of runs.files) {
    const tags = runs.tests.filter((test) => test.path === path).flatMap(({ tags: list }) => list);
    for (const tag of new Set(tags)) if (tag.startsWith(prefix) && !ids.has(tag)) fail(`${tag} names no criterion of #${issue.number} (${path})`);
  }
  for (const [path, tags] of runs.byHandTags ?? []) for (const tag of tags) if (tag.startsWith(prefix) && !ids.has(tag)) fail(`${tag} names no criterion of #${issue.number} (${path}, by hand)`);
  for (const { key, tags } of runs.retired ?? []) for (const tag of tags) if (tag.startsWith(prefix) && !ids.has(tag)) fail(`${tag} names no criterion of #${issue.number} (${key}, retired)`);
  const open = issue.criteria.filter(({ id }) => !runs.tests.some((test) => test.tags.includes(id) && proven.has(test.key))).map(({ id }) => id);
  if (issue.word === 'Closes' && open.length) fail(`Closes #${issue.number} refused: this change is Part of #${issue.number}; open: ${open.join(', ')}`);
  else if (open.length) say('PASS', 'trace', `Part of #${issue.number}; open: ${open.join(', ')}`);
  else say('PASS', 'trace', `${issue.word} #${issue.number}: each of its ${issue.criteria.length} criteria has a tagged test that ran, passed and failed on a wrong program`);
  writeRecord('trace', state, tree, issue.criteria.map(({ id }) => (open.includes(id) ? { id, state: 'INCONCLUSIVE', note: 'no tagged test ran, passed and failed on a wrong program' } : { id, state: 'PASS' })));
}
