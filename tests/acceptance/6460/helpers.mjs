import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROOF = fileURLToPath(new URL('../../../scripts/proof.mjs', import.meta.url));
const ISSUE = 9460;
const CRITERION = 'A total counts every item as many times as its count';
const TAG = `#${ISSUE}.${createHash('sha256').update(CRITERION).digest('hex').slice(0, 8)}`;
const SUITE = `tests/acceptance/${ISSUE}`;
const TEST_FILE = `${SUITE}/total.test.mjs`;
const SOURCE = 'packages/price/src/price.mjs';
const RIGHT_LINE = '  for (const item of items) sum += item.cents * item.count;';
const PRICE = `export function total(items) {\n  let sum = 0;\n${RIGHT_LINE}\n  return sum;\n}\n`;

const wrongProgram = (name, line) => ({ name, line, folder: `${SUITE}/twins/${name}` });
export const FIRST = wrongProgram('total-ignores-count', '  for (const item of items) sum += item.cents;');
export const SECOND = wrongProgram('total-drops-later-items', '  for (const item of items.slice(0, 1)) sum += item.cents * item.count;');

const LEFT_OUT = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR'];
const STATE = /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/;

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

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

const workspaceThatLogsEachBuild = (log) => ({
  'package.json': json({ name: 'shop', version: '1.0.0', private: true, type: 'module', workspaces: ['packages/*'] }),
  'package-lock.json': json({
    name: 'shop', version: '1.0.0', lockfileVersion: 3, requires: true,
    packages: {
      '': { name: 'shop', version: '1.0.0', workspaces: ['packages/*'] },
      'node_modules/price': { resolved: 'packages/price', link: true },
      'packages/price': { version: '1.0.0' },
    },
  }),
  'packages/price/package.json': json({ name: 'price', version: '1.0.0', type: 'module', scripts: { build: 'node build.mjs' } }),
  'packages/price/build.mjs': `import { appendFileSync, readFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, JSON.stringify(readFileSync('src/price.mjs', 'utf8')) + '\\n');\n`,
  [SOURCE]: PRICE,
});

const testFile = (tests) => `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { total } from '../../../${SOURCE}';\n${tests.map(({ name, items, cents }) => `\ntest(${JSON.stringify(`${TAG} ${name}`)}, () => {\n  assert.equal(total(${JSON.stringify(items)}), ${cents});\n});\n`).join('')}`;

const keptAsLines = ({ folder, line }) => ({ [`${folder}/lines.json`]: json({ [SOURCE]: [{ find: [RIGHT_LINE], wrong: [line] }] }) });

function commitBaseThenChange(cwd, base, change) {
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000 });
  write(cwd, base);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'Price the items');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  write(cwd, change);
  git('add', '-A');
  git('commit', '-qm', `Test the total\n\nPart of #${ISSUE}`);
}

const quoted = (text) => text.replace(/^/gm, '| ');

export function beforeLaneOnTwoWrongPrograms(t, tests) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6460-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, cwd, issues, reports, log] = ['home', 'repo', 'issues', 'reports', 'builds.jsonl'].map((name) => join(box, name));
  for (const folder of [home, cwd, reports]) mkdirSync(folder);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n- [ ] ${CRITERION}\n` });
  commitBaseThenChange(cwd, workspaceThatLogsEachBuild(log), {
    [TEST_FILE]: testFile(tests),
    [`${SUITE}/twins.json`]: json({ [TAG]: [FIRST.name, SECOND.name] }),
    ...keptAsLines(FIRST),
    ...keptAsLines(SECOND),
  });
  writeFileSync(log, '');
  const run = spawnSync(process.execPath, [PROOF, 'before'], {
    cwd, env: { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues, DEEP_PROOF_REPORTS: reports }, encoding: 'utf8', timeout: 480_000, maxBuffer: 1 << 26,
  });
  const lines = run.stdout.split('\n');
  return {
    status: run.status,
    lines,
    stateLines: lines.filter((line) => STATE.test(line)),
    twinSides: lines.filter((line) => line.startsWith('REPORT ')).map((line) => JSON.parse(line.slice('REPORT '.length)).side).filter((side) => side.startsWith('twin:')),
    builtSources: readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)),
    shown: `exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}

export const buildsOf = (result, { line }) => result.builtSources.filter((source) => source.split('\n').includes(line)).length;

export const provenLine = ({ name }, wrong) => `PASS before: ${TEST_FILE} › ${TAG} ${name}: failed on ${wrong.name} at its assertion`;
