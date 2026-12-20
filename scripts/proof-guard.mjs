// The test guard (#569): over each commit of the change, an edit that removes or changes a line of a
// test, golden or fixture carrying a criterion tag, or of your decisions, passes only as its own
// proposal you approved, and a tolerance in a tagged fixture only tightens.
import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { knownFiles, KNOWN_PARTS, mergeKnown, partsIn } from './known-lists.mjs';
import { LANE_FILE } from './lanes.mjs';
import { APPROVERS, blobId, git, isTestFile, keyedStrings, listFiles, literals, named, outsideTests, readAll, relativeImports, removedLines, resolveModule, RUNNER_CONFIG, show, signersIn, sourceOf, spans, tagsIn, tagsWithImports, testImports, underTestPaths } from './proof-change.mjs';

const FIX = 'Send the edit as its own commit that touches only the files it names, and have the maintainer approve that commit with an SSH-signed tag under deep/approved/ naming each test or file (Approves: <path> › <test> or Approves: <path>); a looser tolerance lands only as a new case beside the old.';
// Your decisions: the four invariants in AGENTS.md, and each row of the tables under Decisions.
const DECISIONS = {
  'AGENTS.md': { heading: '## The four invariants', what: 'one of the four invariants', row: () => true },
  'docs/technical-design.md': { heading: '## Decisions', what: 'a row under Decisions', row: (line) => line.startsWith('|') },
};
// The proof lanes' own code, lanes.mjs and its lists in lanes-lists.mjs, which name the test paths and the timed tests, the throttle, perf, the
// budget window and benchmark.mjs's judges, which decide when a budget counts, affected.mjs, which decides which tests a change runs, the bays and the shards, which decide what
// a proof's build reuses: once main holds the lanes, the change runs its own copy of them, so an edit of them is an
// edit of the checks. So is an edit of a test runner's config (RUNNER_CONFIG), which can stub the code under test
// only where it finds the change. The x86_64 lane and its image pin decide which replay counts as another machine.
// lane-remote.mjs decides which tree another machine runs and which tests the Mac must run beside it.
// main-watch.mjs decides whether landings pause and which landing broke main, and known-failures-check.mjs whether a
// listed failure may stand.
const LANES_CODE = /^scripts\/(?:(?:proof[^/]*|lanes|lanes-lists|throttle|perf|budget-window|benchmark|affected|bays|shards|lane-x86|lane-remote|main-watch|known-failures-check|vitest)\.mjs|lane-x86\.json)$/;
// The skips the lanes let stand are a decision of the same weight, so that key is guarded: any change to it.
const SKIPS_FILE = 'scripts/known-failures.json';
const isKnownList = (path) => path === SKIPS_FILE || (path.startsWith(KNOWN_PARTS) && path.endsWith('.json') && !path.slice(KNOWN_PARTS.length).includes('/'));
const knownText = (root, rev) => {
  const parts = rev === null ? knownFiles(root).slice(1) : partsIn(git(root, ['ls-tree', rev, '--', KNOWN_PARTS]));
  const texts = [SKIPS_FILE, ...parts].map((path) => show(root, rev, path));
  if (!parts.length) return texts[0];
  try {
    return JSON.stringify(mergeKnown(texts.filter((text) => text !== null)));
  } catch {
    return texts.join('\n');
  }
};
const skipsIn = (text) => {
  try {
    const skips = JSON.parse(text ?? '{}').skips ?? null;
    return JSON.stringify(Array.isArray(skips) ? skips.map((entry) => JSON.stringify(entry)).sort() : skips);
  } catch {
    return text;
  }
};
// Every other key lists what reads as failing on main already (#1872), so an entry added, or changed in any way but a
// lint count that falls, is guarded, and the approval names it as `<file> › <entry>`; a removed entry or a lowered
// count isn't. A key's entries are an object's by name and a list's by value, each told by its kind, since a reader of
// one breaks on the other; a file that doesn't parse is one entry.
const entriesOf = (text) => {
  try {
    const json = JSON.parse(text ?? '{}') ?? {};
    return Object.entries(json).filter(([key]) => key !== 'skips').flatMap(([key, value]) => (Array.isArray(value) ? value.map((item) => [key, typeof item === 'string' ? item : JSON.stringify(item), true, 'list'])
      : value && typeof value === 'object' ? Object.entries(value).map(([id, item]) => [key, id, item, 'object']) : [[key, key, value, 'value']]));
  } catch {
    return [[null, 'the whole file, which does not parse as JSON', text, 'text']];
  }
};
const valuesOf = (text) => new Map(entriesOf(text).map(([key, id, value, kind]) => [`${key}\0${kind}\0${id}`, { key, id, value: JSON.stringify(value) }]));
// How an entry stands against an older copy of it: null when the same or tighter.
const looser = (old, now) => {
  if (!old) return 'added';
  const [was, is] = [old.value, now.value].map((value) => JSON.parse(value));
  return old.value === now.value || (now.key === 'lint' && typeof was === 'number' && typeof is === 'number' && is < was) ? null : 'changed';
};
const loosened = (before, after) => {
  const was = valuesOf(before);
  return [...valuesOf(after)].flatMap(([at, now]) => (looser(was.get(at), now) ? [{ ...now, how: looser(was.get(at), now) }] : []));
};
// A merge's result, judged three ways: each entry stands as no looser than every side that changed it from the merge
// base, removal included, or than the base when neither did, so a stale copy of an entry main took out or tightened
// stays out, even where the other side tightened it less, which needed no approval. A lint count is bounded by the
// base, both sides' raises and the larger fall, a missing one counting 0 as the lanes read it: one side's fix and the
// other's new findings both stand. The same change on both sides counts once, as git merges it.
const resolvedLooser = (base, ours, theirs, result) => {
  const [was, one, other] = [base, ours, theirs].map(valuesOf);
  return [...valuesOf(result)].flatMap(([at, now]) => {
    const counts = [was, one, other, new Map([[at, now]])].map((side) => (side.get(at) ? JSON.parse(side.get(at).value) : 0));
    if (now.key === 'lint' && counts.every((count) => typeof count === 'number')) {
      const [start, ...deltas] = [counts[0], ...new Set([counts[1] - counts[0], counts[2] - counts[0]])];
      return counts[3] <= start + Math.min(0, ...deltas) + deltas.reduce((sum, delta) => sum + Math.max(0, delta), 0) ? [] : [{ ...now, how: 'changed' }];
    }
    const changed = [one, other].filter((side) => side.get(at)?.value !== was.get(at)?.value);
    const how = (changed.length ? changed : [was]).map((side) => looser(side.get(at), now)).find(Boolean);
    return how ? [{ ...now, how }] : [];
  });
};
// A path no file is at, as one under a folder made a file, is no link.
const isLink = (path) => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};
const judgeKnown = (judge, entries, extra = '') => {
  for (const { key, id, how } of entries) judge({ detail: `${SKIPS_FILE}: ${key === null ? id : `the ${key} key's entry ${id}`} ${how}${extra}` }, key === null ? SKIPS_FILE : `${SKIPS_FILE} › ${id}`);
};
// A row of the carried-patch table may hold hunks over budget (#1426). The numbers it allows, in the table's order, are
// guarded, so the count over budget falls or rises only by a signature; a README with no table yet guards none.
const CARRIED_TABLE = 'vendor/README.md';
const budgetsIn = (text) => {
  const start = (text ?? '').indexOf('\n## Carried patches\n');
  if (start < 0) return null;
  const [section] = text.slice(start + 1).split(/\n#{1,2} /);
  const rows = section.split('\n').filter((line) => line.startsWith('|')).map((line) => line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim()));
  const budget = rows[0]?.indexOf('Budget') ?? -1;
  return rows.slice(2).flatMap((cells) => /^(\d+) over\b/.exec(cells[budget] ?? '')?.[1] ?? []).join();
};

// The files the runner configs of `base` (the merge base, for the guard) name by path from the config's folder, resolved as vite
// resolves them: those under the test paths, other than tests, named anywhere in a config, as
// setupFiles names them, with those each imports; and wherever they are, the setup files and the
// project configs a config lists, whose own names count too. They run in every test's process, or
// configure it, so they are checks as the config is, and affected.mjs reads a change to one as feeding
// every suite. `files` are the tree's, and `base` null reads the worktree: a setup file a config lists
// counts while `files` holds it, so a change deleting one still names it.
export function namedByConfig(root, base, files) {
  const queue = files.filter((path) => RUNNER_CONFIG.test(path));
  const named = new Set();
  const resolved = (config, value) => resolveModule(root, base, posix.normalize(posix.join(posix.dirname(config), value)));
  for (let at = 0; at < queue.length; at += 1) {
    const config = queue[at], text = show(root, base, config) ?? '';
    for (const path of literals(text).map(([from, to]) => resolved(config, text.slice(from + 1, to - 1)))) {
      if (underTestPaths(path) && !isTestFile(path)) for (const file of testImports(root, base, path).keys()) named.add(file);
    }
    // A config module it imports, as a shared one is, configures the run too, and names its own; a
    // value it imports from package.json or the code under test doesn't make that a config.
    const configures = (path) => RUNNER_CONFIG.test(path) || (!path.endsWith('.json') && /\b(?:setupFiles|globalSetup|projects|workspace|define(?:Config|Project)|mergeConfig)\b/.test(show(root, base, path)));
    const imported = relativeImports(config, text).map((path) => resolveModule(root, base, path)).filter((path) => show(root, base, path) !== null && !queue.includes(path) && configures(path));
    for (const path of imported) {
      named.add(path);
      queue.push(path);
    }
    for (const { key, values } of keyedStrings(text, ['setupFiles', 'globalSetup', 'projects', 'workspace'])) for (const value of values) {
      const path = resolved(config, value);
      if ((show(root, base, path) === null && !files.includes(path)) || isTestFile(path) || named.has(path)) continue;
      named.add(path);
      if (key === 'projects' || key === 'workspace') queue.push(path); // a project's config names its own
    }
  }
  return named;
}

// The approvers list (#1326): who may approve, so a change to it is guarded as a check is, and judged by the list at
// the merge base. A key of a type that signs without a person's touch or biometric is refused on it outright.
const LIST_FIX = `Have a person on ${APPROVERS} at the merge base approve the list's change as its own commit, with a signed tag under deep/approved/ holding Approves: ${APPROVERS}. Its keys are each a security key's or a Secure Enclave key's (sk-ssh-ed25519@openssh.com or sk-ecdsa-sha2-nistp256@openssh.com); the first list lands on the default branch by a person's own push.`;
const listEdit = (before, after) => {
  const was = new Set(signersIn(before).map(({ line }) => line));
  const added = signersIn(after).filter(({ line }) => !was.has(line)).map(({ name }) => name);
  const kept = new Set(signersIn(after).map(({ line }) => line));
  const removed = signersIn(before).filter(({ line }) => !kept.has(line)).map(({ name }) => name);
  return [added.length && `adds ${added.join(', ')}`, removed.length && `removes ${removed.join(', ')}`].filter(Boolean).join(' and ') || 'changes it';
};

/** Why a suite's lane file isn't `{ "alone": true, "why": "<reason>" }`, with `timed` and `slow` name lists at most, or null. */
function laneFileProblem(text) {
  let lane;
  try {
    lane = JSON.parse(text);
  } catch {
    return 'it is not JSON';
  }
  if (!lane || typeof lane !== 'object' || Array.isArray(lane)) return 'it is not a JSON object';
  const others = Object.keys(lane).filter((key) => !['alone', 'why', 'timed', 'slow'].includes(key));
  if (others.length) return `it says ${others.map((key) => JSON.stringify(key)).join(', ')}, and a lane file may say only "alone", "why", "timed" and "slow"`;
  if (lane.alone !== true) return 'its "alone" is not true';
  if (typeof lane.why !== 'string' || !lane.why.trim()) return 'it gives no "why"';
  for (const key of ['timed', 'slow']) if (key in lane && !(Array.isArray(lane[key]) && lane[key].every((name) => typeof name === 'string' && name))) return `its "${key}" is not a list of file names`;
  return null;
}

function namedFileProblem(name, folder, holds, added) {
  const path = posix.normalize(`${folder}${name}`);
  if (name.startsWith('/') || !path.startsWith(folder) || !/\.test\.(?:ts|mjs|js)$/.test(name)) return `it names ${JSON.stringify(name)}, which is no test file of ${folder}`;
  if (!holds(path)) return `it names ${path}, which the tree doesn't hold`;
  if (!added(path)) return `it names ${path}, which an earlier commit added; a lane file names only the files the commit that adds it adds`;
  return null;
}

const caseIds = (text) => {
  try {
    const list = JSON.parse(text ?? 'null');
    return list?.schema === 'lane.cases@1' && Array.isArray(list.cases) ? list.cases.map((c) => c?.id).filter((id) => typeof id === 'string') : null;
  } catch {
    return null;
  }
};
const droppedCases = (before, after) => {
  const kept = new Set(caseIds(after) ?? []);
  return (caseIds(before) ?? []).filter((id) => !kept.has(id));
};
export function guard({ root, change, issue }, approvals, say) {
  // Every tag, whatever issue the change names (#2487): another issue's tagged test is as guarded as its own.
  const relevant = tagsIn;
  let refused = 0;
  // A key that signs with no person there approves nothing, and the list the change leaves holds none.
  for (const why of approvals.refused ?? []) {
    refused += 1;
    say('FAIL', 'guard', why, LIST_FIX);
  }
  const plain = new Map([show(root, change.base, APPROVERS), show(root, null, APPROVERS)].flatMap((text) => signersIn(text)).filter(({ presence }) => !presence).map((key) => [key.line, key]));
  for (const { name } of plain.values()) {
    refused += 1;
    say('FAIL', 'guard', `${APPROVERS}: ${name} is a key that signs without a touch or a biometric, so anything running as its owner could approve with it; the list refuses it`, LIST_FIX);
  }
  const lanesOnMain = show(root, change.base, 'scripts/proof-guard.mjs') !== null;
  const configNamed = lanesOnMain ? namedByConfig(root, change.base, git(root, ['ls-tree', '-r', '-z', '--name-only', change.base]).split('\0')) : new Set();
  // A node_modules folder a test's imports walk up to: one in a folder that holds, at any depth, a
  // test or a file under the test paths a test imports, such as a shared helper.
  const reached = lanesOnMain ? new Map(listFiles(root).filter(isTestFile).flatMap((test) => [...testImports(root, null, test)])) : new Map();
  const scripts = [...reached.keys()];
  // The packages those files import by name, and the runner, which the change may re-point to a copy
  // of its own, such as a hollow assertion library, in package.json or the lock the install reads.
  const imported = new Set(['vitest', ...[...reached.values()].flatMap((source) => [...source.matchAll(/(?:\bfrom|\bimport\s*\(|\brequire\s*\(|^\s*import)\s*['"`]((?:@[^/'"`]+\/)?[^./'"`][^/'"`]*)/gm)].map(([, name]) => name))]);
  const underTests = (path) => {
    const at = path.split('/').indexOf('node_modules');
    if (at < 0) return false;
    const folder = path.split('/').slice(0, at).join('/');
    return scripts.some((script) => folder === '' || script.startsWith(`${folder}/`));
  };
  // A suite's lane file (#1327): a new one lands with its own issue's suite, in the shape lanes.mjs reads, with no
  // approval, since it can only make a run stricter; a landed one is a check, guarded as a test is.
  // Folded as a disk that ignores case folds it, which reads tests/Acceptance/1/lane.jſon as tests/acceptance/1/lane.json.
  const fold = (path) => path.normalize('NFKC').toUpperCase().toLowerCase();
  const isLaneFile = (path) => /^tests\/acceptance\/(?:.*\/)?lane\.json$/.test(fold(path));
  const isCheck = (path) => LANES_CODE.test(path) || RUNNER_CONFIG.test(path) || configNamed.has(path);
  const checkEdit = (path, how) => ({ detail: `${path}: ${LANES_CODE.test(path) ? "the proof lanes' own code" : RUNNER_CONFIG.test(path) ? "the test runner's config" : "a file the test runner's config names"} changed${how}` });
  for (const commit of change.commits) {
    const items = (commit.sha && approvals.get(commit.sha)) || [];
    const itemPath = (item) => item.split(' › ')[0];
    // Its own proposal: the commit touches nothing but the files its approval names.
    const own = items.length > 0 && commit.files.every(({ path }) => items.some((item) => itemPath(item) === path));
    const at = commit.sha ? `commit ${commit.sha.slice(0, 12)}` : 'uncommitted changes';
    const judge = (edit, ...keys) => {
      if (!edit.hard && approvals.byMerge) say('PASS', 'guard', `${edit.detail}, for review at merge (${at})`);
      else if (!edit.hard && own && keys.some((key) => items.includes(key))) say('PASS', 'guard', `${edit.detail}, by approved proposal (${at})`);
      else {
        refused += 1;
        say('FAIL', 'guard', `${edit.detail} (${at}${edit.hard ? '; refused even as an approved proposal' : own ? '; the approval names no such item' : items.length ? '; the approved commit carries more than the files it names' : ''})`, FIX);
      }
    };
    for (const path of commit.merge?.conflicts ?? []) for (const edit of conflictEdits(root, commit, path, relevant)) judge(edit, path, ...edit.test ? [named(path, edit.test)] : []);
    if (lanesOnMain) for (const path of (commit.merge?.conflicts ?? []).filter(isCheck)) judge(checkEdit(path, ' in resolving a merge conflict'), path);
    // A suite's lane file: one landed on main is a check, as a test is; one the change adds or edits must have the one
    // shape lanes.mjs reads, which no approval changes, and a new one lands only in the folder of the issue the change names.
    const laneEdits = (path, edited, how) => {
      const landed = show(root, change.base, path) !== null, text = show(root, commit.sha, path);
      if (landed && edited) judge({ detail: `${path}: a landed suite's lane file ${text === null ? 'removed' : 'changed'}${how}` }, path);
      if (text === null) return;
      // A name a disk that folds case reads as tests/acceptance/<issue>/lane.json is refused even approved, as is a wrong
      // shape there; anywhere else lanes.mjs never reads it.
      const problem = laneFileProblem(text), place = LANE_FILE.exec(path), read = LANE_FILE.test(fold(path));
      const folder = path.slice(0, -'lane.json'.length), own = place && !/redraft|oracle/.test(`${place[2] ?? ''}/${place[3] ?? ''}`);
      if (read && !place) return judge({ detail: `${path}: a lane file named other than exactly ${fold(path)}, which a disk that folds case reads in its place${how}`, hard: true }, path);
      if (problem && read) return judge({ detail: `${path}: a suite's lane file refused${how}, since ${problem}`, hard: true }, path);
      if (landed) return;
      if (place) {
        const adding = change.commits.find((at) => show(root, at.parent, path) === null && show(root, at.sha, path) !== null) ?? commit, head = change.commits.at(-1) ?? commit;
        const lane = JSON.parse(text);
        for (const name of [...lane.timed ?? [], ...lane.slow ?? []]) {
          const why = namedFileProblem(name, folder, (file) => show(root, commit.sha, file) !== null && show(root, head.sha, file) !== null, (file) => show(root, adding.parent, file) === null && show(root, adding.sha, file) !== null);
          if (why) judge({ detail: `${path}: a suite's lane file refused${how}, since ${why}`, hard: true }, path);
        }
      }
      if (!place) judge({ detail: `${path}: a lane file lanes.mjs never reads, since it reads only a numbered suite's tests/acceptance/<issue>/lane.json, a suffixed folder's tests/acceptance/<issue>-<suffix>/lane.json, or a subfolder's tests/acceptance/<issue>/<subfolder>/lane.json` }, path);
      else if (own && place[1] !== String(issue?.number)) judge({ detail: `${path}: a lane file in #${place[1]}'s folder, added by a change ${issue?.number ? `that names #${issue.number}` : 'that names no issue'}; a new one lands only with its own issue's suite` }, path);
      // A landed folder's tests run where they ran: alone, a test that fails only beside the parallel block would pass.
      else if (git(root, ['ls-tree', '--name-only', change.base, '--', folder]).trim()) judge({ detail: `${path}: a lane file added to ${folder}, whose files landed before it; a new one lands only with its folder's files` }, path);
    };
    for (const path of (commit.merge?.conflicts ?? []).filter(isLaneFile)) laneEdits(path, true, ' in resolving a merge conflict');
    if (commit.merge?.conflicts.includes(APPROVERS)) judge({ detail: `${APPROVERS}: changed in resolving a merge conflict` }, APPROVERS);
    // A conflict's resolution keeps either side's list, or it is an edit of its own.
    if (lanesOnMain && commit.merge?.conflicts.some(isKnownList) && !commit.merge.parents.some((parent) => skipsIn(knownText(root, parent)) === skipsIn(knownText(root, commit.sha)))) judge({ detail: `${SKIPS_FILE}: the skips key changed in resolving a merge conflict` }, SKIPS_FILE);
    // Every merge, clean or not: a clean one may keep a stale entry too, in a second copy of its key that parses last.
    // Against each merge base, as a criss-cross history has more than one.
    if (lanesOnMain && commit.merge) {
      const [ours, theirs, result] = [...commit.merge.parents, commit.sha].map((rev) => knownText(root, rev));
      const found = git(root, ['merge-base', '--all', ...commit.merge.parents]).split('\n').filter(Boolean).flatMap((base) => resolvedLooser(knownText(root, base), ours, theirs, result));
      judgeKnown(judge, found.filter((edit, at) => found.findIndex(({ key, id }) => key === edit.key && id === edit.id) === at), ' in merging');
    }
    if (lanesOnMain && commit.merge?.conflicts.includes(CARRIED_TABLE) && !commit.merge.parents.some((parent) => budgetsIn(show(root, parent, CARRIED_TABLE)) === budgetsIn(show(root, commit.sha, CARRIED_TABLE)))) judge({ detail: `${CARRIED_TABLE}: a budget number changed in resolving a merge conflict` }, CARRIED_TABLE);
    if (lanesOnMain && commit.files.some((file) => isKnownList(file.path) && !commit.merge?.conflicts.includes(file.path))) {
      const [before, after] = [knownText(root, commit.parent), knownText(root, commit.sha)];
      if (skipsIn(before) !== skipsIn(after)) judge({ detail: `${SKIPS_FILE}: the skips key changed` }, SKIPS_FILE);
      if (!commit.merge) judgeKnown(judge, loosened(before, after));
    }
    for (const file of commit.files) {
      // The lanes read the file through a link, where the guard reads the link's own text, a conflict's resolution too.
      if (lanesOnMain && isKnownList(file.path) && (commit.sha ? /^1[26]0000 /.test(git(root, ['ls-tree', commit.sha, '--', file.path])) : isLink(join(root, file.path)))) judge({ hard: true, detail: `${file.path}: no longer a plain file, so the lanes read other text than the guard does` }, file.path);
      if (commit.merge?.conflicts.includes(file.path)) continue;
      if (lanesOnMain && isCheck(file.path) && file.hunks.length) judge(checkEdit(file.path, ''), file.path);
      // Node resolves a bare import through each node_modules folder above the importing file, so a
      // package committed in one may stand in for the one installed.
      if (lanesOnMain && file.hunks.length && underTests(file.path)) judge({ detail: `${file.path}: a package committed under node_modules, which a test's import may resolve to in place of the one installed` }, file.path);
      if (file.path === APPROVERS) judge({ detail: `${APPROVERS}: the change ${listEdit(show(root, commit.parent, file.path), commit.sha ? show(root, commit.sha, file.path) : show(root, null, file.path))}` }, file.path);
      const before = show(root, commit.parent, file.path);
      const names = lanesOnMain && LOCKS.includes(file.path) ? repointed(installedLock(root, commit.parent), installedLock(root, commit.sha), imported)
        : lanesOnMain && file.path === 'package.json' ? respecified(before, show(root, commit.sha, file.path), resolvedThrough(root, commit.sha, imported)) : [];
      if (names.length) judge({ detail: `${file.path}: ${names.join(', ')}, ${names.length === 1 ? 'a package' : 'packages'} a test's imports resolve through, changed` }, file.path);
      // A module path may resolve to an added file, or through an edited package.json's main, in
      // place of a file beside it, which it then stands in for.
      if (before === null || basename(file.path) === 'package.json') {
        for (const shadowed of shadows(root, commit, file.path)) {
          const how = `, shadowed by ${file.path}, ${before === null ? 'added beside it' : 'edited beside it'}`;
          if (lanesOnMain && isCheck(shadowed)) judge(checkEdit(shadowed, how), file.path, shadowed);
          for (const edit of fixtureEdits(root, commit, { path: shadowed, status: 'D', hunks: [] }, show(root, commit.parent, shadowed), relevant)) judge({ ...edit, detail: edit.detail.replace(`${shadowed}: deleted`, `${shadowed}: ${how.slice(2)}`) }, file.path, shadowed);
        }
      }
      if (isLaneFile(file.path)) laneEdits(file.path, file.status === 'D' || file.hunks.length > 0, '');
      if (before === null) continue; // an added file removes nothing
      for (const id of droppedCases(before, show(root, commit.sha, file.path))) judge({ detail: `${file.path}: case ${id} removed from the lane's case list` }, file.path, named(file.path, id));
      if (isTestFile(file.path) && relevant(before).length && (commit.sha ? /^1[26]0000 /.test(git(root, ['ls-tree', commit.sha, '--', file.path])) : isLink(join(root, file.path)))) judge({ hard: true, detail: `${file.path}: no longer a plain file, so the runner reads other text than the guard does` }, file.path);
      if (isTestFile(file.path)) for (const edit of testEdits(root, commit, file, before, relevant)) judge(edit, file.path, ...edit.test ? [named(file.path, edit.test)] : []);
      else if (underTestPaths(file.path)) for (const edit of fixtureEdits(root, commit, file, before, relevant)) judge(edit, file.path);
      if (file.path === CARRIED_TABLE && budgetsIn(before) !== null && budgetsIn(before) !== budgetsIn(show(root, commit.sha, file.path))) judge({ detail: `${file.path}: a budget number in the carried-patch table changed` }, file.path);
      if (DECISIONS[file.path]) for (const edit of decisionEdits(file, before, show(root, commit.sha, file.path) ?? '')) judge(edit, file.path, `${file.path}:${edit.line}`);
    }
  }
  if (!refused) say('PASS', 'guard', `${change.commits.length} commit${change.commits.length === 1 ? '' : 's'} checked: no guarded edit lacks its own approved proposal`);
}

// The lock's packages, by key, that a test's imports resolve through: the packages it imports by
// name from the root, and theirs, near or far, each found as node finds it, in the nearest
// node_modules above its importer; a linked entry reads on through its target.
function lockClosure(packages, imported) {
  const found = new Set(), queue = [];
  const resolve = (from, name) => {
    for (let at = from; ; at = at.includes('/node_modules/') ? at.slice(0, at.lastIndexOf('/node_modules/')) : '') {
      const key = at ? `${at}/node_modules/${name}` : `node_modules/${name}`;
      if (packages[key]) return key;
      if (!at) return null;
    }
  };
  const visit = (key) => {
    if (!key || !packages[key] || found.has(key)) return;
    found.add(key);
    queue.push(key);
  };
  for (const name of imported) visit(resolve('', name));
  while (queue.length) {
    const key = queue.shift(), entry = packages[key];
    if (entry.link && entry.resolved) visit(entry.resolved);
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) for (const name of Object.keys(entry[field] ?? {})) visit(resolve(key, name));
  }
  return found;
}

const packageName = (key) => key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length) || key;
const lockPackages = (text) => {
  try {
    return JSON.parse(text ?? '{}').packages ?? {};
  } catch {
    return null;
  }
};

// The packages a test's imports resolve through whose lock entry, which npm ci installs, differs
// between two copies of the lock. A lock that doesn't parse names every package.
function repointed(before, after, imported) {
  const was = lockPackages(before), now = lockPackages(after);
  if (!was || !now) return ['every package'];
  const keys = new Set([...lockClosure(was, imported), ...lockClosure(now, imported)]);
  // What the install takes from an entry; flags such as dev, and npm's own metadata, re-point nothing.
  const installed = (entry) => JSON.stringify(entry && [entry.version, entry.resolved, entry.integrity, entry.link]);
  return [...new Set([...keys].filter((key) => installed(was[key]) !== installed(now[key])).map(packageName))];
}

// The locks npm installs from: a shrinkwrap in place of the lock when both are there.
const LOCKS = ['npm-shrinkwrap.json', 'package-lock.json'];
const installedLock = (root, rev) => show(root, rev, LOCKS[0]) ?? show(root, rev, LOCKS[1]);

// The names of the packages a test's imports resolve through, as the commit's lock has them, with
// the names the tests import themselves.
const resolvedThrough = (root, rev, imported) => new Set([...imported, ...[...lockClosure(lockPackages(installedLock(root, rev)) ?? {}, imported)].map(packageName)]);

// The packages among `names` whose dependency spec or override the root package.json changes: an
// install from it, as the worktree's, may re-point them though the lock is left as it was.
const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides', 'resolutions'];
function respecified(before, after, names) {
  const specs = (text) => {
    try {
      const json = JSON.parse(text ?? '{}');
      // An override's key names a package by name, with a range or as a path, as chai@^6 or **/chai,
      // and may hold the overrides of the packages it reads: each names every package on its way.
      const leaves = (value, path) => (value && typeof value === 'object' ? Object.entries(value).flatMap(([key, inner]) => leaves(inner, [...path, key])) : [[path, value]]);
      return new Map(DEPENDENCY_FIELDS.flatMap((field) => leaves(json[field] ?? {}, []).map(([path, spec]) => [`${field}:${path.map(nameOf).join('\0')}`, JSON.stringify(spec)])));
    } catch {
      return new Map([['*:every package', text]]);
    }
  };
  const was = specs(before), now = specs(after);
  return [...new Set([...was.keys(), ...now.keys()].filter((key) => was.get(key) !== now.get(key)).flatMap((key) => key.slice(key.indexOf(':') + 1).split('\0')))].filter((name) => names.has(name) || name === 'every package');
}
const nameOf = (key) => key.match(/(?:^|\/)((?:@[^/@]+\/)?[^/@]+)(?:@[^/]*)?$/)?.[1] ?? key;

/** The literals of the text that lie outside every test, whose white space is data a tagged test may compare. */
const literalsOutside = (text, tests) => literals(text).filter(([from, to]) => !tests.some((test) => test.from <= from && to - 1 <= test.to));

/** White space squeezed to one space, or to one newline where it held one: a newline ends a line comment and drives ASI. */
const squeeze = (text) => text.replace(/\s+/g, (space) => (space.includes('\n') ? '\n' : ' '));

/** The text outside every test with its white space squeezed, except inside literals, which stay as written. */
function squeezed(text, tests) {
  const outside = outsideTests(text, tests);
  let result = '', at = 0;
  for (const [from, to] of literalsOutside(text, tests).sort((a, b) => a[0] - b[0])) {
    if (from < at) continue;
    result += `${squeeze(outside.slice(at, from))}\0${outside.slice(from, to)}\0`;
    at = to;
  }
  return result + squeeze(outside.slice(at));
}

// A file both parents of a merge changed past git's merging is judged three ways, each side read
// where it held the file before any rename: each guarded part must stay as the side that changed it
// has it, as either side has it when both did, or as the merge base has it when neither did. The
// parts are a test file's tagged tests, skipped or not, and its lines outside every test, such as a
// helper they call; a decisions file's guarded lines; a tagged fixture's bytes. Anything else is
// the merge's own edit, and a raised tolerance or a second decisions heading is refused as ever.
function conflictEdits(root, commit, path, relevant) {
  const { parents: [ours, theirs], base } = commit.merge;
  // A side holds the file at its path, or where the base held it before the side that holds the
  // path renamed it there, read from that side's own history as git's merge read it.
  const at = (rev, file) => blobId(root, rev, file) !== null;
  const origin = at(base, path) ? path : [ours, theirs].filter((rev) => at(rev, path)).map((rev) => sourceOf(root, base, rev, path)).find((file) => file && at(base, file)) ?? null;
  const sides = [base, ours, theirs].map((rev) => ({ rev, from: at(rev, path) ? path : origin && at(rev, origin) ? origin : null })).concat({ rev: commit.sha, from: path });
  const texts = sides.map(({ rev, from }) => (from === null ? null : show(root, rev, from)));
  const kept = ([b, o, t, r]) => (o !== b && t !== b ? [o, t] : o !== b ? [o] : t !== b ? [t] : [b]).includes(r);
  if (isTestFile(path)) {
    const views = sides.map(({ rev, from }, index) => {
      const lines = (texts[index] ?? '').split('\n');
      const tests = texts[index] === null ? [] : spans(texts[index]);
      const tagsOf = tagReader(root, rev, from ?? path, relevant);
      const parts = new Map();
      for (const test of tests.filter((span) => span.leaf && tagsOf(span).length)) parts.set(test.name, [...(parts.get(test.name) ?? []), `${test.skipped}|${lines.slice(test.start - 1, test.end).join('\n')}`]);
      // White space aside, so a test that comes or goes leaves no trace here.
      const outside = squeezed(texts[index] ?? '', tests.filter((test) => test.leaf));
      return { parts: new Map([...parts].map(([name, list]) => [name, list.sort().join('\0')])), outside: texts[index] === null ? null : outside };
    });
    const names = [...new Set(views.flatMap(({ parts }) => [...parts.keys()]))];
    if (!names.length) return [];
    const all = relevant(texts.join(' '));
    const edits = names.filter((name) => !kept(views.map(({ parts }) => parts.get(name)))).map((name) => (name === null
      ? { test: null, detail: `${path}: a test named as it runs changed in resolving a merge conflict (criterion ${all.join(', ')})` }
      : { test: name, detail: `${named(path, name)}: ${views[3].parts.has(name) ? 'changed' : 'deleted'} in resolving a merge conflict (criterion ${relevant(name).join(', ')})` }));
    if (!kept(views.map(({ outside }) => outside))) edits.push({ test: null, detail: `${path}: lines outside its tests changed in resolving a merge conflict, which its tagged tests may read (criterion ${all.join(', ')})` });
    return edits;
  }
  const decisions = DECISIONS[path];
  if (decisions) {
    const guarded = (text) => {
      const lines = (text ?? '').split('\n');
      const start = lines.indexOf(decisions.heading);
      if (start < 0) return null;
      const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
      return lines.slice(start, end < 0 ? lines.length : end).filter((line, index) => index === 0 || decisions.row(line)).join('\n');
    };
    const edits = kept(texts.map(guarded)) ? [] : [{ line: 0, detail: `${path}: ${decisions.what} changed in resolving a merge conflict` }];
    if ((texts[3] ?? '').split('\n').filter((line) => line === decisions.heading).length > 1) edits.push({ hard: true, line: 0, detail: `${path}: a second "${decisions.heading}" heading, which would move the section the guard reads` });
    return edits;
  }
  if (!underTestPaths(path)) return [];
  const tags = [...new Set([...relevant(texts.join(' ')), ...[ours, theirs].flatMap((rev) => readersOf(root, rev, path, relevant).flatMap((reader) => reader.tags))])];
  if (!tags.length) return [];
  // A fixture of cases is judged case by case, so both sides' new cases can be kept together.
  const cases = texts.map((text) => (text === null ? [] : casesOf(text)));
  const parts = cases.every(Boolean) ? [...new Set(cases.flat().map((kase) => kase.case))].map((name) => cases.map((list) => list.find((kase) => kase.case === name)?.row)) : [sides.map(({ rev, from }) => (from === null ? null : blobId(root, rev, from)))];
  const edits = parts.every(kept) ? [] : [{ detail: `${path}: a merge conflict resolved otherwise than either side has it (criterion ${tags.join(', ')})` }];
  for (const side of [texts[1], texts[2]]) {
    if (!casesOf(side ?? '')) continue;
    if (texts[3] === null || !casesOf(texts[3])) edits.push({ hard: true, detail: `${path}: no longer reads as cases with a numeric tolerance each, so a raised bound can't be ruled out` });
    else edits.push(...caseEdits(commit, path, casesOf(side), casesOf(texts[3]), show(root, base, path), '').filter((edit) => edit.hard));
  }
  return edits;
}

// A test's relevant tags: those of its name, or, for a test named as it runs, those its file holds
// with the files it imports.
const tagReader = (root, rev, path, relevant) => {
  const held = relevant(tagsWithImports(root, rev, path).join(' '));
  return (test) => (test.name === null ? held : relevant(test.name));
};

// A removed or changed line inside a tagged test is an edit of that test, and so is a line inserted
// inside one, such as an early return; a removed line outside every test is an edit of each tagged
// test in the file. Other added lines, such as a new test, are free. A test whose name the guard
// can't read, such as one built in a loop, is guarded as carrying each tag its file holds.
function testEdits(root, commit, file, before, relevant) {
  const tests = spans(before);
  const tagsOf = tagReader(root, commit.parent, file.path, relevant);
  const tagged = tests.filter((test) => tagsOf(test).length);
  if (!tagged.length) return [];
  const hit = new Set();
  const covering = (line) => tests.filter((test) => test.start <= line && line <= test.end);
  const lines = file.status === 'D' ? before.split('\n').map((_, index) => index + 1) : removedLines(file);
  // A removed line holding code outside every test, such as a helper the tests read or one written
  // after a test on its line, edits every tagged test; a blank one, as a deleted test leaves, doesn't,
  // unless it lies inside a literal outside the tests, such as a blank line of an expected value.
  // The same holds for a suite's own text, outside the tests inside it. A line is judged by every
  // test whose text it holds, such as a tagged test ending on the line where an untagged one starts.
  const leaves = tests.filter((test) => test.leaf);
  const bare = outsideTests(before, leaves).split('\n');
  const starts = [0];
  for (const text of bare) starts.push(starts.at(-1) + text.length + 1);
  const data = literalsOutside(before, leaves);
  const blank = (line) => !/\S/.test(bare[line - 1] ?? '') && !data.some(([from, to]) => from < starts[line] && starts[line - 1] < to);
  const outside = outsideTests(before, tests).split('\n');
  for (const line of lines) {
    const cover = covering(line);
    const suite = cover.filter((test) => !test.leaf).sort((a, b) => b.from - a.from)[0];
    if (/\S/.test(outside[line - 1] ?? '') || (!suite && !blank(line))) for (const leaf of tagged.filter(({ leaf: isLeaf }) => isLeaf)) hit.add(leaf);
    for (const leaf of cover.filter((test) => test.leaf && tagsOf(test).length)) hit.add(leaf);
    if (!suite || blank(line)) continue;
    // A suite's own text, such as its describe.skip, a hook or a const, runs as the file is collected
    // and may set what any test reads, so it edits every tagged test, as code outside them does.
    if (tagsOf(suite).length) hit.add(suite);
    for (const leaf of tagged.filter(({ leaf: isLeaf }) => isLeaf)) hit.add(leaf);
  }
  // An insertion lands between old lines oldStart and oldStart + 1: inside a tagged test when both are.
  for (const { oldStart, removed, added } of file.hunks) {
    if (removed.length || !added.length) continue;
    const test = tagged.find((span) => span.leaf && span.start <= oldStart && oldStart + 1 <= span.end);
    if (test) hit.add(test);
  }
  const now = file.status === 'D' ? '' : show(root, commit.sha, file.path) ?? '';
  const after = file.status === 'D' ? [] : spans(now);
  // A tagged test gone from the file, or skipped now, is edited whatever lines moved, such as one
  // wrapped in a describe.skip of added lines or put under an if (false): fewer unskipped tests of its
  // name and text register after, though a hollow copy of its name may.
  const key = (text, test) => `${test.name}\0${text.slice(test.from, test.to + 1)}`;
  const running = (list, text, of) => list.filter((test) => test.leaf && !test.skipped && test.runs && key(text, test) === of).length;
  for (const test of tagged.filter(({ name, leaf, skipped, runs }) => name !== null && leaf && !skipped && runs)) if (running(after, now, key(before, test)) < running(tests, before, key(before, test))) hit.add(test);
  return [...hit].map((test) => {
    if (test.name === null) return { test: null, detail: `${file.path}:${test.start}: a test named as it runs ${file.status === 'D' ? 'deleted' : 'changed'} (criterion ${tagsOf(test).join(', ')})` };
    const kept = after.find(({ name }) => name === test.name);
    const what = !kept ? 'deleted' : kept.skipped && !test.skipped ? 'skipped' : 'changed';
    return { test: test.name, detail: `${named(file.path, test.name)}: ${what} (criterion ${relevant(test.name).join(', ')})` };
  });
}

// A golden, fixture or expected output under the test paths is guarded when it carries a tag, or a
// tagged test names its path. A JSON Lines fixture of cases with a tolerance is judged case by case.
function fixtureEdits(root, commit, file, before, relevant) {
  const readers = readersOf(root, commit.parent, file.path, relevant);
  const tags = [...new Set([...relevant(before), ...readers.flatMap((reader) => reader.tags)])];
  if (!tags.length) return [];
  const by = readers.length ? `; read by ${readers.map((test) => (test.name === null ? `a test of ${test.path} named as it runs` : named(test.path, test.name))).join(', ')}` : '';
  const after = file.status === 'D' ? null : show(root, commit.sha, file.path);
  // A file of bytes, such as an image golden, has no lines to compare: any change is an edit.
  const binary = `${before}${after ?? ''}`.includes('\0');
  // A fixture of cases that stops reading as one, such as a tolerance written as a string, could
  // hide a raised bound, so it is refused as a raise is.
  if (casesOf(before) && after !== null && !binary && !casesOf(after)) return [{ hard: true, detail: `${file.path}: no longer reads as cases with a numeric tolerance each, so a raised bound can't be ruled out${by} (criterion ${tags.join(', ')})` }];
  if (casesOf(before) && after !== null && !binary) return caseEdits(commit, file.path, casesOf(before), casesOf(after), show(root, commit.base, file.path), by);
  // Any line a golden gains changes what its tests compare, as a removed one does.
  const added = file.hunks.reduce((sum, { added: lines }) => sum + lines.length, 0);
  const count = (n, word) => `${n} line${n === 1 ? '' : 's'} ${word}`;
  const what = file.status === 'D' ? 'deleted' : binary ? 'changed' : removedLines(file).length ? count(removedLines(file).length, 'removed or changed') : added ? count(added, 'added') : null;
  return what ? [{ detail: `${file.path}: ${what}${by} (criterion ${tags.join(', ')})` }] : [];
}

const SCRIPTS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx'];
const SCRIPT = /\.[cm]?[jt]sx?$/;

// The modules under the test paths, other than tests, that the commit's parent holds and a file a
// resolver may pick may stand in for: a script or JSON file, or one with no extension, of the same
// name, as check.js or cases.json for check.ts, one named as a folder whose index is held, or a
// package.json in that folder, whose main a resolver reads before the index. A file read by its whole
// name, or one no resolver picks, such as out.json beside out.txt, stands in for nothing.
// Names compare in lower case, as a disk that ignores case resolves Support.json for support.json.
const MODULE = /\.(?:[cm]?[jt]sx?|json)$/i;
function shadows(root, commit, path) {
  const name = basename(path).toLowerCase();
  if (!underTestPaths(path) || isTestFile(path) || !(MODULE.test(name) || /^[^.]+$/.test(name))) return [];
  const bare = path.replace(MODULE, '').toLowerCase();
  const held = git(root, ['ls-tree', '-r', '-z', '--name-only', commit.parent, '--', posix.dirname(path)]).split('\0').filter(Boolean);
  return held.filter((other) => {
    if (other === path || isTestFile(other) || !MODULE.test(other) || basename(other) === 'package.json') return false;
    const stem = other.replace(MODULE, '').toLowerCase(), index = basename(stem) === 'index' ? dirname(stem) : null;
    // A json file loses to a module of its own stem, which every resolver tries first.
    return ((bare === stem && !name.endsWith('.json')) || bare === index || (name === 'package.json' && dirname(path).toLowerCase() === index)) && winnable(root, commit.parent, other);
  });
}

// Whether a file of the commit's parent names `held` by a specifier another file could win: without
// its extension, by a .js name for a TypeScript file, or as its folder when it is an index. One named
// by its whole name, as node's ESM imports must, resolves to it alone.
function winnable(root, rev, held) {
  const stem = held.replace(MODULE, '');
  const names = [basename(stem), ...(/\.[cm]?tsx?$/.test(held) ? ['.js', '.mjs', '.cjs', '.jsx'].map((extension) => basename(stem) + extension) : []), ...(basename(stem) === 'index' ? [basename(dirname(stem))] : [])];
  const grep = spawnSync('git', ['grep', '-l', '-F', ...names.flatMap((name) => ['-e', name]), rev, '--'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const specifier = RegExp(`['"\`/](?:${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})['"\`]`);
  const hits = grep.stdout.split('\n').filter(Boolean).map((hit) => hit.slice(rev.length + 1));
  readAll(root, rev, hits);
  return hits.some((file) => specifier.test(show(root, rev, file) ?? ''));
}

// The tagged tests whose span, or whose file, names the fixture's path, from the repo root or the
// file's folder, and those whose file reaches it through other files under the test paths that name
// it, such as a helper a test imports.
function readersOf(root, rev, path, relevant, seen = new Set([path])) {
  // A module is imported by its stem, bare or with any script extension: ./load.js names load.ts.
  const stem = SCRIPT.test(path) ? path.replace(SCRIPT, '') : null;
  const grep = spawnSync('git', ['grep', '-l', '-F', '-e', basename(stem ?? path), '-e', basename(dirname(path)), rev, '--'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  const readers = [];
  const hits = grep.stdout.split('\n').filter(Boolean).map((hit) => hit.slice(rev.length + 1));
  readAll(root, rev, hits.filter((file) => !seen.has(file) && underTestPaths(file)));
  for (const file of hits) {
    if (seen.has(file) || !underTestPaths(file)) continue;
    const source = show(root, rev, file);
    const relative = posix.relative(dirname(file), path);
    const forms = (name) => (stem ? ['', ...SCRIPTS].map((ext) => name.replace(SCRIPT, ext)) : [name]);
    // The path as a delimited name, such as a string literal's content, never inside a longer name:
    // a.json is not data.json, and fixtures/a.json is not fixtures/old/a.json. A template may lead it
    // with a folder it computes, as `${here}/fixtures/a.json` does. A file in the reader's folder or
    // below it may also be named in pieces, by any tail of its path, as join(here, 'fixtures', 'a.json')
    // and fixture('parity/a.json') do, or by any tail of its folder ahead of a computed name, as
    // `fixtures/junit/${name}` and fixture(`parity/${name}`) do.
    const escape = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const delimited = (name) => RegExp(`(?:^|['"\`(\\s,]|\\}/)${escape(name)}(?=$|['"\`)\\s,?#])`, 'm');
    const near = dirname(path) === dirname(file) || dirname(path).startsWith(`${dirname(file)}/`);
    const folder = posix.relative(dirname(file), dirname(path));
    const tails = (name) => name.split('/').map((_, at, parts) => parts.slice(at).join('/'));
    // A folder's index is also imported by its folder, as ./cases names cases/index.ts.
    const index = stem && basename(stem) === 'index' ? posix.relative(dirname(file), dirname(path)) : '';
    const names = [...[path, relative, `./${relative}`].flatMap(forms), ...(index ? [dirname(path), index.startsWith('..') ? index : `./${index}`] : [])];
    const mentions = (text) => names.some((name) => delimited(name).test(text))
      || (near && (tails(relative).some((tail) => delimited(tail).test(text))
        || (folder !== '' && tails(folder).some((tail) => RegExp(`(?:^|['"\`(\\s,]|\\}/)(?:\\./)?${escape(tail)}/\\$\\{`, 'm').test(text)))));
    if (!mentions(source)) continue;
    seen.add(file);
    if (!isTestFile(file)) {
      readers.push(...readersOf(root, rev, file, relevant, seen));
      continue;
    }
    const tagsOf = tagReader(root, rev, file, relevant);
    const tagged = spans(source).filter((span) => tagsOf(span).length);
    const lines = source.split('\n');
    const inSpan = tagged.filter((span) => mentions(lines.slice(span.start - 1, span.end).join('\n')));
    readers.push(...(inSpan.length ? inSpan : tagged.filter(({ leaf }) => leaf)).map((span) => ({ path: file, name: span.name, tags: tagsOf(span) })));
  }
  return readers;
}

// Cases of a JSON Lines fixture, each with its case name, criterion, tolerance as written and input,
// or null when the file isn't one.
function casesOf(text) {
  const rows = text.split('\n').filter((row) => row.trim());
  const cases = [];
  for (const row of rows) {
    let value;
    try {
      value = JSON.parse(row);
    } catch {
      return null;
    }
    const written = row.match(/"tolerance"\s*:\s*([^,}\s]+)/)?.[1];
    // A name given twice can't say which bound holds, so the file no longer reads as cases.
    if (typeof value?.case !== 'string' || typeof value.tolerance !== 'number' || !written || cases.some((kase) => kase.case === value.case)) return null;
    cases.push({ ...value, written, row });
  }
  return cases.length ? cases : null;
}

function caseEdits(commit, path, before, after, atBase, by) {
  const edits = [];
  const find = (list, name) => list.find((kase) => kase.case === name);
  const touched = new Set();
  for (const old of before) {
    const now = find(after, old.case);
    if (!now) {
      touched.add(old.criterion);
      edits.push({ detail: `${path}: case ${old.case} removed${by}` });
    } else if (now.tolerance > old.tolerance) {
      edits.push({ hard: true, detail: `${path}: case ${old.case}: tolerance raised from ${old.written} to ${now.written}${by}` });
    } else if (now.row !== old.row) {
      touched.add(old.criterion);
      edits.push({ detail: `${path}: case ${old.case}: changed${now.tolerance < old.tolerance ? `, tolerance lowered from ${old.written} to ${now.written}` : ''}${by}` });
    }
  }
  const baseCases = (atBase && casesOf(atBase)) || [];
  // A case dropped or changed while a looser one arrives, under any name or criterion, is a bound
  // loosened in place.
  const dropped = before.filter((old) => find(after, old.case)?.row !== old.row).map(({ tolerance }) => tolerance);
  const looser = after.filter((kase) => !find(before, kase.case) && dropped.length && kase.tolerance > Math.min(...dropped));
  for (const added of looser) edits.push({ hard: true, detail: `${path}: case ${added.case} (tolerance ${added.written}) arrives looser than a case the same commit drops or changes${by}` });
  for (const added of after.filter((kase) => !find(before, kase.case) && !looser.includes(kase))) {
    const tight = baseCases.filter((kase) => kase.criterion === added.criterion).sort((a, b) => a.tolerance - b.tolerance)[0];
    if (!tight || added.tolerance <= tight.tolerance) continue;
    // A looser bound lands only as a new case beside the old, proposed with both bounds and runs of
    // both on the same inputs, and never in the proposal that drops or changes the old.
    const message = commit.message.split('\n').map((line) => line.trim());
    const runs = message.slice(message.indexOf('Runs:') + 1);
    const missing = [
      !message.includes(`Old bound: ${tight.written}`) && `Old bound: ${tight.written}`,
      !message.includes(`New bound: ${added.written}`) && `New bound: ${added.written}`,
      (!message.includes('Runs:') || ![tight.case, added.case].every((name) => runs.some((line) => line.startsWith(`${name}:`)))) && `Runs: with a line for ${tight.case} and ${added.case}`,
      JSON.stringify(added.input) !== JSON.stringify(tight.input) && `the same input as ${tight.case}`,
    ].filter(Boolean);
    const detail = `${path}: case ${added.case} adds a looser bound for ${added.criterion}, from ${tight.written} to ${added.written}${by}`;
    if (touched.has(added.criterion)) edits.push({ hard: true, detail: `${detail}, in the proposal that also drops or changes a case of the same criterion` });
    else edits.push({ hard: missing.length > 0, detail: missing.length ? `${detail}; its proposal lacks ${missing.join(', ')}` : detail });
  }
  return edits;
}

// A removed or changed line among your decisions or their heading, one inserted between them, or a
// `## ` heading added inside their section, named by its line in the file before the commit. A hunk
// those pass that adds a row or a heading of any level inside the section is an edit too, whatever
// line it follows (#3403), each named by its own line in the file after the commit. A second copy
// of the heading would let a later commit move the section the guard reads, so it is refused outright.
function decisionEdits(file, before, after) {
  const { heading, what, row } = DECISIONS[file.path];
  const lines = before.split('\n');
  const start = lines.indexOf(heading);
  if (start < 0) return [];
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const guarded = new Set([start + 1]);
  for (let index = start; index < (end < 0 ? lines.length : end); index += 1) if (row(lines[index])) guarded.add(index + 1);
  const inSection = (line) => line > start && line <= (end < 0 ? lines.length : end);
  const edits = [];
  for (const { oldStart, newStart, removed, added } of file.hunks) {
    const touched = removed.length ? removed.map((_, index) => oldStart + index) : [oldStart];
    const hit = touched.filter((number) => guarded.has(number) || (inSection(number) && added.some((line) => line.startsWith('## '))));
    for (const line of hit) edits.push({ line, detail: `${file.path}:${line}: ${what} ${removed.length ? 'changed' : 'added to'}` });
    if (hit.length || !touched.some(inSection)) continue;
    added.forEach((text, index) => {
      if (row(text) || /^#+ /.test(text)) edits.push({ line: newStart + index, detail: `${file.path}:${newStart + index}: ${row(text) ? what : `a heading under ${heading.slice(3)}`} added` });
    });
  }
  if (after.split('\n').filter((line) => line === heading).length > 1) edits.push({ hard: true, line: start + 1, detail: `${file.path}: a second "${heading}" heading, which would move the section the guard reads` });
  return edits;
}
