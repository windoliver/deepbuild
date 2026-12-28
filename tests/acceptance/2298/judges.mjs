import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildWorkspace, checkout, declaredLanes, firstFailingState, linesOf, namesPackage, namesWord, node, openIssue, readLicenses, rulesCommand, runStep, shippedScripts, shownLines, suite,
  thirteenAllowed, twoDevelopmentOnly,
} from './helpers.mjs';
import { daysBeforeNow, fixtureRows, isoDays, layCache, pinnedSnapshotRows, plantedRows, snapshotArchives } from './snapshot.mjs';

const under = (name, problems) => problems.map((problem) => ({ case: name, problem }));
const passes = (reading) => reading.lines.pass.length > 0 && reading.lines.fail.length === 0 && reading.lines.unread.length === 0;

const notPassing = (reading) => (passes(reading) ? [] : [`the license reading doesn't pass:\n${shownLines(reading, 'licenses')}`]);

function notFailingFor(reading, crate, expression, chain = [], apart = []) {
  const naming = reading.lines.fail.filter((line) => namesPackage(line, crate.name, crate.version) && line.includes(expression));
  const problems = [];
  if (!naming.length) problems.push(`no FAIL licenses line names ${crate.name} ${crate.version} and ${expression}:\n${shownLines(reading, 'licenses')}`);
  else if (!naming.some((line) => chain.every((link) => namesWord(line, link)))) problems.push(`the FAIL licenses line for ${crate.name} doesn't name the chain ${chain.join(', ')}:\n${shownLines(reading, 'licenses')}`);
  else if (naming.some((line) => apart.some((other) => namesWord(line, other)))) problems.push(`the FAIL licenses line for ${crate.name} names ${apart.join(', ')}, which is no part of its chain:\n${shownLines(reading, 'licenses')}`);
  if (reading.lines.pass.length) problems.push(`a PASS licenses line stands beside the failure: ${reading.lines.pass[0]}`);
  if (reading.status === 0) problems.push('the repo rules exit 0');
  return problems;
}

const notPrintingRow = (reading, row) => (reading.lines.said.some((line) => namesPackage(line, row.name, row.version)) ? [] : [`no PASS or NOTE licenses line names the exception row ${row.name} ${row.version} as used:\n${shownLines(reading, 'licenses')}`]);

function notStale(reading, row) {
  const problems = [];
  if (!reading.lines.fail.some((line) => /\bstale\b/i.test(line) && namesPackage(line, row.name, row.version))) problems.push(`no FAIL licenses line says the row ${row.name} ${row.version} is stale:\n${shownLines(reading, 'licenses')}`);
  if (reading.lines.pass.length) problems.push(`a PASS licenses line stands beside the stale row: ${reading.lines.pass[0]}`);
  return problems;
}

const subject = { name: 'da2298-subject', version: '0.3.0' };
const expressionCases = [
  { license: 'GPL-3.0-only', passes: false },
  { license: 'MIT OR GPL-3.0-only', passes: true },
  { license: 'MIT AND GPL-3.0-only', passes: false },
];

export function judgeExpressions(program) {
  const problems = [];
  for (const { license, passes: allowed } of expressionCases) {
    const workspace = buildWorkspace(program, { registry: [{ ...subject, license }], app: { normal: { [subject.name]: subject.version } } });
    const reading = readLicenses(program, workspace);
    problems.push(...under(license, allowed ? notPassing(reading) : notFailingFor(reading, subject, license)));
    if (!reading.lines.all.length) break;
  }
  return problems;
}

export function judgeMissingExpressions(program) {
  const problems = [];
  for (const [name, crate] of [['no license field', subject], ['a license file in place of an expression', { ...subject, licenseFile: 'LICENSE.txt' }]]) {
    const reading = readLicenses(program, buildWorkspace(program, { registry: [crate], app: { normal: { [subject.name]: subject.version } } }));
    if (!reading.lines.fail.some((line) => namesPackage(line, subject.name, subject.version))) problems.push(...under(name, [`no FAIL licenses line names ${subject.name} ${subject.version}:\n${shownLines(reading, 'licenses')}`]));
    if (reading.lines.pass.length) problems.push(...under(name, [`a PASS licenses line stands beside the failure: ${reading.lines.pass[0]}`]));
    if (!reading.lines.all.length) break;
  }
  return problems;
}

const listed = { name: 'da2298-listed', version: '1.4.0' };
const between = { name: 'da2298-between', version: '0.7.0' };
const leaf = { name: 'da2298-leaf', version: '2.1.0' };
const bystander = { name: 'da2298-bystander', version: '0.5.0' };

export function judgeTransitive(program) {
  const workspace = buildWorkspace(program, {
    registry: [
      { ...listed, license: 'MIT', dependencies: { [between.name]: between.version } },
      { ...between, license: 'MIT', dependencies: { [leaf.name]: leaf.version } },
      { ...leaf, license: 'GPL-3.0-only' },
      { ...bystander, license: 'MIT' },
    ],
    app: { normal: { [listed.name]: listed.version, [bystander.name]: bystander.version } },
  });
  const reading = readLicenses(program, workspace);
  return { reading, problems: under('two levels below a listed crate', notFailingFor(reading, leaf, 'GPL-3.0-only', [listed.name, between.name], [bystander.name])) };
}

const harness = { name: 'da2298-harness', version: '1.0.0' };
const weakCopyleft = { name: 'da2298-weak-copyleft', version: '1.0.0' };
const refusedReaches = [['a normal dependency', 'normal'], ['a build dependency', 'build'], ['a dependency on another target only', 'otherTarget']];

function reachedThrough(kind, { moved = false, row = false } = {}) {
  return {
    registry: [
      { ...harness, license: 'MIT', dependencies: { [weakCopyleft.name]: weakCopyleft.version } },
      { ...weakCopyleft, version: moved ? '1.0.1' : weakCopyleft.version, license: 'MPL-2.0' },
    ],
    app: { [kind]: { [harness.name]: harness.version } },
    exceptions: row ? [{ package: weakCopyleft.name, version: weakCopyleft.version, license: 'MPL-2.0', why: 'A fixture row: the crate is linked unchanged and its license covers its own files.' }] : [],
  };
}

export function judgeDevelopmentOnly(program) {
  const problems = [];
  const judged = (name, workspace, verdict) => {
    const reading = readLicenses(program, buildWorkspace(program, workspace));
    problems.push(...under(name, verdict(reading)));
    return reading;
  };
  const first = judged('a dev-dependency', reachedThrough('development'), notPassing);
  if (!first.lines.all.length) return problems;
  for (const [name, kind] of refusedReaches) {
    judged(name, reachedThrough(kind), (reading) => notFailingFor(reading, weakCopyleft, 'MPL-2.0', [harness.name]));
    judged(`${name}, with an exception row`, reachedThrough(kind, { row: true }), (reading) => [...notPassing(reading), ...notPrintingRow(reading, weakCopyleft)]);
  }
  judged('the row after the lock moves', reachedThrough('normal', { moved: true, row: true }), (reading) => notStale(reading, weakCopyleft));
  return problems;
}

const threeRows = [['option-ext', '0.2.0'], ['cbindgen', '0.28.0'], ['dwrote', '0.11.5']];
const sameSet = (found, wanted) => Array.isArray(found) && found.length === wanted.length && wanted.every((name) => found.includes(name));
const withCommas = (count) => count.toLocaleString('en-US');

function lockedCounts(cargoLock, packageLock) {
  return {
    crates: cargoLock.split(/^\[\[package\]\]\s*$/m).slice(1).filter((entry) => /^source = "/m.test(entry)).length,
    npm: Object.entries(JSON.parse(packageLock).packages).filter(([path, entry]) => path.includes('node_modules/') && !entry.link).length,
  };
}

export function judgeMainReading({ rules, cargoLock, packageLock, output }) {
  const licenses = rules.licenses;
  if (!licenses || typeof licenses !== 'object') return ['scripts/repo-rules.json has no licenses key'];
  const problems = [];
  if (!sameSet(licenses.allow, thirteenAllowed)) problems.push(`licenses.allow is ${JSON.stringify(licenses.allow)}, not the thirteen: ${thirteenAllowed.join(', ')}`);
  if (!sameSet(licenses.dev_allow, twoDevelopmentOnly)) problems.push(`licenses.dev_allow is ${JSON.stringify(licenses.dev_allow)}, not ${twoDevelopmentOnly.join(' and ')}`);
  const rows = Array.isArray(licenses.exceptions) ? licenses.exceptions : [];
  for (const [name, version] of threeRows) if (!rows.some((row) => row?.package === name && row?.version === version && row?.license === 'MPL-2.0')) problems.push(`licenses.exceptions has no row for ${name} ${version} under MPL-2.0`);
  rows.forEach((row, index) => {
    for (const field of ['package', 'version', 'license', 'why']) if (typeof row?.[field] !== 'string' || !row[field].trim()) problems.push(`licenses.exceptions[${index}] has no ${field}`);
  });
  const lines = linesOf(output, 'licenses');
  if (!lines.pass.length) problems.push(`the repo rules print no PASS licenses line${lines.all.length ? '' : ', and no licenses line at all'}`);
  for (const line of [...lines.fail, ...lines.unread].slice(0, 8)) problems.push(`the reading doesn't pass: ${line}`);
  const said = lines.said.join('\n');
  const printed = (noun) => [...said.matchAll(new RegExp(`(\\d[\\d,]*)\\s+${noun}\\b`, 'g'))].map(([, digits]) => Number(digits.replaceAll(',', '')));
  const counts = lockedCounts(cargoLock, packageLock);
  if (!printed('crates').includes(counts.crates)) problems.push(`the reading doesn't print "${withCommas(counts.crates)} crates", the third-party crates Cargo.lock holds (it prints ${JSON.stringify(printed('crates'))})`);
  if (!printed('npm packages').includes(counts.npm)) problems.push(`the reading doesn't print "${withCommas(counts.npm)} npm packages", the third-party packages package-lock.json holds (it prints ${JSON.stringify(printed('npm packages'))})`);
  if (!printed('distinct(?:\\s+license)?\\s+expressions').some((count) => count >= 1 && count <= counts.crates + counts.npm)) problems.push('the reading doesn\'t print its count of distinct expressions, as "<n> distinct expressions"');
  for (const row of rows) if (typeof row?.package === 'string' && typeof row?.version === 'string' && !lines.said.some((line) => namesPackage(line, row.package, row.version))) problems.push(`no PASS or NOTE licenses line names the exception row ${row.package} ${row.version} as used`);
  return problems;
}

const flawed = { name: 'da2298-flawed', advisory: 'RUSTSEC-2026-9801' };
const flawedPackage = { name: 'da2298-flawed-package', advisory: 'GHSA-2298-cfgh-jmpq' };
const orphan = { name: 'da2298-orphan', version: '0.4.0', advisory: 'RUSTSEC-2026-9802' };
const firstFixed = '1.2.0';
const fixedCaseAdvisories = {
  crateAdvisories: [{ id: flawed.advisory, crate: flawed.name, fixed: firstFixed }, { id: orphan.advisory, crate: orphan.name, informational: 'unmaintained' }],
  npmAdvisories: [{ id: flawedPackage.advisory, name: flawedPackage.name, fixed: firstFixed }],
};
const ignoreRows = [flawed, flawedPackage].map(({ name, advisory }) => ({
  id: advisory, package: name, why: 'A fixture reason: nothing reaches the faulty call.', issue: `https://github.com/windoliver/deepbuild/issues/${openIssue}`,
}));

export function shippedStep() {
  const lanes = declaredLanes();
  return {
    ...shippedScripts,
    lanes,
    commands: lanes.releaseLanes.find(({ name }) => name === 'advisories')?.commands,
    pinned: pinnedSnapshotRows(JSON.parse(readFileSync(join(checkout, 'scripts', 'fetch-lock.json'), 'utf8'))),
  };
}

export function plantedStep(fault) {
  return {
    name: `the planted step ${fault}`,
    rules: rulesCommand,
    commands: [[node, 'scripts/advisories.mjs']],
    pinned: plantedRows,
    lay: (root) => {
      mkdirSync(join(root, 'scripts'), { recursive: true });
      copyFileSync(join(suite, 'plants', 'planted-step.mjs'), join(root, 'scripts', 'planted-step.mjs'));
      copyFileSync(join(suite, 'plants', `${fault}.mjs`), join(root, 'scripts', 'advisories.mjs'));
    },
  };
}

export function missingSurfaces(program) {
  return [
    ...(program.lanes?.unread ? [`scripts/lanes.mjs could not be read: ${program.lanes.unread}`] : []),
    ...(program.commands?.length ? [] : ["scripts/lanes.mjs's releaseLanes holds no step named advisories with a command"]),
    ...(program.pinned.rust ? [] : ['scripts/fetch-lock.json has no row whose URL names rustsec/advisory-db at a commit, the snapshot of the advisory database for Rust crates']),
    ...(program.pinned.npm ? [] : ['scripts/fetch-lock.json has no row whose URL names github/advisory-database at a commit, the snapshot of the advisory database that covers npm packages']),
  ];
}

export function stepOver(program, { crates, packages, ignore = [], archives, absent = [] }) {
  const rows = fixtureRows(program.pinned, archives);
  const workspace = buildWorkspace(program, {
    registry: crates.map(({ name, version }) => ({ name, version, license: 'MIT' })),
    app: { normal: Object.fromEntries(crates.map(({ name, version }) => [name, `=${version}`])) },
    npm: packages.map(({ name, version }) => ({ name, version, license: 'MIT' })),
    ignore,
    lockRows: [rows.rust, rows.npm],
  });
  layCache(workspace.home, rows, archives, absent);
  return { step: runStep(program.commands, workspace), rows };
}

const lockedAt = (program, version, rest) => stepOver(program, { crates: [{ name: flawed.name, version }, { name: orphan.name, version: orphan.version }], packages: [{ name: flawedPackage.name, version }], ...rest });
const stepPasses = (step) => step.status === 0 && step.lines.pass.length > 0 && step.lines.fail.length === 0 && step.lines.unread.length === 0;
const notRunning = (step) => (stepPasses(step) ? [] : [`the step doesn't pass (exit ${step.status}${step.couldNotStart ? `, ${step.couldNotStart}` : ''}):\n${shownLines(step, 'advisories')}`]);
const quietLines = (step) => step.lines.all.filter((line) => !line.startsWith('FAIL '));

function notMatching(step, { name, advisory }, version, fixed) {
  if (step.lines.fail.some((line) => namesPackage(line, name, version) && namesWord(line, advisory) && namesWord(line, fixed))) return [];
  return [`no FAIL advisories line names ${name} ${version}, ${advisory} and ${fixed}:\n${shownLines(step, 'advisories')}`];
}

const notFailed = (step) => [
  ...(step.lines.pass.length ? [`a PASS advisories line stands beside the failure: ${step.lines.pass[0]}`] : []),
  ...(step.status === 0 ? ['the step exits 0'] : []),
];

export function judgeMatches(program) {
  const missing = missingSurfaces(program);
  if (missing.length) return under('the step', missing);
  const archives = snapshotArchives({ ...fixedCaseAdvisories, rustCommitted: daysBeforeNow(1), npmCommitted: daysBeforeNow(1) });
  const problems = [];
  const judged = (name, version, ignore, verdict) => {
    const { step } = lockedAt(program, version, { ignore, archives });
    problems.push(...under(name, verdict(step)));
    return step;
  };
  const first = judged('a lock at 1.1.0', '1.1.0', [], (step) => [...notMatching(step, flawed, '1.1.0', firstFixed), ...notMatching(step, flawedPackage, '1.1.0', firstFixed), ...notFailed(step)]);
  if (!first.lines.all.length) return problems;
  const fixedLock = judged('a lock at 1.2.0', '1.2.0', [], notRunning);
  if (!quietLines(fixedLock).some((line) => namesWord(line, orphan.name) || namesWord(line, orphan.advisory))) problems.push(...under('an advisory that says only that a package has no maintainer', [`no advisories line names ${orphan.name} or ${orphan.advisory}:\n${shownLines(fixedLock, 'advisories')}`]));
  judged('a lock at 1.10.0', '1.10.0', [], notRunning);
  judged('an ignore row', '1.1.0', ignoreRows, (step) => [
    ...notRunning(step),
    ...ignoreRows.filter(({ id }) => !quietLines(step).some((line) => namesWord(line, id))).map(({ id }) => `no advisories line prints the ignore row ${id}:\n${shownLines(step, 'advisories')}`),
  ]);
  judged('an ignore row whose ID matches nothing in the lock', '1.2.0', ignoreRows, (step) => [
    ...ignoreRows.filter(({ id }) => !step.lines.fail.some((line) => /\bstale\b/i.test(line) && namesWord(line, id))).map(({ id }) => `no FAIL advisories line says the ignore row ${id} is stale:\n${shownLines(step, 'advisories')}`),
    ...notFailed(step),
  ]);
  return problems;
}

function notBlockedNaming(step, path, days = null) {
  const naming = step.lines.blocked.filter((line) => line.includes(path));
  const problems = [];
  if (!naming.length) problems.push(`no BLOCKED advisories line names the row ${path}:\n${shownLines(step, 'advisories')}`);
  else if (days && !naming.some((line) => days.some((written) => line.includes(written)))) problems.push(`the BLOCKED advisories line for ${path} doesn't name the snapshot's commit date, ${days[0]}:\n${shownLines(step, 'advisories')}`);
  if (step.lines.pass.length) problems.push(`a PASS advisories line stands beside it: ${step.lines.pass[0]}`);
  if (step.status === 0) problems.push('the step exits 0');
  if (firstFailingState(step.output) !== 'BLOCKED') problems.push(`the first state the step's output names is ${firstFailingState(step.output)}, so the lane would not read BLOCKED`);
  return problems;
}

export function judgeSnapshots(program) {
  const missing = missingSurfaces(program);
  if (missing.length) return under('the step', missing);
  const fresh = daysBeforeNow(1);
  const fifteenDays = daysBeforeNow(15, -1);
  const fourteenDays = daysBeforeNow(14, 1);
  const problems = [];
  const judged = (name, { rustCommitted = fresh, npmCommitted = fresh, absent = [] }, verdict) => {
    const archives = snapshotArchives({ ...fixedCaseAdvisories, rustCommitted, npmCommitted });
    const { step, rows } = lockedAt(program, firstFixed, { archives, absent });
    problems.push(...under(name, verdict(step, rows)));
  };
  judged('the Rust snapshot absent from the cache', { absent: ['rust'] }, (step, rows) => notBlockedNaming(step, rows.rust.path));
  judged('the npm snapshot absent from the cache', { absent: ['npm'] }, (step, rows) => notBlockedNaming(step, rows.npm.path));
  judged('a Rust snapshot committed 15 days before the run', { rustCommitted: fifteenDays }, (step, rows) => notBlockedNaming(step, rows.rust.path, isoDays(fifteenDays)));
  judged('an npm snapshot committed 15 days before the run', { npmCommitted: fifteenDays }, (step, rows) => notBlockedNaming(step, rows.npm.path, isoDays(fifteenDays)));
  judged('snapshots committed 14 days before the run', { rustCommitted: fourteenDays, npmCommitted: fourteenDays }, notRunning);
  return problems;
}

export const shown = (problems) => problems.map(({ case: name, problem }) => `${name}: ${problem}`).join('\n\n');
