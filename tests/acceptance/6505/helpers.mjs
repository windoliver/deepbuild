import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const ISSUE = 9505;
const SUITE = `tests/acceptance/${ISSUE}`;
const TEST_FILE = `${SUITE}/shop.test.mjs`;
export const PLACES = ['temporary copy', 'bay'];
export const PACKAGES = ['a', 'b'];

const wrongProgram = (name, path, right, wrong) => ({ name, path, right, wrong });
export const EDITS_A = wrongProgram('total-ignores-count', 'packages/a/src/index.mjs', '  for (const item of items) sum += item.cents * item.count;', '  for (const item of items) sum += item.cents;');
export const EDITS_UNREAD_FILE = wrongProgram('limit-raised', 'notes/limit.mjs', 'export const limit = 3;', 'export const limit = 4;');
const EDITS_BUILD_SCRIPT = wrongProgram('footer-says-stop', 'tools/build.mjs', `const footer = 'export const footer = "end";';`, `const footer = 'export const footer = "stop";';`);
const EDITS_IMPORTED_FILE = wrongProgram('banner-says-stop', 'tools/banner.mjs', `export const banner = 'export const banner = "start";';`, `export const banner = 'export const banner = "stop";';`);
const EDITS_EXTENDED_CONFIG = wrongProgram('target-is-es5', 'tsconfig.base.json', '    "target": "es2022"', '    "target": "es5"');
export const EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS = wrongProgram('unit-is-euros', 'tools/unit.txt', 'cents', 'euros');
export const READ_BY_BUILDS = [EDITS_BUILD_SCRIPT, EDITS_IMPORTED_FILE, EDITS_EXTENDED_CONFIG];
const WRONG_PROGRAMS = [EDITS_A, EDITS_UNREAD_FILE, ...READ_BY_BUILDS, EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS];

const criterion = (text) => ({ text, tag: `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}` });
const COUNTED = criterion('A total counts every item as many times as its count');
const LIMITED = criterion('The limit is three');
const ENDED = criterion('A build ends each package with its footer');
const STARTED = criterion('A build starts each package with its banner');
const TARGETED = criterion('The packages target es2022');
const UNITS = criterion('Labels are in cents');
const CRITERIA = [COUNTED, LIMITED, ENDED, STARTED, TARGETED, UNITS];

const fixtureTest = ({ tag }, title, body, program) => {
  const name = `${tag} ${title}`;
  return { name, body, program, line: `PASS before: ${TEST_FILE} › ${name}: failed on ${program.name} at its assertion` };
};
export const READS_A = fixtureTest(COUNTED, 'two at 100 total 200', 'assert.equal(total([{ cents: 100, count: 2 }]), 200);', EDITS_A);
export const FIXTURE_TESTS = [
  READS_A,
  fixtureTest(LIMITED, 'the limit is 3', 'assert.equal(limit, 3);', EDITS_UNREAD_FILE),
  fixtureTest(ENDED, 'the built footer says end', "assert.equal(footer, 'end');", EDITS_BUILD_SCRIPT),
  fixtureTest(STARTED, 'the built banner says start', "assert.equal(banner, 'start');", EDITS_IMPORTED_FILE),
  fixtureTest(TARGETED, 'the base config targets es2022', "assert.equal(held('tsconfig.base.json').compilerOptions.target, 'es2022');", EDITS_EXTENDED_CONFIG),
  fixtureTest(UNITS, 'the built unit is cents', "assert.equal(unit, 'cents');", EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS),
];

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const lines = (...list) => `${list.join('\n')}\n`;

const testFileThatRecordsWhatItReads = (log) => `import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { banner, footer, total } from '../../../packages/a/dist/index.mjs';
import { unit } from '../../../packages/b/dist/index.mjs';
import { limit } from '../../../notes/limit.mjs';

const at = (path) => new URL('../../../' + path, import.meta.url);
const held = (path) => JSON.parse(readFileSync(at(path), 'utf8'));
const laid = ${JSON.stringify(WRONG_PROGRAMS.map(({ name, path, wrong }) => [name, path, wrong]))}.filter(([, path, wrong]) => readFileSync(at(path), 'utf8').split('\\n').includes(wrong)).map(([name]) => name);
const stamps = Object.fromEntries(${JSON.stringify(PACKAGES)}.map((name) => [name, readFileSync(at('packages/' + name + '/dist/stamp.json'), 'utf8')]));
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ change: existsSync(at('CHANGELOG.md')), wrong: laid, stamps }) + '\\n');
${FIXTURE_TESTS.map(({ name, body }) => `\ntest(${JSON.stringify(name)}, () => {\n  ${body}\n});\n`).join('')}`;

const buildScript = lines(
  "import { randomUUID } from 'node:crypto';",
  "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  "import { banner } from './banner.mjs';",
  '',
  EDITS_BUILD_SCRIPT.right,
  "mkdirSync('dist', { recursive: true });",
  "writeFileSync('dist/index.mjs', [banner, readFileSync('src/index.mjs', 'utf8'), footer, ''].join('\\n'));",
  "writeFileSync('dist/stamp.json', JSON.stringify(randomUUID()));",
);

const scriptThatReadsAComputedPath = lines(
  "import { appendFileSync, readFileSync } from 'node:fs';",
  '',
  "const { label } = JSON.parse(readFileSync('package.json', 'utf8'));",
  "const text = readFileSync(new URL(`./${label}.txt`, import.meta.url), 'utf8').trim();",
  "appendFileSync('dist/index.mjs', `export const ${label} = ${JSON.stringify(text)};\\n`);",
);

const manifest = (name, build, extra = {}) => json({ name, version: '1.0.0', type: 'module', ...extra, scripts: { build } });

const workspaceOfTwoPackages = () => ({
  '.gitignore': 'node_modules\ndist\n.claude\n',
  'package.json': json({ name: 'shop', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': json({
    name: 'shop', version: '1.0.0', lockfileVersion: 3, requires: true,
    packages: {
      '': { name: 'shop', version: '1.0.0', workspaces: ['packages/*'] },
      ...Object.fromEntries(PACKAGES.map((name) => [`node_modules/${name}`, { resolved: `packages/${name}`, link: true }])),
      ...Object.fromEntries(PACKAGES.map((name) => [`packages/${name}`, { version: '1.0.0' }])),
    },
  }),
  'tsconfig.base.json': json({ compilerOptions: { target: 'es2022' } }),
  [EDITS_BUILD_SCRIPT.path]: buildScript,
  [EDITS_IMPORTED_FILE.path]: lines(EDITS_IMPORTED_FILE.right),
  'tools/label.mjs': scriptThatReadsAComputedPath,
  [EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS.path]: lines(EDITS_WHAT_AN_UNFOLLOWED_SCRIPT_READS.right),
  [EDITS_UNREAD_FILE.path]: lines(EDITS_UNREAD_FILE.right),
  'packages/a/package.json': manifest('a', 'node ../../tools/build.mjs'),
  'packages/a/tsconfig.json': json({ extends: '../../tsconfig.base.json' }),
  [EDITS_A.path]: lines('export function total(items) {', '  let sum = 0;', EDITS_A.right, '  return sum;', '}'),
  'packages/b/package.json': manifest('b', 'node ../../tools/build.mjs && node ../../tools/label.mjs', { label: 'unit' }),
  'packages/b/tsconfig.json': json({ extends: '../../tsconfig.base.json' }),
  'packages/b/src/index.mjs': lines("export const kind = 'label';"),
});

const testsAndWrongPrograms = (log) => ({
  'CHANGELOG.md': '# Changes\n\n- Tests for the shop.\n',
  [TEST_FILE]: testFileThatRecordsWhatItReads(log),
  [`${SUITE}/twins.json`]: json(Object.fromEntries(FIXTURE_TESTS.map(({ name, program }) => [name.split(' ')[0], [program.name]]))),
  ...Object.fromEntries(WRONG_PROGRAMS.map(({ name, path, right, wrong }) => [`${SUITE}/twins/${name}/lines.json`, json({ [path]: [{ find: [right], wrong: [wrong] }] })])),
});

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000 });

function worktreeOfFixtureRepository(home, log, place) {
  const main = join(home, 'deepbuild'), worktree = join(main, '.claude/worktrees/w');
  mkdirSync(main, { recursive: true });
  if (place === 'bay') {
    cpSync(join(CHECKOUT, 'scripts'), join(main, 'scripts'), { recursive: true });
    symlinkSync(join(CHECKOUT, 'node_modules'), join(main, 'node_modules'));
  }
  write(main, workspaceOfTwoPackages());
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'Open the shop');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(main, 'worktree', 'add', '-q', '-b', 'change', worktree);
  write(worktree, testsAndWrongPrograms(log));
  git(worktree, 'add', '-A');
  git(worktree, 'commit', '-qm', `Test the shop\n\nPart of #${ISSUE}`);
  return worktree;
}

function cleanEnvironment(home) {
  const leftOut = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR'];
  const kept = Object.entries(process.env).filter(([name]) => !leftOut.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const quoted = (text) => String(text).replace(/^/gm, '| ');
const jsonLines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

function runBeforeLane(t, place) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6505-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, issues, reports, log] = ['home', 'issues', 'reports', 'sides.jsonl'].map((name) => join(box, name));
  for (const folder of [home, reports]) mkdirSync(folder);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n${CRITERIA.map(({ text }) => `- [ ] ${text}\n`).join('')}` });
  const cwd = worktreeOfFixtureRepository(home, log, place);
  const proof = join(place === 'bay' ? cwd : CHECKOUT, 'scripts/proof.mjs');
  const run = spawnSync(process.execPath, [proof, 'before'], {
    cwd, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues, DEEP_PROOF_REPORTS: reports }, encoding: 'utf8', timeout: 540_000, maxBuffer: 1 << 26,
  });
  const printed = String(run.stdout).split('\n');
  const kept = printed.filter((line) => line.startsWith('REPORT ')).map((line) => JSON.parse(line.slice('REPORT '.length)));
  return {
    place,
    stateLines: printed.filter((line) => /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/.test(line)),
    sides: jsonLines(log),
    outcomes: new Map(kept.map(({ side, file }) => [side, new Map(jsonLines(join(reports, file)).filter(({ type }) => type === 'pass' || type === 'fail').map(({ name, type }) => [name, type]))])),
    shown: `${place}: exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}

const finished = new Map();
export function beforeLaneIn(t, place) {
  if (!finished.has(place)) finished.set(place, runBeforeLane(t, place));
  return finished.get(place);
}

export function packagesBuiltFor(result, { name }) {
  const change = result.sides.findLast((side) => side.change && !side.wrong.length);
  const seen = result.sides.find((side) => side.wrong.includes(name));
  if (!change || !seen) return [`no test ran on ${change ? name : 'the change'}`];
  return PACKAGES.filter((folder) => seen.stamps[folder] !== change.stamps[folder]);
}

export const outcomeOn = (result, program, { name }) => result.outcomes.get(`twin:${program.name}`)?.get(name) ?? 'not run';

const isFile = (path) => existsSync(join(CHECKOUT, path)) && statSync(join(CHECKOUT, path)).isFile();
const relativeImports = (text) => [...text.matchAll(/^\s*(?:import|export)\s+(?:[^'"]*?\sfrom\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)].map(([, spec]) => spec);

export function filesNamedImportedOrExtendedByPackageBuilds() {
  const found = new Set();
  const follow = (path) => {
    if (found.has(path) || !isFile(path)) return;
    found.add(path);
    if (/\.[cm]?js$/.test(path)) for (const spec of relativeImports(readFileSync(join(CHECKOUT, path), 'utf8'))) follow(posix.join(posix.dirname(path), spec));
  };
  const extend = (config) => {
    if (!isFile(config)) return;
    found.add(config);
    for (const parent of [JSON.parse(readFileSync(join(CHECKOUT, config), 'utf8')).extends ?? []].flat()) if (parent.startsWith('.')) extend(posix.join(posix.dirname(config), parent));
  };
  for (const folder of readdirSync(join(CHECKOUT, 'packages'))) {
    if (!isFile(`packages/${folder}/package.json`)) continue;
    const { build = '' } = JSON.parse(readFileSync(join(CHECKOUT, 'packages', folder, 'package.json'), 'utf8')).scripts ?? {};
    for (const word of build.split(/\s+/).filter(Boolean)) follow(posix.join('packages', folder, word));
    for (const parent of [isFile(`packages/${folder}/tsconfig.json`) ? JSON.parse(readFileSync(join(CHECKOUT, 'packages', folder, 'tsconfig.json'), 'utf8')).extends ?? [] : []].flat()) if (parent.startsWith('.')) extend(posix.join('packages', folder, parent));
  }
  return [...found].filter((path) => !path.startsWith('packages/'));
}

const filesUnder = (folder) => readdirSync(join(CHECKOUT, folder), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]));

function linesJsonPaths(file) {
  try {
    return Object.keys(JSON.parse(readFileSync(join(CHECKOUT, file), 'utf8')));
  } catch {
    return [];
  }
}

export function wrongProgramsOfTheTree() {
  const suites = readdirSync(join(CHECKOUT, 'tests/acceptance')).filter((suite) => existsSync(join(CHECKOUT, 'tests/acceptance', suite, 'twins')) && statSync(join(CHECKOUT, 'tests/acceptance', suite, 'twins')).isDirectory());
  return suites.flatMap((suite) => readdirSync(join(CHECKOUT, 'tests/acceptance', suite, 'twins'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => {
    const folder = `tests/acceptance/${suite}/twins/${name}`;
    const own = filesUnder(folder);
    const paths = [...own.filter((path) => path !== `${folder}/lines.json`).map((path) => path.slice(folder.length + 1)), ...(own.includes(`${folder}/lines.json`) ? linesJsonPaths(`${folder}/lines.json`) : [])];
    return { folder, paths };
  }));
}
