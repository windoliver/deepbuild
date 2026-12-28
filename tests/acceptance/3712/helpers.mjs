import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const LONG = { timeout: 10 * 60_000 };
export const REASON = /^(?:binary|timing|shared: \S.*)$/;
export const ENTRIES = [
  'tests/acceptance/1219/',
  'tests/acceptance/231/',
  'tests/acceptance/2844/',
  'tests/acceptance/2844-redraft-moving/',
  'tests/acceptance/3036/',
  'tests/acceptance/3405/',
  'tests/acceptance/3570/',
  'tests/acceptance/853/',
  'tests/acceptance/1881-redraft-2047/',
  'tests/acceptance/96-redraft-1412/',
];

const env = () => Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT'));

export function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: CHECKOUT, env: env(), encoding: 'utf8', timeout: 8 * 60_000, maxBuffer: 256 * 1024 * 1024 });
  const stdout = result.stdout ?? '', stderr = result.stderr ?? '';
  return { status: result.status, stdout, all: `node ${args.join(' ')}: exit ${result.status}${result.signal ? ` (${result.signal})` : ''}\nstdout:\n${stdout.slice(-6_000)}\nstderr:\n${stderr.slice(-2_000)}` };
}

export function rows(stdout) {
  return stdout.split('\n').map((line) => line.match(/^\|\s*(.+?)\s*\|\s*(\d+)\s*\|\s*$/)).filter(Boolean).map(([, reason, count]) => ({ reason, count: Number(count) }));
}

export function aloneLength() {
  const url = pathToFileURL(`${CHECKOUT}scripts/lanes.mjs`).href;
  const read = run(['--input-type=module', '-e', `const lanes = await import(${JSON.stringify(url)}); console.log(JSON.stringify(lanes.alone.length));`]);
  return { length: read.status === 0 ? JSON.parse(read.stdout.trim().split('\n').at(-1)) : null, all: read.all };
}
