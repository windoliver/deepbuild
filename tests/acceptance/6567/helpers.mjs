import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const ISSUE = 9567;
const tagOf = (text) => `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
const CRITERION_FIRST = 'A total counts every item as many times as its count';
const CRITERION_SECOND = 'A count adds up the count of every item';

const TOTAL_RIGHT = '  for (const item of items) sum += item.cents * item.count * unit;';
const COUNT_RIGHT = '  for (const item of items) n += item.count;';

const suite = ({ folder, file, tag, name, twin, wrongLine, source, right }) => ({ folder, test: `${folder}/${file}`, tag, key: `${folder}/${file} › ${tag} ${name}`, name: `${tag} ${name}`, twin, twinFolder: `${folder}/twins/${twin}`, wrongLine, source, right });

export const FIRST = suite({ folder: `tests/acceptance/${ISSUE}`, file: 'total.test.mjs', tag: tagOf(CRITERION_FIRST), name: 'a total counts each item by its count', twin: 'total-ignores-count', wrongLine: '  for (const item of items) sum += item.cents * unit;', source: 'packages/price/src/total.mjs', right: TOTAL_RIGHT });
export const SECOND = suite({ folder: `tests/acceptance/${ISSUE}-count`, file: 'count.test.mjs', tag: tagOf(CRITERION_SECOND), name: 'a count adds the count of every item', twin: 'count-counts-items', wrongLine: '  for (const item of items) n += 1;', source: 'packages/price/src/count.mjs', right: COUNT_RIGHT });
export const FIRST_HELPER = `${FIRST.folder}/cases.mjs`;
export const FIRST_TWINS = `${FIRST.folder}/twins.json`;
export const FIRST_LINES = `${FIRST.twinFolder}/lines.json`;
export const UNIT = 'packages/price/src/unit.mjs';

const LEFT_OUT = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR'];
const STATE = /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/;
const LANE_LINE = /^(?:(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE) )?(?:before|trace)\b/;

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
export const compactJson = (value) => `${JSON.stringify(value)}\n`;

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

export const unitSource = (unit) => `export const unit = ${unit};\n`;

const workspaceThatLogsEachBuild = (log, unit) => ({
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
  'packages/price/build.mjs': `import { appendFileSync, readFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(log)}, JSON.stringify(readFileSync('src/total.mjs', 'utf8') + readFileSync('src/count.mjs', 'utf8')) + '\\n');\n`,
  [FIRST.source]: `import { unit } from './unit.mjs';\n\nexport function total(items) {\n  let sum = 0;\n${TOTAL_RIGHT}\n  return sum;\n}\n`,
  [SECOND.source]: `export function count(items) {\n  let n = 0;\n${COUNT_RIGHT}\n  return n;\n}\n`,
  [UNIT]: unitSource(unit),
});

export const firstTestSource = (extra = '') => `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { total } from '../../../${FIRST.source}';\nimport { CASE } from './cases.mjs';\n\ntest(${JSON.stringify(FIRST.name)}, () => {\n  assert.equal(total(CASE.items), CASE.cents);\n});\n${extra}`;
export const firstHelperSource = (extra = '') => `export const CASE = { items: [{ cents: 100, count: 2 }, { cents: 50, count: 3 }], cents: 350 };\n${extra}`;
export const secondTestSource = (extra = '') => `import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { count } from '../../../${SECOND.source}';\n\ntest(${JSON.stringify(SECOND.name)}, () => {\n  assert.equal(count([{ count: 2 }, { count: 3 }]), 5);\n${extra}});\n`;
export const EDITED_SECOND = { [SECOND.test]: secondTestSource('  assert.equal(count([]), 0);\n') };
export const EDITED_FIRST = { [FIRST.test]: firstTestSource().replace('  assert.equal(total(CASE.items), CASE.cents);\n', '  assert.equal(total(CASE.items), CASE.cents);\n  assert.equal(total([]), 0);\n') };

export const twinsOfFirst = () => ({ [FIRST.tag]: [FIRST.twin] });
export const linesOfFirst = () => ({ [FIRST.source]: [{ find: [FIRST.right], wrong: [FIRST.wrongLine] }] });

const suites = () => ({
  [FIRST.test]: firstTestSource(),
  [FIRST_HELPER]: firstHelperSource(),
  [FIRST_TWINS]: json(twinsOfFirst()),
  [FIRST_LINES]: json(linesOfFirst()),
  [SECOND.test]: secondTestSource(),
  [`${SECOND.folder}/twins.json`]: json({ [SECOND.tag]: [SECOND.twin] }),
  [`${SECOND.twinFolder}/lines.json`]: json({ [SECOND.source]: [{ find: [SECOND.right], wrong: [SECOND.wrongLine] }] }),
});

function commitBaseThenChange(cwd, base, commits) {
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000 });
  write(cwd, base);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'Price and count the items');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  for (const { files, message } of commits) {
    write(cwd, files);
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', message);
  }
}

export const partOf = (files) => [{ files, message: `Work on the shop\n\nPart of #${ISSUE}` }];
export const partOfThenCloses = (files) => [...partOf(files), { files: {}, message: `Finish the shop\n\nCloses #${ISSUE}` }];

const quoted = (text) => text.replace(/^/gm, '| ');

function mergeBaseLane(box) {
  const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: CHECKOUT, encoding: 'utf8' }).trim();
  const lane = join(box, 'merge-base-lane');
  mkdirSync(lane);
  execFileSync('tar', ['-x', '-C', lane], { input: execFileSync('git', ['archive', base, '--', 'scripts'], { cwd: CHECKOUT, maxBuffer: 1 << 28 }) });
  symlinkSync(join(CHECKOUT, 'node_modules'), join(lane, 'node_modules'));
  return join(lane, 'scripts/proof.mjs');
}

function changeSideEvents(reports) {
  if (!existsSync(reports)) return [];
  return readdirSync(reports).filter((run) => /-change$/.test(run)).flatMap((run) => readdirSync(join(reports, run)).flatMap((file) => readFileSync(join(reports, run, file), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))));
}

function runLane(proof, cwd, env, lanes, log) {
  writeFileSync(log, '');
  const run = spawnSync(process.execPath, [proof, ...lanes], { cwd, env, encoding: 'utf8', timeout: 900_000, maxBuffer: 1 << 26 });
  const lines = run.stdout.split('\n');
  return {
    status: run.status,
    lines,
    stateLines: lines.filter((line) => STATE.test(line)),
    laneLines: lines.filter((line) => LANE_LINE.test(line)),
    builtSources: readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)),
    shown: `exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}

export function proofOnTwoSuites(t, { commits, baseUnit = 1, lanes = ['trace'], alsoMergeBaseLane = false }) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6567-')));
  t.after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, cwd, issues, reports, log] = ['home', 'repo', 'issues', 'reports', 'builds.jsonl'].map((name) => join(box, name));
  for (const folder of [home, cwd]) mkdirSync(folder);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n- [ ] ${CRITERION_FIRST}\n- [ ] ${CRITERION_SECOND}\n` });
  commitBaseThenChange(cwd, { ...workspaceThatLogsEachBuild(log, baseUnit), ...suites() }, commits);
  const env = { ...cleanEnvironment(home), DEEP_PROOF_ISSUES: issues };
  mkdirSync(reports);
  const result = runLane(fileURLToPath(new URL('../../../scripts/proof.mjs', import.meta.url)), cwd, { ...env, DEEP_PROOF_REPORTS: reports }, lanes, log);
  result.changeEvents = changeSideEvents(reports);
  if (alsoMergeBaseLane) {
    mkdirSync(join(box, 'reports-merge-base'));
    result.mergeBase = runLane(mergeBaseLane(box), cwd, { ...env, DEEP_PROOF_REPORTS: join(box, 'reports-merge-base') }, lanes, log);
  }
  return result;
}

export const buildsOf = (result, { wrongLine }) => result.builtSources.filter((source) => source.split('\n').includes(wrongLine)).length;

export const provenByTwinLine = (each) => `PASS before: ${each.key}: failed on ${each.twin} at its assertion`;

export const linesNaming = (result, { key }) => result.lines.filter((line) => line.includes(key));

export const passedOnTheChange = (result, { name }) => result.changeEvents.some((event) => event.type === 'pass' && event.name === name);

export const partOfTraceLine = (...open) => `PASS trace: Part of #${ISSUE}; open: ${open.map(({ tag }) => tag).join(', ')}`;
export const closesTraceLine = `PASS trace: Closes #${ISSUE}: each of its 2 criteria has a tagged test that ran, passed and failed on a wrong program`;
