import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const ISSUE = 9499;
const SUITE = `tests/acceptance/${ISSUE}`;
const TEST_FILE = `${SUITE}/shelf.test.mjs`;
const PACKAGES = ['a', 'b', 'c'];
export const PLACES = ['temporary copy', 'bay'];

const wrongProgram = (name, path, right, wrong) => ({ name, path, right, wrong });
const EDITS_A = wrongProgram('price-of-a-raised', 'packages/a/src/index.mjs', 'export const price = 100;', 'export const price = 150;');
const EDITS_ONLY_C = wrongProgram('colour-of-c-red', 'packages/c/src/index.mjs', "export const colour = 'green';", "export const colour = 'red';");
const EDITS_OUTSIDE_PACKAGES = wrongProgram('footer-says-stop', 'tools/build.mjs', `const footer = 'end';`, `const footer = 'stop';`);
const EDITS_MANIFEST = wrongProgram('shade-of-c-dark', 'packages/c/package.json', '  "shade": "light",', '  "shade": "dark",');
const EDITS_LOCK = wrongProgram('lock-requires-nothing', 'package-lock.json', '  "requires": true,', '  "requires": false,');
const WRONG_PROGRAMS = [EDITS_A, EDITS_ONLY_C, EDITS_OUTSIDE_PACKAGES, EDITS_MANIFEST, EDITS_LOCK];

const criterion = (text) => ({ text, tag: `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}` });

const fixtureTest = (text, title, body, program) => {
  const name = `${criterion(text).tag} ${title}`;
  return { text, name, body, program, line: `PASS before: ${TEST_FILE} › ${name}: failed on ${program.name} at its assertion` };
};

export const FIXTURE_TESTS = [
  fixtureTest('The price of a is 100', "a's built price is 100", 'assert.equal(a.price, 100);', EDITS_A),
  fixtureTest('b carries the price of a', "b's built copy of a's price is 100", 'assert.equal(b.carried, 100);', EDITS_A),
  fixtureTest('c is green', "c's built colour is green", "assert.equal(c.colour, 'green');", EDITS_ONLY_C),
  fixtureTest('Every build ends with its footer', "c's built footer is end", "assert.equal(c.footer, 'end');", EDITS_OUTSIDE_PACKAGES),
  fixtureTest('c is a light shade', "c's built shade is light", "assert.equal(c.shade, 'light');", EDITS_MANIFEST),
  fixtureTest('The lock requires its packages', 'the lock says it requires its packages', "assert.equal(JSON.parse(readFileSync(new URL('../../../package-lock.json', import.meta.url), 'utf8')).requires, true);", EDITS_LOCK),
];

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const lines = (...list) => `${list.join('\n')}\n`;

const buildScript = lines(
  "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  '',
  EDITS_OUTSIDE_PACKAGES.right,
  "const { shade = null } = JSON.parse(readFileSync('package.json', 'utf8'));",
  "mkdirSync('dist', { recursive: true });",
  "writeFileSync('dist/index.mjs', [readFileSync('src/index.mjs', 'utf8'), `export const footer = ${JSON.stringify(footer)};`, `export const shade = ${JSON.stringify(shade)};`, ''].join('\\n'));",
);

const carryScript = lines(
  "import { appendFileSync, readFileSync } from 'node:fs';",
  '',
  "const [, price] = /price = (\\d+)/.exec(readFileSync('../a/dist/index.mjs', 'utf8'));",
  'appendFileSync(\'dist/index.mjs\', `export const carried = ${price};\\n`);',
);

const manifest = (name, build, extra = {}) => json({ name, version: '1.0.0', type: 'module', ...extra, scripts: { build } });

const workspaceOfThreePackages = () => ({
  '.gitignore': 'node_modules\ndist\n.claude\n',
  'package.json': json({ name: 'shelf', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': json({
    name: 'shelf', version: '1.0.0', lockfileVersion: 3, requires: true,
    packages: {
      '': { name: 'shelf', version: '1.0.0', workspaces: ['packages/*'] },
      ...Object.fromEntries(PACKAGES.map((name) => [`node_modules/${name}`, { resolved: `packages/${name}`, link: true }])),
      'packages/a': { version: '1.0.0' },
      'packages/b': { version: '1.0.0', dependencies: { a: '1.0.0' } },
      'packages/c': { version: '1.0.0' },
    },
  }),
  [EDITS_OUTSIDE_PACKAGES.path]: buildScript,
  'tools/carry.mjs': carryScript,
  'packages/a/package.json': manifest('a', 'node ../../tools/build.mjs'),
  [EDITS_A.path]: lines(EDITS_A.right),
  'packages/b/package.json': manifest('b', 'node ../../tools/build.mjs && node ../../tools/carry.mjs', { dependencies: { a: '1.0.0' } }),
  'packages/b/src/index.mjs': lines("export const kind = 'carrier';"),
  [EDITS_MANIFEST.path]: manifest('c', 'node ../../tools/build.mjs', { shade: 'light' }),
  [EDITS_ONLY_C.path]: lines(EDITS_ONLY_C.right),
});

const testFile = () => `import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as a from '../../../packages/a/dist/index.mjs';
import * as b from '../../../packages/b/dist/index.mjs';
import * as c from '../../../packages/c/dist/index.mjs';
${FIXTURE_TESTS.map(({ name, body }) => `\ntest(${JSON.stringify(name)}, () => {\n  ${body}\n});\n`).join('')}`;

const testsAndWrongPrograms = () => ({
  'CHANGELOG.md': '# Changes\n\n- Tests for the shelf.\n',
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

function worktreeOfFixtureRepository(home, place) {
  const main = join(home, 'deepbuild'), worktree = join(main, '.claude/worktrees/w');
  mkdirSync(main, { recursive: true });
  if (place === 'bay') {
    cpSync(join(CHECKOUT, 'scripts'), join(main, 'scripts'), { recursive: true });
    symlinkSync(join(CHECKOUT, 'node_modules'), join(main, 'node_modules'));
  }
  write(main, workspaceOfThreePackages());
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'add', '-A');
  git(main, 'commit', '-qm', 'Stock the shelf');
  git(main, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(main, 'worktree', 'add', '-q', '-b', 'change', worktree);
  write(worktree, testsAndWrongPrograms());
  git(worktree, 'add', '-A');
  git(worktree, 'commit', '-qm', `Test the shelf\n\nPart of #${ISSUE}`);
  return worktree;
}

function cleanEnvironment(home) {
  const leftOut = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR', 'CARGO_BUILD_TARGET_DIR'];
  const kept = Object.entries(process.env).filter(([name]) => !leftOut.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const quoted = (text) => String(text).replace(/^/gm, '| ');

export function stateLinesOfTheBeforeLaneIn(t, place) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6499-b-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, issues] = ['home', 'issues'].map((name) => join(box, name));
  mkdirSync(home);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n${FIXTURE_TESTS.map(({ text }) => `- [ ] ${text}\n`).join('')}` });
  const cwd = worktreeOfFixtureRepository(home, place);
  const proof = join(place === 'bay' ? cwd : CHECKOUT, 'scripts/proof.mjs');
  const run = spawnSync(process.execPath, [proof, 'before'], { cwd, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues }, encoding: 'utf8', timeout: 540_000, maxBuffer: 1 << 26 });
  return {
    lines: String(run.stdout).split('\n').filter((line) => /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/.test(line)),
    shown: `${place}: exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}
