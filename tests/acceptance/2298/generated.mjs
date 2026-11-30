import fc from 'fast-check';
import { buildWorkspace, namesPackage, namesWord, readLicenses, shownLines, thirteenAllowed } from './helpers.mjs';
import { missingSurfaces, stepOver } from './judges.mjs';
import { daysBeforeNow, snapshotArchives } from './snapshot.mjs';

const generatedSeed = 2298;

const refused = ['GPL-3.0-only', 'GPL-2.0-or-later', 'AGPL-3.0-only', 'LGPL-2.1-only', 'MPL-2.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'MIT-0', 'BSD-3-Clause-Clear', 'GPL-2.0-only WITH Classpath-exception-2.0'];
const anySide = (sides) => sides.some(({ satisfied }) => satisfied);
const everySide = (sides) => sides.every(({ satisfied }) => satisfied);
const oneLicense = fc.oneof(
  fc.constantFrom(...thirteenAllowed).map((text) => ({ text, satisfied: true })),
  fc.constantFrom(...refused).map((text) => ({ text, satisfied: false })),
);
const oneWithoutException = oneLicense.filter(({ text }) => !text.includes(' WITH '));
const joined = (side, word, verdict) => fc.array(side, { minLength: 2, maxLength: 4 }).map((sides) => ({ text: sides.map(({ text }) => text).join(word), satisfied: verdict(sides) }));
const inParentheses = (expression) => expression.map(({ text, satisfied }) => ({ text: `(${text})`, satisfied }));
const eitherOf = joined(oneLicense, ' OR ', anySide);
const everyOf = joined(oneLicense, ' AND ', everySide);
const slashed = fc.constantFrom('/', ' / ').chain((slash) => joined(oneWithoutException, slash, anySide));
const generatedExpression = fc.oneof(
  oneLicense,
  eitherOf,
  everyOf,
  slashed,
  inParentheses(eitherOf),
  joined(fc.oneof(oneLicense, inParentheses(eitherOf)), ' AND ', everySide),
  joined(fc.oneof(oneLicense, inParentheses(everyOf)), ' OR ', anySide),
);

const numbered = (index) => String(index).padStart(2, '0');
const shortestFirst = (problems, size) => [...problems].sort((left, right) => size(left) - size(right)).map(({ problem }) => problem);

export function judgeGeneratedExpressions(program, { seed = generatedSeed, count = 48 } = {}) {
  const crates = fc.sample(generatedExpression, { seed, numRuns: count }).map((expression, index) => ({ name: `da2298-e${numbered(index)}`, version: '1.0.0', ...expression }));
  const workspace = buildWorkspace(program, {
    registry: crates.map(({ name, version, text }) => ({ name, version, license: text })),
    app: { normal: Object.fromEntries(crates.map(({ name, version }) => [name, version])) },
  });
  const reading = readLicenses(program, workspace);
  if (!reading.lines.all.length) return [`seed ${seed}: ${shownLines(reading, 'licenses')}`];
  const problems = crates.flatMap(({ name, version, text, satisfied }) => {
    const failing = reading.lines.fail.filter((line) => namesPackage(line, name, version));
    if (satisfied && failing.length) return [{ text, problem: `seed ${seed}: ${text} can be satisfied, and the reading fails it: ${failing[0]}` }];
    if (!satisfied && !failing.some((line) => line.includes(text))) return [{ text, problem: `seed ${seed}: ${text} can't be satisfied, and no FAIL licenses line names ${name} ${version} with it` }];
    return [];
  });
  return shortestFirst(problems, ({ text }) => text.length);
}

const versionPart = fc.constantFrom(0, 1, 2, 9, 10, 11, 20, 99, 100);
const generatedVersion = fc.tuple(versionPart, versionPart, versionPart);
const generatedPair = fc.oneof(fc.tuple(generatedVersion, generatedVersion), generatedVersion.map((version) => [version, version]));
const ghsaLetters = '23456789cfghjmpqrvwx';
const ghsaWord = (index) => [3, 2, 1, 0].map((place) => ghsaLetters[Math.floor(index / ghsaLetters.length ** place) % ghsaLetters.length]).join('');
const numericallyBelow = (left, right) => {
  const differs = [0, 1, 2].find((index) => left[index] !== right[index]);
  return differs !== undefined && left[differs] < right[differs];
};

export function judgeGeneratedVersions(program, { seed = generatedSeed, count = 24 } = {}) {
  const missing = missingSurfaces(program);
  if (missing.length) return missing;
  const pairs = fc.sample(generatedPair, { seed, numRuns: count }).map(([locked, fixed], index) => ({
    locked: locked.join('.'),
    fixed: fixed.join('.'),
    affected: numericallyBelow(locked, fixed),
    crate: { name: `da2298-v${numbered(index)}`, advisory: `RUSTSEC-2026-${9700 + index}` },
    installed: { name: `da2298-v${numbered(index)}-package`, advisory: `GHSA-2298-pqrv-${ghsaWord(index)}` },
  }));
  const archives = snapshotArchives({
    crateAdvisories: pairs.map(({ crate, fixed }) => ({ id: crate.advisory, crate: crate.name, fixed })),
    npmAdvisories: pairs.map(({ installed, fixed }) => ({ id: installed.advisory, name: installed.name, fixed })),
    rustCommitted: daysBeforeNow(1),
    npmCommitted: daysBeforeNow(1),
  });
  const { step } = stepOver(program, {
    crates: pairs.map(({ crate, locked }) => ({ name: crate.name, version: locked })),
    packages: pairs.map(({ installed, locked }) => ({ name: installed.name, version: locked })),
    archives,
  });
  if (!step.lines.all.length) return [`seed ${seed}: ${shownLines(step, 'advisories')}`];
  const problems = pairs.flatMap(({ locked, fixed, affected, crate, installed }) => [crate, installed].flatMap(({ name, advisory }) => {
    const failing = step.lines.fail.filter((line) => namesPackage(line, name, locked));
    if (!affected && failing.length) return [{ locked, fixed, problem: `seed ${seed}: ${locked} is not below ${fixed}, and the step fails ${name}: ${failing[0]}` }];
    if (affected && !failing.some((line) => namesWord(line, advisory) && namesWord(line, fixed))) return [{ locked, fixed, problem: `seed ${seed}: ${locked} is below ${fixed}, and no FAIL advisories line names ${name} ${locked}, ${advisory} and ${fixed}` }];
    return [];
  }));
  return shortestFirst(problems, ({ locked, fixed }) => locked.length + fixed.length);
}
