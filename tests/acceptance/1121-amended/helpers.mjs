import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SUITE_MS = 3_300_000; // deadline: the child run's own bound plus time to read its report
const CHILD_MS = 3_000_000; // deadline: the hour AGENTS.md gives a test run, less the report's read
const REDRAFT_MARK = ' (redraft 2560)';

export const SUITE_313 = ['tests/acceptance/313/generator.test.ts', 'tests/acceptance/313/packaging.test.ts'];
export const REDRAFT_313 = ['tests/acceptance/313-redraft-2560/generator.test.ts', 'tests/acceptance/313-redraft-2560/packaging.test.ts'];

function childEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  for (const key of Object.keys(env)) if (key.startsWith('VITEST')) delete env[key];
  return env;
}

export async function referenceMacMissing() {
  if (process.platform !== 'darwin') return `INCONCLUSIVE: this needs a reference Mac; this machine runs ${process.platform}`;
  const { references } = await import(new URL('../../../scripts/benchmark.mjs', import.meta.url).href);
  const read = spawnSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8', timeout: 10_000 }); // deadline: sysctl answers at once; a hang must not hold the suite
  const model = read.stdout?.trim() ?? '';
  if (references.some((reference) => reference.model === model)) return undefined;
  return `INCONCLUSIVE: this needs a reference Mac (${references.map((reference) => reference.name).join(', ')}); this Mac is ${model || 'of an unread model'}`;
}

export const linuxMissing = () => (process.platform === 'linux' ? undefined : `INCONCLUSIVE: this needs the Linux dev machine; this machine runs ${process.platform}`);

function testFilesUnder(folder) {
  const at = join(REPO, folder);
  if (!existsSync(at)) return [];
  return readdirSync(at, { withFileTypes: true }).flatMap((item) => {
    const path = `${folder}/${item.name}`;
    if (item.isDirectory()) return ['twins', 'fixtures', 'node_modules'].includes(item.name) ? [] : testFilesUnder(path);
    return /\.test\.m?js$/.test(item.name) ? [path] : [];
  });
}

export async function files1334() {
  const { byHand } = await import(new URL('../../../scripts/lanes-lists.mjs', import.meta.url).href);
  const listedByHand = (path) => byHand.some((entry) => (entry.endsWith('/') ? path.startsWith(entry) : path === entry));
  const folders = readdirSync(join(REPO, 'tests/acceptance'), { withFileTypes: true })
    .filter((item) => item.isDirectory() && (item.name === '1334' || item.name.startsWith('1334-redraft-')))
    .map((item) => `tests/acceptance/${item.name}`);
  return folders.flatMap(testFilesUnder).filter((path) => !listedByHand(path)).sort();
}

export function runNodeTests(files) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1121-node-'));
  const report = join(dir, 'report.jsonl');
  try {
    const run = spawnSync(process.execPath, ['--test', '--test-concurrency=2', `--test-reporter=${new URL('../../../scripts/proof-reporter.mjs', import.meta.url).href}`, `--test-reporter-destination=${report}`, ...files], {
      cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 2 ** 28, timeout: CHILD_MS, killSignal: 'SIGKILL', // deadline: the suites' own scenes take minutes; past this the run is a hang
    });
    const events = existsSync(report) ? readFileSync(report, 'utf8').split('\n').filter(Boolean).flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } }) : [];
    return { status: run.status, signal: run.signal, error: run.error?.message, out: `${run.stdout ?? ''}\n${run.stderr ?? ''}`.slice(-4000), events };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pathOf = (event) => (event.file?.startsWith('file:') ? fileURLToPath(event.file) : event.file ?? '');
const fileOf = (event) => relative(REPO, pathOf(event));
const isFile = (event, file) => pathOf(event).endsWith(`/${file}`);
const ended = (run) => run.events.filter((event) => event.type === 'pass' || event.type === 'fail');
const caseLabel = (event) => `${fileOf(event)} › ${event.name}`;

function unreported(run, files) {
  const cases = ended(run).filter((event) => !event.suite);
  return files.filter((file) => !cases.some((event) => isFile(event, file))).map((file) => `${file}: no case of it was reported`);
}

function runProblems(run) {
  return [
    ...run.error ? [`the run could not finish: ${run.error}`] : [],
    ...run.signal ? [`the run was stopped by ${run.signal}`] : [],
    ...ended(run).length ? [] : [`the runner reported no case: ${run.out}`],
  ];
}

export function everyCasePasses(run, files) {
  const problems = [...runProblems(run), ...unreported(run, files)];
  for (const event of ended(run)) {
    if (event.type === 'fail') problems.push(`${caseLabel(event)} failed: ${event.error?.message ?? event.message ?? ''}`.slice(0, 600));
    else if (event.skip) problems.push(`${caseLabel(event)} was skipped${event.note ? `: ${event.note}` : ''}, which is no pass`);
    else if (event.todo) problems.push(`${caseLabel(event)} is todo${event.note ? `: ${event.note}` : ''}, which is no pass`);
  }
  if (run.status !== 0 && !problems.length) problems.push(`the run exited ${run.status}: ${run.out}`);
  return problems;
}

const inconclusive = (text) => typeof text === 'string' && text.trimStart().startsWith('INCONCLUSIVE');

export function passesOrReadsInconclusive(run, files) {
  const problems = [...runProblems(run), ...unreported(run, files)];
  for (const event of ended(run)) {
    const failure = event.error?.failureType;
    if (event.type === 'fail') {
      if (event.suite && failure === 'subtestsFailed') continue;
      if (!event.suite && failure === 'testCodeFailure' && inconclusive(event.error?.message)) continue;
      problems.push(`${caseLabel(event)} failed (${failure ?? 'no failure type'}), not by an INCONCLUSIVE message of its own: ${event.error?.message ?? event.message ?? ''}`.slice(0, 600));
    } else if (event.skip && !inconclusive(event.note)) problems.push(`${caseLabel(event)} was skipped${event.note ? `: ${event.note}` : ''}, which neither passes nor reads INCONCLUSIVE`);
    else if (event.todo) problems.push(`${caseLabel(event)} is todo, which neither passes nor reads INCONCLUSIVE`);
  }
  return problems;
}

export function runVitest(files) {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1121-vitest-'));
  const output = join(dir, 'report.json');
  try {
    const run = spawnSync(process.execPath, [join(REPO, 'node_modules/vitest/vitest.mjs'), 'run', '--reporter=json', `--outputFile=${output}`, ...files], {
      cwd: REPO, env: childEnv(), encoding: 'utf8', maxBuffer: 2 ** 28, timeout: CHILD_MS, killSignal: 'SIGKILL', // deadline: 313's draws and builds carry 600 s budgets each; past this the run is a hang
    });
    const report = existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : undefined;
    return { status: run.status, signal: run.signal, error: run.error?.message, out: `${run.stdout ?? ''}\n${run.stderr ?? ''}`.slice(-4000), report };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const caseKey = (file, result) => [basename(file), ...result.ancestorTitles, result.title].join(' › ');

export function judged313(run) {
  if (!run.report) return { problems: [`vitest wrote no report (exit ${run.status}${run.signal ? `, ${run.signal}` : ''}${run.error ? `, ${run.error}` : ''}): ${run.out}`], redrafted: [] };
  const problems = [];
  const resultsOf = (file) => {
    const found = run.report.testResults.find((result) => result.name.endsWith(`/${file}`));
    if (!found) problems.push(`${file}: vitest reported nothing of it`);
    else if (found.message && !found.assertionResults.length) problems.push(`${file} did not load: ${found.message.slice(0, 600)}`);
    else if (!found.assertionResults.length) problems.push(`${file}: no case of it was reported`);
    return found?.assertionResults ?? [];
  };
  const notPassed = (file, result) => `${file} › ${[...result.ancestorTitles, result.title].join(' › ')} is ${result.status}${result.failureMessages?.length ? `: ${result.failureMessages.join('\n').slice(0, 600)}` : ''}`;
  const redraftedKeys = new Set();
  for (const file of REDRAFT_313) {
    for (const result of resultsOf(file)) {
      if (result.title.endsWith(REDRAFT_MARK)) redraftedKeys.add(caseKey(file, { ...result, title: result.title.slice(0, -REDRAFT_MARK.length) }));
      if (result.status !== 'passed') problems.push(notPassed(file, result));
    }
  }
  const redrafted = [];
  for (const file of SUITE_313) {
    for (const result of resultsOf(file)) {
      if (redraftedKeys.has(caseKey(file, result))) redrafted.push(`${file} › ${result.title}`);
      else if (result.status !== 'passed') problems.push(notPassed(file, result));
    }
  }
  if (!redrafted.length) problems.push(`no case of ${SUITE_313.join(' or ')} was found redrafted in ${REDRAFT_313.join(' or ')}`);
  return { problems, redrafted };
}
