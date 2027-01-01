import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const ISSUE = 9499;
const SUITE = `tests/acceptance/${ISSUE}`;
const TEST_FILE = `${SUITE}/garden.test.mjs`;

const wrongProgram = (name, path, right, wrong) => ({ name, path, right, wrong });
const EDITS_A = wrongProgram('a-says-pear', 'packages/a/src/index.mjs', "export const fruit = 'apple';", "export const fruit = 'pear';");
const EDITS_ONLY_C = wrongProgram('c-counts-four', 'packages/c/src/index.mjs', 'export const count = 3;', 'export const count = 4;');
const EDITS_OUTSIDE_PACKAGES = wrongProgram('season-is-winter', 'notes/season.mjs', "export const season = 'summer';", "export const season = 'winter';");
const EDITS_A_MANIFEST = wrongProgram('a-colour-is-green', 'packages/a/package.json', '  "colour": "red",', '  "colour": "green",');
const EDITS_LOCK = wrongProgram('lock-licenses-c', 'package-lock.json', '      "version": "1.0.0",', '      "version": "1.0.0", "license": "MIT",');
const WRONG_PROGRAMS = [EDITS_A, EDITS_ONLY_C, EDITS_OUTSIDE_PACKAGES, EDITS_A_MANIFEST, EDITS_LOCK];

const criterion = (text) => ({ text, tag: `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}` });
const fixtureTest = (text, title, body, program) => {
  const { tag } = criterion(text);
  const name = `${tag} ${title}`;
  return { text, name, body, program };
};

export const FIXTURE_TESTS = [
  fixtureTest('b names the fruit a builds', "b's build says big apple", "assert.equal(phrase, 'big apple');", EDITS_A),
  fixtureTest('c counts three', "c's build counts 3", 'assert.equal(count, 3);', EDITS_ONLY_C),
  fixtureTest('The season is summer', 'the season is summer', "assert.equal(season, 'summer');", EDITS_OUTSIDE_PACKAGES),
  fixtureTest("a's colour is red", "a's build says red", "assert.equal(colour, 'red');", EDITS_A_MANIFEST),
  fixtureTest('The lock names no licence', 'the lock names no licence for c', "assert.equal(JSON.parse(readFileSync(new URL('../../../package-lock.json', import.meta.url), 'utf8')).packages['packages/c'].license, undefined);", EDITS_LOCK),
];

export const lineEveryWorkspaceBuildGives = ({ name, program }) => `PASS before: ${TEST_FILE} › ${name}: failed on ${program.name} at its assertion`;
export const linesNaming = (stateLines, { name }) => stateLines.filter((line) => line.includes(` › ${name}: `));

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const lines = (...list) => `${list.join('\n')}\n`;

const testFile = () => lines(
  "import assert from 'node:assert/strict';",
  "import { readFileSync } from 'node:fs';",
  "import test from 'node:test';",
  "import { colour } from '../../../packages/a/dist/index.mjs';",
  "import { phrase } from '../../../packages/b/dist/index.mjs';",
  "import { count } from '../../../packages/c/dist/index.mjs';",
  "import { season } from '../../../notes/season.mjs';",
  ...FIXTURE_TESTS.map(({ name, body }) => `\ntest(${JSON.stringify(name)}, () => {\n  ${body}\n});`),
);

const stampsItsBuild = "writeFileSync('dist/built.json', JSON.stringify(randomUUID()));";
const buildOfA = lines(
  "import { randomUUID } from 'node:crypto';",
  "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  '',
  "const { colour } = JSON.parse(readFileSync('package.json', 'utf8'));",
  "mkdirSync('dist', { recursive: true });",
  "writeFileSync('dist/index.mjs', readFileSync('src/index.mjs', 'utf8') + `export const colour = ${JSON.stringify(colour)};\\n`);",
  stampsItsBuild,
);
const buildOfB = lines(
  "import { randomUUID } from 'node:crypto';",
  "import { mkdirSync, writeFileSync } from 'node:fs';",
  "import { fruit } from '../a/dist/index.mjs';",
  '',
  "mkdirSync('dist', { recursive: true });",
  "writeFileSync('dist/index.mjs', `export const phrase = ${JSON.stringify(`big ${fruit}`)};\\n`);",
  stampsItsBuild,
);
const buildOfC = lines(
  "import { randomUUID } from 'node:crypto';",
  "import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';",
  '',
  "mkdirSync('dist', { recursive: true });",
  "copyFileSync('src/index.mjs', 'dist/index.mjs');",
  stampsItsBuild,
);

const manifest = (name, extra = {}) => json({ name, version: '1.0.0', type: 'module', ...extra, scripts: { build: 'node build.mjs' } });

const workspace = () => ({
  '.gitignore': 'node_modules\ndist\n.claude\n',
  'package.json': json({ name: 'garden', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': lines(
    '{',
    '  "name": "garden",',
    '  "version": "1.0.0",',
    '  "lockfileVersion": 3,',
    '  "requires": true,',
    '  "packages": {',
    '    "": { "name": "garden", "version": "1.0.0", "workspaces": ["packages/*"] },',
    '    "node_modules/a": { "resolved": "packages/a", "link": true },',
    '    "node_modules/b": { "resolved": "packages/b", "link": true },',
    '    "node_modules/c": { "resolved": "packages/c", "link": true },',
    '    "packages/a": { "version": "1.0.0" },',
    '    "packages/b": { "version": "1.0.0", "dependencies": { "a": "1.0.0" } },',
    '    "packages/c": {',
    EDITS_LOCK.right,
    '      "name": "c"',
    '    }',
    '  }',
    '}',
  ),
  [EDITS_OUTSIDE_PACKAGES.path]: lines(EDITS_OUTSIDE_PACKAGES.right),
  [EDITS_A_MANIFEST.path]: lines('{', '  "name": "a",', '  "version": "1.0.0",', '  "type": "module",', EDITS_A_MANIFEST.right, '  "scripts": { "build": "node build.mjs" }', '}'),
  'packages/a/build.mjs': buildOfA,
  [EDITS_A.path]: lines(EDITS_A.right),
  'packages/b/package.json': manifest('b', { dependencies: { a: '1.0.0' } }),
  'packages/b/build.mjs': buildOfB,
  'packages/b/src/index.mjs': lines("export const kind = 'phrase';"),
  'packages/c/package.json': manifest('c'),
  'packages/c/build.mjs': buildOfC,
  [EDITS_ONLY_C.path]: lines(EDITS_ONLY_C.right),
});

const testsAndWrongPrograms = () => ({
  'CHANGELOG.md': '# Changes\n\n- Tests for the garden.\n',
  [TEST_FILE]: testFile(),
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

function changeOfFixtureRepository(home) {
  const main = join(home, 'garden'), worktree = join(main, '.claude/worktrees/w');
  write(main, workspace());
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'Plant the garden');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(main, 'worktree', 'add', '-q', '-b', 'change', worktree);
  write(worktree, testsAndWrongPrograms());
  git(worktree, 'add', '-A');
  git(worktree, 'commit', '-qm', `Test the garden\n\nPart of #${ISSUE}`);
  return worktree;
}

function cleanEnvironment(home) {
  const leftOut = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR'];
  const kept = Object.entries(process.env).filter(([name]) => !leftOut.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const quoted = (text) => String(text).replace(/^/gm, '| ');

export function beforeLaneOnFixture(t) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6499-redraft-a-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, issues] = ['home', 'issues'].map((name) => join(box, name));
  mkdirSync(home);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n${FIXTURE_TESTS.map(({ text }) => `- [ ] ${text}\n`).join('')}` });
  const cwd = changeOfFixtureRepository(home);
  const run = spawnSync(process.execPath, [join(CHECKOUT, 'scripts/proof.mjs'), 'before'], {
    cwd, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues }, encoding: 'utf8', timeout: 900_000, maxBuffer: 1 << 26,
  });
  return {
    stateLines: String(run.stdout).split('\n').filter((line) => /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/.test(line)),
    shown: `exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}
