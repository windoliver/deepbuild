import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function satisfies(expression, allowed) {
  const tokens = expression.replaceAll('/', ' OR ').match(/[()]|[^\s()]+/g) ?? [];
  let at = 0;
  const license = () => {
    if (tokens[at] === '(') {
      at += 1;
      const inside = either();
      at += 1;
      return tokens[at - 1] === ')' && inside;
    }
    const words = tokens[at + 1] === 'WITH' ? 3 : 1;
    at += words;
    return allowed.includes(tokens.slice(at - words, at).join(' '));
  };
  const every = () => {
    let held = license();
    while (tokens[at] === 'AND') {
      at += 1;
      held = license() && held;
    }
    return held;
  };
  const either = () => {
    let held = every();
    while (tokens[at] === 'OR') {
      at += 1;
      held = every() || held;
    }
    return held;
  };
  return either() && at === tokens.length;
}

export function lockedNpm(root) {
  return Object.entries(JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages)
    .filter(([path, entry]) => path.includes('node_modules/') && !entry.link)
    .map(([path, entry]) => ({ ...entry, path, name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length) }));
}

const CARGO_WORKSPACES = ['.', 'crates/deep-typeset'];

export const cargoWorkspaces = (root) => CARGO_WORKSPACES.filter((at) => at === '.' || existsSync(join(root, at, 'Cargo.lock')));

function lockedCrates(root) {
  const judged = new Map(), added = [];
  for (const workspace of cargoWorkspaces(root)) {
    const before = judged.size;
    for (const crate of workspaceCrates(join(root, workspace), workspace)) {
      const key = `${crate.name} ${crate.version}`;
      if (!judged.has(key) || (judged.get(key).development && !crate.development)) judged.set(key, crate);
    }
    const count = judged.size - before;
    added.push(workspace === '.' ? plural(count, 'crate') : `${count} more in ${posix.join(workspace, 'Cargo.lock')}`);
  }
  return { crates: [...judged.values()], counted: added.join(' and ') };
}

function workspaceCrates(cwd, workspace) {
  const lock = join(workspace, 'Cargo.lock');
  const run = spawnSync('cargo', ['metadata', '--locked', '--offline', '--format-version', '1'], { cwd, encoding: 'utf8', maxBuffer: 2 ** 30 });
  if (run.error || run.status !== 0) throw Error(`cargo metadata --locked --offline could not read ${lock} (${run.error ? `spawn ${run.error.code}` : run.stderr.trim().split('\n').at(-1)})`);
  const { packages, resolve, workspace_members: members } = JSON.parse(run.stdout);
  const byId = new Map(packages.map((crate) => [crate.id, crate]));
  const dependencies = new Map(resolve.nodes.map(({ id, deps }) => [id, deps]));
  const reachedThrough = (follows) => {
    const parents = new Map(members.map((id) => [id, null]));
    for (const id of parents.keys())
      for (const { pkg, dep_kinds: kinds } of dependencies.get(id)) if (!parents.has(pkg) && kinds.some(follows)) parents.set(pkg, id);
    return parents;
  };
  const shipped = reachedThrough(({ kind }) => kind !== 'dev'), reached = reachedThrough(() => true);
  const chainTo = (id) => {
    const parents = shipped.has(id) ? shipped : reached, links = [];
    for (let at = id; at; at = parents.get(at)) links.unshift(`${byId.get(at).name} ${byId.get(at).version}`);
    return links.join(' > ');
  };
  return packages.filter(({ source }) => source).map((crate) => ({
    name: crate.name, version: crate.version, expression: crate.license, file: crate.license_file, development: !shipped.has(crate.id), where: `reached by ${chainTo(crate.id)}`,
  }));
}

function installedPackages(root) {
  return lockedNpm(root).map(({ path, name, version, dev, optional, license }) => {
    const judged = { name, version, development: dev === true, where: `locked at ${path}` };
    try {
      return { ...judged, expression: JSON.parse(readFileSync(join(root, path, 'package.json'), 'utf8')).license };
    } catch (error) {
      if (error.code !== 'ENOENT' || !optional) throw Error(`${path}/package.json cannot be read (${error.code ?? error.message})`);
      return { ...judged, expression: license, absent: true };
    }
  });
}

export function licenseFindings(root, { allow, dev_allow: developmentOnly, exceptions }) {
  let crates, counted, packages;
  try {
    [{ crates, counted }, packages] = [lockedCrates(root), installedPackages(root)];
  } catch (error) {
    return [['BLOCKED', error.message]];
  }
  const held = [...crates, ...packages], used = new Set(), findings = [];
  const covers = (row, { name, version, expression, file }) => row.package === name && row.version === version && (typeof expression === 'string' ? row.license === expression : Boolean(file));
  for (const judged of held) {
    const { name, version, expression, file, development, where } = judged;
    if (typeof expression === 'string' && satisfies(expression, development ? [...allow, ...developmentOnly] : allow)) continue;
    const row = exceptions.find((exception) => covers(exception, judged));
    if (row) used.add(row);
    else if (typeof expression === 'string') findings.push(['FAIL', `${name} ${version} is under ${expression}, which ${development ? 'allow and dev_allow' : 'allow'} can't satisfy; ${where}`]);
    else if (file) findings.push(['FAIL', `${name} ${version} names a license file, ${file}, in place of an expression; ${where}`]);
    else findings.push(['FAIL', `${name} ${version} has no license field; ${where}`]);
  }
  for (const row of exceptions) if (!held.some((judged) => covers(row, judged))) findings.push(['FAIL', `the exception row ${row.package} ${row.version} is stale: the locks hold no ${row.package} at ${row.version} under ${row.license}`]);
  if (findings.length) return findings;
  const distinct = new Set(held.map(({ expression }) => expression)), absent = packages.filter((judged) => judged.absent).length;
  return [
    ['PASS', `${counted} and ${plural(packages.length, 'npm package')} read, ${plural(distinct.size, 'distinct expression')}; ${plural(allow.length, 'license')} allowed, ${developmentOnly.length} more for development only, ${plural(used.size, 'exception row')} used`],
    ...[...used].map((row) => ['NOTE', `the exception row ${row.package} ${row.version} under ${row.license} is used: ${row.why}`]),
    ...(absent ? [['NOTE', `${plural(absent, 'optional npm package')} of another platform ${absent === 1 ? "isn't" : "aren't"} installed here, read from package-lock.json's own license field`]] : []),
  ];
}
