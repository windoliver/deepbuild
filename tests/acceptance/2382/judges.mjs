import { basename, posix } from 'node:path';

export const LINTS = ['clippy::disallowed_methods', 'clippy::disallowed_types', 'clippy::iter_over_hash_type', 'clippy::fn_to_numeric_cast_any', 'static_mut_refs'];
export const FLOAT_METHODS = ['sqrt', 'cos', 'sin', 'powi', 'powf', 'sin_cos', 'ln', 'hypot', 'tan', 'log2', 'exp', 'exp2', 'atan2', 'acos'];
export const SUITES = 'tests/acceptance/';
const CANVAS_PREFIX = 'deep-canvas';
const LIB_KINDS = ['lib', 'rlib', 'dylib', 'cdylib', 'staticlib', 'proc-macro'];

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const stateOf = (problem) => problem.match(/^(FAIL|BLOCKED|INCONCLUSIVE|INVALID): /)?.[1] ?? 'FAIL';
export const worst = (problems) => (problems.some((each) => stateOf(each) === 'FAIL') ? 'FAIL' : problems.length ? stateOf(problems[0]) : 'PASS');

export function scopeOf(metadata) {
  const packages = new Map(metadata.packages.map((pkg) => [pkg.id, pkg]));
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const members = new Set(metadata.workspace_members);
  const marked = metadata.workspace_members.filter((id) => {
    const pkg = packages.get(id), kinds = pkg.metadata?.deep?.check_kinds;
    return pkg.name.startsWith(CANVAS_PREFIX) || (Array.isArray(kinds) && kinds.length > 0);
  });
  const closure = new Set(), walked = new Set();
  const walk = (id) => {
    if (walked.has(id)) return;
    walked.add(id);
    if (members.has(id) || !packages.get(id).source) closure.add(id);
    for (const dep of nodes.get(id).deps) if (dep.dep_kinds.some((kind) => kind.kind === null)) walk(dep.pkg);
  };
  for (const id of marked) walk(id);
  const crates = [...closure].map((id) => {
    const pkg = packages.get(id);
    return { name: pkg.name, member: members.has(id), dir: posix.dirname(pkg.manifest_path), targets: pkg.targets };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { root: metadata.workspace_root, crates };
}

const WARN = ['--all-targets', '--all-features', '--', ...LINTS.flatMap((lint) => ['-W', lint])];
export const warnRunArgs = (names) => ['clippy', '--locked', ...names.flatMap((name) => ['-p', name]), ...WARN];
export const plantedRunArgs = ['clippy', '--offline', ...WARN];

const HEAD = /^(warning|error)(?:\[[^\]]*\])?: (.*)$/;
const AT = /^\s*--> (.+):(\d+):(\d+)\s*$/;
const SPELLED = LINTS.map((lint) => {
  const bare = lint.replace(/^clippy::/, '');
  const spelling = bare === 'static_mut_refs' ? 'static[_-]mut[_-]ref(?:erence)?s' : bare.replace(/_/g, '[_-]');
  return [lint, new RegExp(`(?<![\\w-])${spelling}(?![\\w-])`)];
});

export function diagnostics(output) {
  const found = [];
  let block = null;
  for (const line of output.split('\n')) {
    const head = line.match(HEAD);
    if (head) found.push(block = { level: head[1], headline: head[2], where: '', lines: [line] });
    else if (!line.trim()) block = null;
    else if (block) {
      block.lines.push(line);
      const at = !block.where && line.match(AT);
      if (at) block.where = `${posix.normalize(at[1])}:${at[2]}:${at[3]}`;
    }
  }
  return found.map(({ lines, ...rest }) => ({ ...rest, lints: SPELLED.filter(([, spelled]) => lines.some((line) => spelled.test(line))).map(([lint]) => lint) }));
}

const firstError = (output) => {
  const error = diagnostics(output).find((each) => each.level === 'error' && !each.lints.length && !/^aborting due to/.test(each.headline));
  return error ? `${error.where ? `${error.where} ` : ''}${error.headline}` : output.trim().split('\n').at(-1) ?? '';
};

function unfinished(run, what, consequence) {
  if (run.failure) return [`BLOCKED: cargo could not run for ${what} (${run.failure}): put cargo and its clippy on PATH`];
  if (run.cut) return [`INCONCLUSIVE: ${what} was stopped at its bound of ${run.minutes} minutes, ${consequence}`];
  if (run.status !== 0) return [`BLOCKED: ${what} did not finish, ${consequence}: cargo exited ${run.status ?? run.signal}: ${firstError(run.output)}`];
  return [];
}

export function judgeWarnRun(run, scope) {
  const warned = new Map();
  for (const each of diagnostics(run.output)) for (const lint of each.lints) warned.set(`${each.where} ${each.headline} (${lint})`, { lint, file: each.where.replace(/:\d+:\d+$/, '') });
  const problems = [];
  if (warned.size) {
    const by = LINTS.map((lint) => [lint, [...warned.values()].filter((each) => each.lint === lint).length]).filter(([, count]) => count);
    const files = new Set([...warned.values()].map((each) => each.file));
    problems.push(`FAIL: the run prints ${plural(warned.size, 'warning')} of the five lints in ${plural(files.size, 'file')} (${by.map(([lint, count]) => `${count} ${lint}`).join(', ')})`);
    for (const line of warned.keys()) problems.push(`FAIL: ${line}`);
  }
  const outside = scope.crates.filter((crate) => !crate.member).map((crate) => crate.name);
  if (!scope.crates.length) problems.push('BLOCKED: cargo metadata gives no scope crate, so the run linted nothing');
  if (outside.length) problems.push(`INCONCLUSIVE: ${outside.join(', ')} is in the lint's scope and outside the workspace, where -p puts no clippy on it, so the run never linted it`);
  problems.push(...unfinished(run, 'the run', 'so a crate it never linted may hold a finding'));
  if (!run.failure && !run.cut && run.status === 0 && !/^\s*Finished /m.test(run.output)) problems.push('BLOCKED: the run printed no Finished line, so it is not known to have linted every scope crate');
  return problems;
}

export const PLANTED_MANIFEST = '[package]\nname = "planted-2382"\nversion = "0.0.0"\nedition = "2021"\npublish = false\n\n[workspace]\n';
export const PLANTED_SOURCE = `use std::collections::HashMap;
use std::time::Instant;

static mut COUNT: u32 = 0;

pub fn floats(x: f64, y: f64) -> f64 {
    let (s, c) = x.sin_cos();
    x.sqrt() + x.cos() + x.sin() + x.powi(2) + x.powf(y) + s + c + x.ln() + x.hypot(y) + x.tan() + x.log2() + x.exp() + x.exp2() + x.atan2(y) + x.acos()
}

pub fn hashed(keys: &[u32]) -> u32 {
    let mut seen: HashMap<u32, u32> = HashMap::new();
    for key in keys {
        seen.insert(*key, 1);
    }
    let mut sum = 0;
    for (key, count) in &seen {
        sum += key + count;
    }
    sum
}

pub fn clocked() -> f64 {
    let start = Instant::now();
    start.elapsed().as_secs_f64()
}

pub fn address() -> usize {
    clocked as usize
}

pub fn counted() -> u32 {
    unsafe {
        let count = &COUNT;
        *count
    }
}
`;
export const PLANTS = [
  ...FLOAT_METHODS.map((method) => ({ lint: 'clippy::disallowed_methods', names: `f64::${method}` })),
  { lint: 'clippy::disallowed_types', names: 'std::collections::HashMap' },
  { lint: 'clippy::disallowed_types', names: 'std::time::Instant' },
  { lint: 'clippy::disallowed_methods', names: 'std::time::Instant::now' },
  { lint: 'clippy::disallowed_methods', names: 'std::time::Instant::elapsed' },
  { lint: 'clippy::iter_over_hash_type', what: 'for loop over a HashMap' },
  { lint: 'clippy::fn_to_numeric_cast_any', what: 'function cast to usize' },
  { lint: 'static_mut_refs', what: 'reference to a static mut' },
];

export function judgePlanted(run) {
  const found = diagnostics(run.output);
  const unseen = PLANTS.filter(({ lint, names }) => !found.some((each) => each.lints.includes(lint) && (!names || each.headline.includes(`\`${names}\``))));
  if (!unseen.length) return [];
  const stopped = unfinished(run, 'the same run over the planted crate', 'so the run is not shown to print its warnings');
  if (stopped.length) return stopped;
  return unseen.map(({ lint, names, what }) => `FAIL: the same run prints no ${lint} warning for a planted ${names ? `\`${names}\`` : what}: lint/canvas/clippy.toml no longer refuses it, or this clippy does not see it, so the run's silence fixes nothing in a crate`);
}

export function wiredSuites(manifest, dir) {
  const crate = manifest.split(/^\[/m).find((section) => section.startsWith('package]'))?.match(/^name\s*=\s*"([^"]+)"/m)?.[1] ?? basename(dir);
  return manifest.split(/^\[\[test\]\]\s*$/m).slice(1).map((text) => text.split(/^\[/m)[0]).flatMap((block) => {
    const name = block.match(/^name\s*=\s*"([^"]+)"/m)?.[1], path = block.match(/^path\s*=\s*"([^"]+)"/m)?.[1];
    const root = path ? posix.normalize(posix.join(dir, path)) : '';
    return name && root.startsWith(SUITES) ? [{ crate, name, root }] : [];
  });
}

export function suiteTargets(metadata) {
  const members = new Set(metadata.workspace_members);
  return metadata.packages.filter((pkg) => members.has(pkg.id)).flatMap((pkg) => pkg.targets.filter((target) => target.kind.includes('test')).map((target) => ({
    crate: pkg.name, name: target.name, root: posix.relative(metadata.workspace_root, target.src_path), label: posix.relative(posix.dirname(pkg.manifest_path), target.src_path),
  }))).filter((target) => target.root.startsWith(SUITES));
}

const stem = (name) => name.replaceAll('-', '_');

export function testPlan(scope, wired, targets) {
  const names = scope.crates.map((crate) => crate.name);
  const units = scope.crates.flatMap((crate) => crate.targets.filter((target) => target.test && (target.kind.includes('bin') || target.kind.some((kind) => LIB_KINDS.includes(kind)))).map((target) => ({
    crate: crate.name, unit: true, target: target.kind.includes('bin') ? `--bin ${target.name}` : '--lib', label: posix.relative(crate.dir, target.src_path), stem: stem(target.name),
  })));
  const problems = [], hosted = new Map();
  for (const { crate, name, root } of wired.filter((each) => names.includes(each.crate))) {
    const hosts = targets.filter((target) => target.root === root);
    if (!hosts.length) problems.push(`FAIL: ${root} is a test target of no workspace crate: the merge base builds it as ${crate}'s ${name}, and a suite that no longer runs has not passed`);
    for (const host of hosts) hosted.set(host.crate, [...(hosted.get(host.crate) ?? []), { crate: host.crate, unit: false, target: `--test ${host.name}`, name: host.name, label: host.label, stem: stem(host.name), root }]);
  }
  const inside = names.flatMap((name) => hosted.get(name) ?? []);
  const runs = names.length ? [{ args: ['test', '--locked', '--no-fail-fast', ...names.flatMap((name) => ['-p', name]), '--lib', '--bins', ...inside.flatMap((each) => ['--test', each.name])], expects: [...units, ...inside] }] : [];
  for (const [crate, suites] of hosted) if (!names.includes(crate)) runs.push({ args: ['test', '--locked', '--no-fail-fast', '-p', crate, ...suites.flatMap((each) => ['--test', each.name])], expects: suites });
  if (!names.length) problems.push('BLOCKED: cargo metadata gives no scope crate, so no unit test ran');
  return { runs, problems };
}

const RUNNING = /^\s*Running (unittests )?(\S+) \((.+)\)\s*$/;
const TEST = /^test (.+?) \.\.\. (ok|FAILED|ignored)\b/;
const RESULT = /^test result: (\w+)\. (\d+) passed; (\d+) failed; (\d+) ignored/;

export function testBlocks(output) {
  const blocks = [];
  let block = null;
  for (const line of output.split('\n')) {
    const running = line.match(RUNNING), test = block && line.match(TEST), result = block && line.match(RESULT);
    if (running) blocks.push(block = { unit: Boolean(running[1]), label: running[2], stem: basename(running[3]).replace(/-[0-9a-f]+$/, ''), ok: [], FAILED: [], ignored: [], result: null });
    else if (/^\s*Doc-tests /.test(line)) block = null;
    else if (test) block[test[2]].push(test[1]);
    else if (result) block.result = { state: result[1], passed: Number(result[2]), line };
  }
  return blocks;
}

const bare = (name) => name.replace(/ - should panic$/, '').split('::').at(-1);

export function judgeTestRun(run, expects, held = []) {
  const stopped = unfinished(run, 'cargo test', 'so its tests have not passed');
  if (run.failure) return stopped;
  const blocks = testBlocks(run.output), problems = [], unrun = [], ran = new Map(), settled = new Set(expects.map((each) => each.crate));
  for (const expect of expects) {
    const id = `cargo -p ${expect.crate} ${expect.target}`;
    const block = blocks.find((each) => each.unit === expect.unit && each.stem === expect.stem && each.label === expect.label);
    if (!block || !block.result) settled.delete(expect.crate);
    if (!block) {
      unrun.push(id);
      continue;
    }
    for (const name of block.FAILED) problems.push(`FAIL: ${id} › ${name} fails`);
    for (const name of block.ignored) problems.push(`FAIL: ${id} › ${name} is ignored, so it did not pass`);
    if (!block.result) problems.push(run.cut ? `INCONCLUSIVE: ${id} was still running at the bound of ${run.minutes} minutes` : `FAIL: ${id} ended with no result line, so its tests did not all pass`);
    else if (block.result.state !== 'ok' && !block.FAILED.length) problems.push(`FAIL: ${id}: ${block.result.line}`);
    else if (!expect.unit && block.result.state === 'ok' && !block.result.passed) problems.push(`INCONCLUSIVE: ${id} ran no test, so the suite at ${expect.root} proved nothing`);
    if (expect.unit) ran.set(expect.crate, [...(ran.get(expect.crate) ?? []), block]);
  }
  if (unrun.length) {
    const compile = run.output.split('\n').find((line) => /^error: could not compile /.test(line));
    const names = `${unrun.slice(0, 6).join(', ')}${unrun.length > 6 ? ` and ${unrun.length - 6} more` : ''}`;
    const why = run.cut ? ` before the bound of ${run.minutes} minutes` : compile ? `: ${compile.replace(/^error: /, '')}: ${firstError(run.output)}` : `: cargo exited ${run.status ?? run.signal}`;
    problems.push(`${run.cut ? 'INCONCLUSIVE' : 'BLOCKED'}: ${plural(unrun.length, 'test target')} of ${expects.length} did not run (${names})${why}`);
  }
  for (const [crate, own] of ran) {
    if (!settled.has(crate)) continue;
    const passed = new Map(), reported = new Set(own.flatMap((block) => [...block.FAILED, ...block.ignored].map(bare)));
    for (const name of own.flatMap((block) => block.ok.map(bare))) passed.set(name, (passed.get(name) ?? 0) + 1);
    for (const { name, file } of held.filter((each) => each.crate === crate)) {
      if (passed.get(name)) passed.set(name, passed.get(name) - 1);
      else if (!reported.has(name)) problems.push(`FAIL: ${crate}: the unit test ${name} that the merge base holds in ${file} is not among the tests that passed: it is deleted, renamed or no longer built`);
    }
  }
  if (stopped.length && !problems.length) problems.push(...stopped);
  return problems;
}

const TEST_FN = /#\[test\]\s*(?:#\[[^\]\n]*\]\s*)*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/g;
export const testNames = (source) => [...source.matchAll(TEST_FN)].map(([, name]) => name);

export function editedProblems(nameStatus) {
  const problems = [];
  for (const line of nameStatus.split('\n')) {
    if (!line.trim()) continue;
    const [status, ...rest] = line.split('\t');
    if (status === 'A') continue;
    const how = { M: 'edited', D: 'deleted', T: 'changed in type' }[status[0]] ?? `changed (${status})`;
    problems.push(`FAIL: ${rest.join('\t')} is ${how}: the merge base holds it, and its suite passes unchanged only as the merge base has it`);
  }
  return problems;
}

export function knownFailureProblems(text) {
  let record;
  try { record = JSON.parse(text); } catch (error) { return [`BLOCKED: scripts/known-failures.json is not JSON, so what it lists can't be read: ${error.message}`]; }
  if (!record || typeof record !== 'object' || Array.isArray(record)) return ['BLOCKED: scripts/known-failures.json is not an object of sections, so what it lists can\'t be read'];
  const listed = new Map();
  const note = (line, section) => {
    if (/^\s*canvas-lint:/.test(line) && line.includes('(clippy::')) listed.set(line, new Set([...(listed.get(line) ?? []), section]));
  };
  const visit = (node, section) => {
    if (typeof node === 'string') note(node, section);
    else if (Array.isArray(node)) for (const item of node) visit(item, section);
    else if (node && typeof node === 'object') for (const [key, value] of Object.entries(node)) note(key, section ?? key), visit(value, section ?? key);
  };
  visit(record, null);
  if (!listed.size) return [];
  return [`FAIL: scripts/known-failures.json lists ${plural(listed.size, '(clippy:: line')} under canvas-lint:`, ...[...listed].map(([line, sections]) => `FAIL: ${line} (in ${[...sections].join(' and ')})`)];
}
