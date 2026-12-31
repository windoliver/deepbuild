import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROOF = fileURLToPath(new URL('../../../scripts/proof.mjs', import.meta.url));
const ISSUE = 9556;
const tagOf = (text) => `#${ISSUE}.${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
const SOURCE = 'packages/price/src/price.mjs';
const BASE_LINE = '  for (const item of items) sum += item.cents * item.count;';
const CHANGE_LINE = '  for (const item of items) cents += item.cents * item.count;';
const priceWith = (variable, line) => `export function total(items) {\n  let ${variable} = 0;\n${line}\n  return ${variable};\n}\n`;
export const HELPER = 'tests/helpers/items.mjs';

const suite = (name, criterion, twin, wrongLine, items, cents) => {
  const folder = `tests/acceptance/${ISSUE}-${name}`;
  const tag = tagOf(criterion);
  const testName = `${tag} ${name}: the total of the items`;
  return { name, criterion, tag, folder, file: `${folder}/total.test.mjs`, testName, key: `${folder}/total.test.mjs › ${testName}`, twin: { name: twin, folder: `${folder}/twins/${twin}`, line: wrongLine }, items, cents };
};
export const FIRST = suite('first', 'A total counts every item as many times as its count', 'total-ignores-count', '  for (const item of items) cents += item.cents;', null, 200);
export const SECOND = suite('second', 'A total adds every item of the list', 'total-drops-later-items', '  for (const item of items.slice(0, 1)) cents += item.cents * item.count;', [{ cents: 100, count: 1 }, { cents: 50, count: 1 }], 150);
export const HARMLESS_TWIN_LINE = '  for (const item of items) cents += item.count * item.cents;';

const LEFT_OUT = ['NODE_TEST_CONTEXT', 'NODE_V8_COVERAGE', '__STRYKER_ACTIVE_MUTANT__', 'CARGO_TARGET_DIR'];
const STATE = /^(?:PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE)\b/;

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const quoted = (text) => text.replace(/^/gm, '| ');

function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

function cleanEnvironment(home, before = []) {
  const kept = Object.entries(process.env).filter(([name]) => !LEFT_OUT.includes(name) && !/^(?:DEEP_|npm_)/i.test(name));
  return { ...Object.fromEntries(kept), HOME: home, XDG_CACHE_HOME: join(home, '.cache'), PATH: [...before, dirname(process.execPath), process.env.PATH].join(delimiter), npm_config_offline: 'true', npm_config_update_notifier: 'false' };
}

const workspaceThatLogsEachBuild = (buildLog) => ({
  '.gitignore': 'node_modules/\n',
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
  'packages/price/build.mjs': `import { appendFileSync, readFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(buildLog)}, JSON.stringify(readFileSync('src/price.mjs', 'utf8')) + '\\n');\n`,
  [SOURCE]: priceWith('sum', BASE_LINE),
});

const testFileOf = (each, runLog, gates) => {
  const items = each.items ? JSON.stringify(each.items) : 'ITEMS';
  const helperImport = each.items ? '' : `import { ITEMS } from '../../helpers/items.mjs';\n`;
  return `import assert from 'node:assert/strict';\nimport { appendFileSync, existsSync } from 'node:fs';\nimport test from 'node:test';\nimport { setTimeout as sleep } from 'node:timers/promises';\nimport { total } from '../../../${SOURCE}';\n${helperImport}
test(${JSON.stringify(each.testName)}, async () => {
  while (existsSync(${JSON.stringify(join(gates, 'hang'))})) await sleep(200);
  appendFileSync(${JSON.stringify(runLog)}, JSON.stringify({ suite: ${JSON.stringify(each.name)}, total: total.toString() }) + '\\n');
  assert.equal(existsSync(${JSON.stringify(join(gates, `break-${each.name}`))}), false);
  assert.equal(total(${items}), ${each.cents});
});
`;
};

const wrongProgramFiles = (each, line = each.twin.line) => ({ [`${each.twin.folder}/lines.json`]: json({ [SOURCE]: [{ find: [CHANGE_LINE], wrong: [line] }] }) });

const changeFiles = (runLog, gates, firstTwinLine) => ({
  [SOURCE]: priceWith('cents', CHANGE_LINE),
  [HELPER]: `export const ITEMS = [{ cents: 100, count: 2 }];\n`,
  [FIRST.file]: testFileOf(FIRST, runLog, gates),
  [SECOND.file]: testFileOf(SECOND, runLog, gates),
  [`${FIRST.folder}/twins.json`]: json({ [FIRST.tag]: [FIRST.twin.name] }),
  [`${SECOND.folder}/twins.json`]: json({ [SECOND.tag]: [SECOND.twin.name] }),
  ...wrongProgramFiles(FIRST, firstTwinLine),
  ...wrongProgramFiles(SECOND),
});

const readLog = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);

function readRun(run, logs) {
  const lines = run.stdout.split('\n');
  return {
    status: run.status,
    lines,
    stateLines: lines.filter((line) => STATE.test(line)),
    recordLines: lines.filter((line) => line.startsWith('before: the record')),
    builtSources: readLog(logs.builds),
    testRuns: readLog(logs.runs),
    shown: `exit ${run.status} ${run.signal ?? ''} ${run.error?.message ?? ''}\nstdout:\n${quoted(run.stdout)}\nstderr:\n${quoted(run.stderr)}`,
  };
}

export function fixtureRepository(after, { firstTwinLine } = {}) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'deep-6556-')));
  after(() => rmSync(box, { recursive: true, force: true, maxRetries: 5 }));
  const [home, cwd, issues, gates, fakeBin] = ['home', 'repo', 'issues', 'gates', 'fake-bin'].map((name) => join(box, name));
  const logs = { builds: join(box, 'builds.jsonl'), runs: join(box, 'runs.jsonl') };
  for (const folder of [home, cwd, gates]) mkdirSync(folder);
  write(issues, { [`${ISSUE}.md`]: `### Acceptance criteria\n- [ ] ${FIRST.criterion}\n- [ ] ${SECOND.criterion}\n` });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe', timeout: 60_000, encoding: 'utf8' }).trim();
  write(cwd, workspaceThatLogsEachBuild(logs.builds));
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'Price the items');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const base = git('rev-parse', 'HEAD');
  git('checkout', '-q', '-b', 'change');
  write(cwd, changeFiles(logs.runs, gates, firstTwinLine));
  git('add', '-A');
  git('commit', '-qm', `Test the total\n\nCloses #${ISSUE}`);
  const earlier = git('rev-parse', 'HEAD');
  const earlierTree = git('rev-parse', 'HEAD^{tree}');
  let folders = 0;
  const newFolder = (name) => {
    const folder = join(box, `${String(++folders).padStart(2, '0')}-${name}`);
    mkdirSync(folder);
    return folder;
  };
  const environment = ({ earlierFolder, reports, recordFolder, before }) => ({ ...cleanEnvironment(home, before), DEEP_PROOF_ISSUES: issues, DEEP_PROOF_REPORTS: reports, DEEP_PROOF_RECORD: recordFolder, ...(earlierFolder ? { DEEP_PROOF_EARLIER: earlierFolder } : {}) });
  const clearLogs = () => Object.values(logs).forEach((file) => writeFileSync(file, ''));

  const prove = ({ lane = 'before', earlierFolder, before } = {}) => {
    const reports = newFolder(lane);
    const recordFolder = newFolder(`${lane}-record`);
    clearLogs();
    const run = spawnSync(process.execPath, [PROOF, lane], { cwd, env: environment({ earlierFolder, reports, recordFolder, before }), encoding: 'utf8', timeout: 480_000, maxBuffer: 1 << 26 });
    return { ...readRun(run, logs), reports, recordFolder };
  };

  return {
    earlierTree,
    gate: (name) => join(gates, name),
    prove,
    proveWithAnotherCargo() {
      const real = spawnSync('sh', ['-c', 'command -v cargo'], { encoding: 'utf8' }).stdout.trim();
      write(fakeBin, { cargo: `#!/bin/sh\ncase "$1" in --version|-V|-vV) echo "cargo 0.0.1-fixture (another toolchain)"; exit 0;; esac\n${real ? `exec ${JSON.stringify(real)} "$@"` : 'exit 127'}\n` });
      chmodSync(join(fakeBin, 'cargo'), 0o755);
      return prove({ before: [fakeBin] });
    },
    async stopAProofAfterItsFirstRecord() {
      const reports = newFolder('stopped');
      const recordFolder = newFolder('stopped-record');
      const record = join(recordFolder, 'proof-record.json');
      writeFileSync(join(gates, 'hang'), '');
      const child = spawn(process.execPath, [PROOF, 'before'], { cwd, env: environment({ reports, recordFolder }), detached: true, stdio: 'ignore' });
      const exited = new Promise((done) => child.once('exit', done));
      const unfinished = await new Promise((settle) => {
        const watcher = watch(recordFolder);
        const done = (text) => {
          watcher.close();
          settle(text);
        };
        const look = () => {
          try {
            const text = readFileSync(record, 'utf8');
            if (JSON.parse(text).finished === false) done(text);
          } catch {}
        };
        watcher.on('change', look);
        exited.then(() => done(null));
        look();
      });
      if (child.exitCode === null) process.kill(-child.pid, 'SIGKILL');
      await exited;
      rmSync(join(gates, 'hang'), { force: true });
      return { recordFolder, unfinished };
    },
    resetToTheRecordedChange() {
      git('checkout', '-q', '-f', '-B', 'change', earlier);
      git('update-ref', 'refs/remotes/origin/main', base);
    },
    correct(files, what) {
      write(cwd, files);
      git('add', '-A');
      git('commit', '-qm', `${what}\n\nCloses #${ISSUE}`);
    },
    moveTheMergeBaseToAnEmptyCommit() {
      git('checkout', '-q', 'main');
      git('commit', '-q', '--allow-empty', '-m', 'Nothing');
      git('update-ref', 'refs/remotes/origin/main', 'HEAD');
      git('checkout', '-q', 'change');
      git('rebase', '-q', 'main');
    },
    read: (path) => readFileSync(join(cwd, path), 'utf8'),
  };
}

export const recordOf = (recordFolder) => {
  const file = join(recordFolder, 'proof-record.json');
  if (!existsSync(file)) return null;
  const bytes = readFileSync(file);
  return { ...JSON.parse(bytes), sha256: createHash('sha256').update(bytes).digest('hex') };
};

export const wholeLine = (each) => `PASS before: ${each.key}: failed on ${each.twin.name} at its assertion`;
export const carriedLine = (each, tree) => `PASS before: ${each.key}: carried from the proof of the tree ${tree}: failed on ${each.twin.name} at its assertion`;
export const buildsOf = (result, each, line = each.twin.line) => result.builtSources.filter((source) => source.split('\n').includes(line)).length;
export const runsOf = (result, each, line) => result.testRuns.filter((run) => run.suite === each.name && run.total.split('\n').includes(line)).length;
export const mergeBaseRunsOf = (result, each) => runsOf(result, each, BASE_LINE);
export const changeRunsOf = (result, each) => runsOf(result, each, CHANGE_LINE);
export const wrongProgramRunsOf = (result, each) => runsOf(result, each, each.twin.line);
export const stateOf = (result, each) => result.stateLines.filter((line) => line.split(' ').slice(1).join(' ').startsWith(`before: ${each.key}: `)).map((line) => line.split(' ')[0]);
export const traceLines = (result) => result.stateLines.filter((line) => / trace: /.test(line));
export const withOneMoreNewline = (fixture, path) => ({ [path]: `${fixture.read(path)}\n` });
