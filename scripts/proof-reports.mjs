import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join, posix, relative } from 'node:path';
import { exactTree } from './lanes.mjs';
import { git, listFiles, quotedIn, relativeImports, resolveModule, show, underTestPaths } from './proof-change.mjs';
import { namedByConfig } from './proof-guard.mjs';

const keeping = { count: 0, unkept: null };
export const unkeptReports = () => keeping.unkept;
export function keepReports(side, reports) {
  const folder = process.env.DEEP_PROOF_REPORTS;
  if (!folder || keeping.unkept) return;
  const run = `${String(++keeping.count).padStart(3, '0')}-${side.replace(/[^\w.-]+/g, '-')}`;
  for (const report of reports.filter((path) => existsSync(path))) {
    const file = `${run}/${basename(report)}`;
    try {
      mkdirSync(join(folder, run), { recursive: true });
      copyFileSync(report, join(folder, file));
      const bytes = readFileSync(join(folder, file));
      console.log(`REPORT ${JSON.stringify({ side, file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length })}`);
    } catch (error) {
      keeping.unkept = `the run's report files could not be kept in ${folder} (${error?.code ?? error?.message ?? error})`;
      return;
    }
  }
}

const RECORD = 'proof-record.json';
function keepRecord(record) {
  const folder = process.env.DEEP_PROOF_REPORTS;
  if (keeping.unkept) return;
  try {
    const bytes = Buffer.from(`${JSON.stringify(record, null, 2)}\n`);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, `${RECORD}.part`), bytes);
    renameSync(join(folder, `${RECORD}.part`), join(folder, RECORD));
    if (record.finished) console.log(`RECORD ${JSON.stringify({ file: RECORD, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length })}`);
  } catch (error) {
    keeping.unkept = `the proof's record could not be kept in ${folder} (${error?.code ?? error?.message ?? error})`;
  }
}

function toolchain(root, env) {
  const version = (program) => {
    const result = spawnSync(program, ['--version'], { cwd: root, env, encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim().split('\n')[0] : null;
  };
  return { node: process.version, npm: version('npm'), cargo: version('cargo'), rustc: version('rustc'), platform: process.platform, arch: process.arch };
}

function readsOf(root, path, held, folders) {
  const files = new Set([path]), named = new Set();
  const take = (to) => {
    const file = held.get(to.toLowerCase());
    if (!file || !underTestPaths(file)) return folders.has(to.toLowerCase()) && named.add(`${folders.get(to.toLowerCase())}/`);
    files.add(file);
    let linked = file;
    try {
      linked = relative(root, realpathSync(join(root, file)));
    } catch {}
    if (held.has(linked.toLowerCase())) files.add(held.get(linked.toLowerCase()));
  };
  const whole = (to) => posix.normalize(to).replace(/\/$/, '');
  for (const file of files) {
    named.add(`${posix.dirname(file)}/__snapshots__/`);
    if (!/\.(?:rs|[cm]?[jt]sx?)$/.test(file)) continue;
    const source = show(root, null, file) ?? '';
    if (file.endsWith('.rs')) named.add(`${posix.dirname(file)}/`);
    for (const [, name] of source.matchAll(/\btests\/acceptance\/([^/\s'"`\\]+)/g)) named.add(`tests/acceptance/${name}/`);
    for (const to of relativeImports(file, source).filter(underTestPaths)) take(resolveModule(root, null, to));
    for (const text of quotedIn(source)) {
      if (text.length > 300 || /^[./]*$|[\s\0]/.test(text)) continue;
      take(whole(posix.join(posix.dirname(file), text)));
      if (text.includes('/')) take(whole(text.replace(/^\/+/, '')));
    }
  }
  files.delete(path);
  return [...files, ...named].sort();
}

function earlierRecord(root, own, everywhere) {
  const folder = process.env.DEEP_PROOF_EARLIER;
  let bytes, record;
  try {
    bytes = readFileSync(join(folder, RECORD));
    record = JSON.parse(bytes);
  } catch (error) {
    return { said: `before: the record in ${folder}: nothing is carried, it cannot be read (${error?.code ?? String(error?.message).split('\n')[0]})` };
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const named = `before: the record ${sha256} of the tree ${/^[0-9a-f]{40,64}$/.test(record?.tree) ? record.tree : 'it does not name'}`;
  const refused = (why) => ({ said: `${named}: nothing is carried, ${why}` });
  const strings = (list) => Array.isArray(list) && list.every((entry) => typeof entry === 'string');
  if (![record?.tree, record?.base].every((id) => /^[0-9a-f]{40,64}$/.test(id)) || !Array.isArray(record.tests) || !record.tests.every((test) => typeof test?.test === 'string' && typeof test.file === 'string' && strings(test.reads))) return refused('it is not a record the before lane wrote');
  if (record.finished !== true) return refused('its proof did not finish');
  if (!own.tree) return refused("git can't write this change's tree");
  if (own.issue === null || record.issue !== own.issue) return refused(`it is of ${Number.isInteger(record.issue) ? `#${record.issue}` : 'no issue'}, not of ${own.issue === null ? 'an issue this change names' : `#${own.issue}`}`);
  if (record.base !== own.base) return refused(`its merge base is ${record.base}, not ${own.base}`);
  const tools = Object.keys({ ...record.toolchain, ...own.toolchain }).filter((tool) => record.toolchain?.[tool] !== own.toolchain[tool]);
  if (tools.length) return refused(`its toolchain differs in ${JSON.stringify(tools)}`);
  if (spawnSync('git', ['cat-file', '-e', `${record.tree}^{tree}`], { cwd: root }).status !== 0) return refused('git holds no such tree');
  const differing = git(root, ['diff', '--name-only', '--no-renames', '-z', record.tree, own.tree]).split('\0').filter(Boolean);
  const outside = differing.filter((path) => !underTestPaths(path));
  if (outside.length) return refused(`${outside[0]}${outside.length > 1 ? ` and ${outside.length - 1} more` : ''} differ${outside.length > 1 ? '' : 's'} from this change's, outside the test paths`);
  const feeds = differing.find((path) => everywhere.some((read) => read === path || (read.endsWith('/') && path.startsWith(read))));
  if (feeds) return refused(`${feeds} differs from this change's, which a runner's config names or reads`);
  return { record, differing, named };
}

function carriedLines(runs, { record, differing, named }) {
  for (const path of runs.files) {
    const lines = record.tests.filter((test) => test.file === path);
    const own = path.match(/^tests\/acceptance\/[^/]+/)?.[0];
    const reads = [...lines.flatMap((test) => test.reads), ...runs.reads.get(path)];
    const reached = (moved) => moved === path || (own && moved.startsWith(`${own}/`)) || reads.some((read) => read === moved || (read.endsWith('/') && moved.startsWith(read)));
    const told = (test) => `PASS before: ${test.test}: `;
    const carries = (test) => test.state === 'PASS' && typeof test.line === 'string' && test.line.startsWith(told(test)) && !/^(?:carried from the proof of the tree [0-9a-f]+: )?killed /.test(test.line.slice(told(test).length));
    if (!lines.length || !lines.every(carries) || differing.some(reached)) continue;
    runs.carriedFiles.add(path);
    for (const test of lines) {
      const how = test.line.slice(told(test).length);
      runs.carried.set(test.test, /^carried from the proof of the tree [0-9a-f]+: /.test(how) ? how : `carried from the proof of the tree ${record.tree}: ${how}`);
    }
  }
  return `${named}: carries the lines of ${runs.carriedFiles.size} test files`;
}

export function startRecord({ root, change, issue }, files, env) {
  const kept = { carried: new Map(), carriedFiles: new Set() };
  if (!process.env.DEEP_PROOF_REPORTS && !process.env.DEEP_PROOF_EARLIER) return kept;
  const held = listFiles(root), byName = new Map(held.map((path) => [path.toLowerCase(), path]));
  const folders = new Map(held.filter(underTestPaths).flatMap((path) => path.split('/').slice(1).map((_, at) => path.split('/').slice(0, at + 1).join('/'))).map((folder) => [folder.toLowerCase(), folder]));
  kept.files = files;
  kept.reads = new Map(files.map((path) => [path, readsOf(root, path, byName, folders)]));
  kept.record = { issue: issue?.number ? Number(issue.number) : null, finished: false, tree: exactTree(root), base: change.base, toolchain: toolchain(root, env), tests: [] };
  if (process.env.DEEP_PROOF_EARLIER) {
    const configured = [...namedByConfig(root, null, held)];
    const earlier = earlierRecord(root, kept.record, configured.flatMap((path) => [path, ...readsOf(root, path, byName, folders)]));
    kept.earlier = earlier.said ?? carriedLines(kept, earlier);
  }
  if (process.env.DEEP_PROOF_REPORTS && !kept.record.tree) keeping.unkept ??= "the proof's record could not be kept: git can't write this change's tree";
  else if (process.env.DEEP_PROOF_REPORTS) keepRecord(kept.record);
  return kept;
}

export function finishRecord(runs, first) {
  if (!process.env.DEEP_PROOF_REPORTS || !runs.record?.tree) return;
  keepRecord({ ...runs.record, finished: true, tests: runs.tests.map((test) => ({ test: test.key, state: first.get(test.key)?.state ?? null, line: first.get(test.key)?.line ?? null, file: test.path, reads: runs.reads.get(test.path), wrongPrograms: [...new Set(test.twins.map(({ key }) => key))] })) });
}
