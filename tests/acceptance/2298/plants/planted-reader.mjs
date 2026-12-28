import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const faults = ['any-allowed-name', 'direct-rows-only', 'dev-allow-for-all'];

function satisfies(expression, allow) {
  const tokens = expression.replace(/\s*\/\s*/g, ' OR ').match(/[()]|[^\s()]+/g) ?? [];
  let at = 0;
  function license() {
    if (tokens[at] === '(') {
      at += 1;
      const inside = either();
      at += 1;
      return inside;
    }
    let name = tokens[at];
    at += 1;
    if (tokens[at] === 'WITH') {
      name = `${name} WITH ${tokens[at + 1]}`;
      at += 2;
    }
    return allow.includes(name);
  }
  function every() {
    let held = license();
    while (tokens[at] === 'AND') {
      at += 1;
      held = license() && held;
    }
    return held;
  }
  function either() {
    let held = every();
    while (tokens[at] === 'OR') {
      at += 1;
      held = every() || held;
    }
    return held;
  }
  return either() && at === tokens.length;
}

export function readLicenses(fault) {
  if (!faults.includes(fault)) throw Error(`a planted reader names its fault, one of ${faults.join(', ')}`);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const rules = JSON.parse(readFileSync(join(root, 'scripts', 'repo-rules.json'), 'utf8'));
  const { allow, dev_allow: developmentOnly, exceptions } = rules.licenses;
  const listed = new Set(Object.values(rules.deps).flatMap((sections) => Object.values(sections).flatMap((names) => Object.keys(names))));
  const isRead = (name) => fault !== 'direct-rows-only' || listed.has(name);
  const passes = (expression, list) => (fault === 'any-allowed-name' ? list.some((name) => expression.includes(name)) : satisfies(expression, list));
  const metadata = spawnSync('cargo', ['metadata', '--locked', '--offline', '--format-version', '1'], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 30 });
  if (metadata.status !== 0) {
    console.log(`BLOCKED licenses: cargo metadata could not read the lock: ${metadata.error?.code ?? metadata.stderr.trim().split('\n').at(-1)}`);
    process.exitCode = 1;
    return;
  }
  const { packages, resolve, workspace_members: members } = JSON.parse(metadata.stdout);
  const byId = new Map(packages.map((crate) => [crate.id, crate]));
  const nodes = new Map(resolve.nodes.map((node) => [node.id, node]));
  const reachedFromMembers = (shippedOnly) => {
    const parents = new Map(members.map((id) => [id, null]));
    const queue = [...members];
    for (const id of queue)
      for (const dependency of nodes.get(id).deps) {
        if (parents.has(dependency.pkg) || (shippedOnly && !dependency.dep_kinds.some(({ kind }) => kind !== 'dev'))) continue;
        parents.set(dependency.pkg, id);
        queue.push(dependency.pkg);
      }
    return parents;
  };
  const shipped = reachedFromMembers(true);
  const reached = reachedFromMembers(false);
  const chainOf = (id) => {
    const parents = shipped.has(id) ? shipped : reached;
    const links = [];
    for (let at = id; at && !members.includes(at); at = parents.get(at)) links.unshift(`${byId.get(at).name} ${byId.get(at).version}`);
    return links.join(' > ');
  };
  const crates = packages.filter(({ source }) => source);
  const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
  const installed = Object.entries(lock.packages).filter(([path, entry]) => path.includes('node_modules/') && !entry.link).map(([path, entry]) => {
    const manifest = join(root, ...path.split('/'), 'package.json');
    return {
      name: path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length),
      version: entry.version,
      license: existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')).license : entry.license,
      shipped: !entry.dev,
      chain: path,
    };
  });
  const judged = [
    ...crates.map((crate) => ({ name: crate.name, version: crate.version, license: crate.license, file: crate.license_file, shipped: shipped.has(crate.id), chain: chainOf(crate.id) })),
    ...installed,
  ].filter(({ name }) => isRead(name));
  const failures = [];
  const used = new Set();
  for (const { name, version, license, file, shipped: ships, chain } of judged) {
    const list = ships && fault !== 'dev-allow-for-all' ? allow : [...allow, ...developmentOnly];
    if (typeof license === 'string' && passes(license, list)) continue;
    const row = exceptions.find((exception) => exception.package === name && exception.version === version);
    if (row) used.add(row);
    else if (typeof license === 'string') failures.push(`${name} ${version} is under ${license}, which the allow list can't satisfy; pulled in by ${chain}`);
    else if (file) failures.push(`${name} ${version} names a license file, ${file}, in place of an expression; pulled in by ${chain}`);
    else failures.push(`${name} ${version} has no license field; pulled in by ${chain}`);
  }
  const held = new Set([...crates, ...installed].map(({ name, version }) => `${name} ${version}`));
  for (const row of exceptions) if (!held.has(`${row.package} ${row.version}`)) failures.push(`the exception row ${row.package} ${row.version} is stale: the locks hold no such package at that version`);
  for (const failure of failures) console.log(`FAIL licenses: ${failure}`);
  if (failures.length) {
    process.exitCode = 1;
    return;
  }
  const distinct = new Set(judged.map(({ license }) => license));
  const rows = [...used].map((row) => `${row.package} ${row.version}`);
  console.log(`PASS licenses: ${crates.filter(({ name }) => isRead(name)).length} crates and ${installed.filter(({ name }) => isRead(name)).length} npm packages read, ${distinct.size} distinct expressions${rows.length ? `; exception rows used: ${rows.join(', ')}` : ''}`);
}
