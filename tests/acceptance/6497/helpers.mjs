import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROOF = fileURLToPath(new URL('../../../scripts/proof.mjs', import.meta.url));
const suite = (issue, criterion) => ({ issue, criterion, tag: `#${issue}.${createHash('sha256').update(criterion).digest('hex').slice(0, 8)}` });
export const A = suite(9497, 'The answer reads 42');
export const B = suite(9498, 'The shared tool reads 42');
const IN_A = `tests/acceptance/${A.issue}`;
const A_HELPER = `${IN_A}/helpers.mjs`;
export const B_FILE = `tests/acceptance/${B.issue}/shared-tool.test.mjs`;

const form = (name, file, imports, title, test) => ({ name, file: `${IN_A}/${file}`, imports, title, test });
export const NAMED_FORMS = [
  form('a named import', 'named.test.mjs', "import { TAG } from './helpers.mjs';", '`${TAG} a named import reads 42`', `${A.tag} a named import reads 42`),
  form('a renamed import (as)', 'renamed.test.mjs', "import { TAG as CRITERION } from './helpers.mjs';", '`${CRITERION} a renamed import reads 42`', `${A.tag} a renamed import reads 42`),
  form('a helper that re-exports the constant from another file', 're-exported.test.mjs', "import { TAG } from './re-export.mjs';", '`${TAG} a re-exported constant reads 42`', `${A.tag} a re-exported constant reads 42`),
  form('a constant of the helper built from the tag constant', 'derived.test.mjs', "import { DERIVED } from './helpers.mjs';", 'DERIVED', `${A.tag} a constant built from the tag reads 42`),
];
export const UNRESOLVED_FORMS = [
  form('a namespace import', 'namespace.test.mjs', "import * as helpers from './helpers.mjs';", '`${helpers.TAG} a namespace import reads 42`', `${A.tag} a namespace import reads 42`),
  form('an export *', 'export-star.test.mjs', "import { TAG } from './export-star.mjs';", '`${TAG} an export star reads 42`', `${A.tag} an export star reads 42`),
  form('a dynamic import()', 'dynamic.test.mjs', "const { TAG } = await import('./helpers.mjs');", '`${TAG} a dynamic import reads 42`', `${A.tag} a dynamic import reads 42`),
  form('a require', 'require.test.mjs', "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nconst { TAG } = require('./tags.cjs');", '`${TAG} a require reads 42`', `${A.tag} a require reads 42`),
];
export const B_TEST = `${B.tag} the shared tool reads 42`;

const LEFT_OUT = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR'];

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

function cleanEnvironment(home) {
  const kept = Object.entries(process.env).filter(([name]) => !LEFT_OUT.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const testFile = ({ imports, title }) => `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { answer } from '../../../src/answer.mjs';\n${imports}\n\ntest(${title}, () => {\n  assert.equal(answer(), 42);\n});\n`;

const suitesSharingOneHelper = () => ({
  'src/answer.mjs': 'export const answer = () => 42;\n',
  [A_HELPER]: `import { answer } from '../../../src/answer.mjs';\n\nexport const TAG = '${A.tag}';\nexport const DERIVED = \`\${TAG} a constant built from the tag reads 42\`;\nexport const readAnswer = () => answer();\n`,
  [`${IN_A}/re-export.mjs`]: "export { TAG } from './helpers.mjs';\n",
  [`${IN_A}/export-star.mjs`]: "export * from './helpers.mjs';\n",
  [`${IN_A}/tags.cjs`]: `exports.TAG = '${A.tag}';\n`,
  ...Object.fromEntries([...NAMED_FORMS, ...UNRESOLVED_FORMS].map((each) => [each.file, testFile(each)])),
  [B_FILE]: `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { readAnswer } from '../${A.issue}/helpers.mjs';\n\ntest(${JSON.stringify(B_TEST)}, () => {\n  assert.equal(readAnswer(), 42);\n});\n`,
});

function commitBaseThenChange(cwd, issue, change) {
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000 });
  write(cwd, { 'src/answer.mjs': 'export const answer = () => 41;\n' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'Answer');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  write(cwd, change);
  git('add', '-A');
  git('commit', '-qm', `Answer 42\n\nPart of #${issue}`);
}

const quoted = (text) => text.replace(/^/gm, '| ');

export function beforeLaneFor(t, { issue }) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6497-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, cwd, issues, reports] = ['home', 'repo', 'issues', 'reports'].map((name) => join(box, name));
  for (const folder of [home, cwd, reports]) mkdirSync(folder);
  write(issues, Object.fromEntries([A, B].map((each) => [`${each.issue}.md`, `### Acceptance criteria\n- [ ] ${each.criterion}\n`])));
  commitBaseThenChange(cwd, issue, suitesSharingOneHelper());
  const run = spawnSync(process.execPath, [PROOF, 'before'], {
    cwd, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues, DEEP_PROOF_REPORTS: reports }, encoding: 'utf8', timeout: 480_000, maxBuffer: 1 << 26,
  });
  const lines = run.stdout.split('\n');
  return {
    lines,
    reports: lines.filter((line) => line.startsWith('REPORT ')).map((line) => readFileSync(join(reports, JSON.parse(line.slice('REPORT '.length)).file), 'utf8')),
    shown: `exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}

export const reportsNaming = (result, file) => result.reports.filter((report) => report.includes(file)).length;

export const provenOnTheMergeBase = (file, name) => `PASS before: ${file} › ${name}: failed on the merge base at its assertion`;

export const formsWithoutTheirPass = (result, forms) => forms.filter(({ file, test }) => !result.lines.includes(provenOnTheMergeBase(file, test))).map(({ name, file }) => `${name} (${file})`);
