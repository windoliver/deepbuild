import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const TSC = join(CHECKOUT, 'node_modules/typescript/bin/tsc');
const VITEST = join(CHECKOUT, 'node_modules/vitest/vitest.mjs');

export const redact = (text) => String(text).replaceAll(CHECKOUT, '<checkout>/');

const childEnv = () => {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NODE_TEST')) delete env[key];
  return env;
};

export function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: CHECKOUT, env: childEnv(), ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (status) => resolve({ status, out, lines: out.split('\n') }));
    child.on('error', (error) => resolve({ status: -1, out: String(error), lines: [String(error)] }));
  });
}

export const missing = (files) => files.filter((file) => !existsSync(join(CHECKOUT, file)));

export async function typecheckEveryPackage(t) {
  if (!existsSync(TSC)) return { packages: [], failed: [{ pkg: 'typescript', status: -1, lines: ['node_modules/typescript is not installed: run npm ci'] }] };
  const packages = readdirSync(join(CHECKOUT, 'packages')).filter((pkg) => existsSync(join(CHECKOUT, 'packages', pkg, 'tsconfig.json'))).sort();
  const folder = mkdtempSync(join(tmpdir(), 'deep-1894-ac4-tsc-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const one = async (pkg) => {
    const config = join(folder, `${pkg}.tsconfig.json`);
    writeFileSync(config, JSON.stringify({
      extends: join(CHECKOUT, 'packages', pkg, 'tsconfig.json'),
      compilerOptions: { noEmit: true, typeRoots: [join(CHECKOUT, 'node_modules/@types')] },
    }));
    return { pkg, ...(await run(process.execPath, [TSC, '-p', config])) };
  };
  const results = [];
  const queue = [...packages];
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) results.push(await one(queue.shift()));
  }));
  const failed = results.filter(({ status }) => status !== 0).sort((a, b) => a.pkg.localeCompare(b.pkg));
  return { packages, failed };
}

export const typecheckFailures = ({ failed }) => redact(failed.map(({ pkg, status, lines }) => `packages/${pkg} (exit ${status}):\n${lines.slice(0, 20).join('\n')}`).join('\n'));

export async function runSuites(t, suites) {
  const folder = mkdtempSync(join(tmpdir(), 'deep-1894-ac4-vitest-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const report = join(folder, 'report.json');
  if (!existsSync(VITEST)) return { status: -1, lines: ['node_modules/vitest is not installed: run npm ci'], outcome: new Map(), failedTests: [] };
  const r = await run(process.execPath, [VITEST, 'run', '--no-file-parallelism', '--reporter=default', '--reporter=json', `--outputFile.json=${report}`, ...suites]);
  const outcome = new Map();
  const failedTests = [];
  if (existsSync(report)) {
    for (const file of JSON.parse(readFileSync(report, 'utf8')).testResults ?? []) {
      const path = relative(CHECKOUT, file.name);
      outcome.set(file.name, file.status);
      for (const test of file.assertionResults ?? []) if (test.status === 'failed') failedTests.push(`${path} › ${[...(test.ancestorTitles ?? []), test.title].join(' › ')}`);
      if (file.status === 'failed' && !(file.assertionResults ?? []).some((test) => test.status === 'failed')) failedTests.push(`${path}: ${String(file.message ?? '').split('\n')[0]}`);
    }
  }
  return { status: r.status, lines: r.lines, outcome, failedTests };
}

const statusOf = (ran, suite) => [...ran.outcome].find(([name]) => name.endsWith(`/${suite}`))?.[1];

export function suitesNotPassed(suites, ran) {
  return suites.filter((suite) => statusOf(ran, suite) !== 'passed').map((suite) => `${suite}: ${statusOf(ran, suite) ?? 'not in the report'}`);
}

export const suiteFailures = (ran) => redact(`vitest exit ${ran.status}\n${ran.failedTests.join('\n')}\n${ran.lines.filter((line) => /^\s*(Test Files|Tests|FAIL)\s/.test(line)).join('\n')}\n${ran.lines.slice(-40).join('\n')}`);
