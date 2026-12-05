import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-3233r-${name}-`));
export const AREA = [0, 0, 260, 862];
export const RECORD = 'panel-kit.json';

const built = new Map();
function binary(args, target) {
  const key = `${args.join(' ')} ${target}`;
  if (built.has(key)) return built.get(key);
  const result = spawnSync('cargo', [...args, '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === target && message.executable);
  if (!artifact) blocked(`cargo built no ${target} executable`);
  built.set(key, artifact.executable);
  return artifact.executable;
}

export const replicaBinary = () => binary(['build', '--release', '--locked', '-p', 'deep-replica', '--bin', 'deep-replica'], 'deep-replica');
export const driveBinary = () => binary(['build', '--release', '--locked', '-p', 'deep-replica', '--features', 'deep-replica/env-plants', '--bin', 'deep-drive'], 'deep-drive');
export const appBinary = () => binary(['build', '--release', '--locked', '-p', 'deep-app', '--features', 'deep-app/panel-check'], 'deep-app');
export const runtimeBinary = () => binary(['build', '--release', '--locked', '-p', 'deep-panel-runtime'], 'deep-panel-runtime');

export function copyFixture(name, installedAt) {
  const dir = join(scratch(name), 'panel');
  cpSync(join(fixtures, name), dir, { recursive: true });
  if (installedAt !== undefined) writeFileSync(join(dir, RECORD), JSON.stringify({ slot: 'panel@1', revision: installedAt }));
  return dir;
}

export function pack(dir) {
  const result = spawnSync(replicaBinary(), ['--panel-kit', dir], { encoding: 'utf8', timeout: 300_000 });
  const line = (result.stdout ?? '').split('\n').filter(Boolean).at(-1) ?? '';
  let verdict;
  try { verdict = JSON.parse(line); } catch { return { panicked: `deep-replica --panel-kit printed no JSON line (exit ${result.status ?? result.signal}): ${(result.stderr ?? '').slice(-400)}` }; }
  return { pass: verdict.result === 'pass', names: verdict.names ?? null, line };
}

export function load(dir, theme) {
  const out = join(scratch('check'), 'check.json');
  const argv = ['panel-check', '--panel', dir, '--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', AREA.join(','), '--updates', '1', '--out', out, ...(theme ? ['--theme', theme] : [])];
  const result = spawnSync(appBinary(), argv, { encoding: 'utf8', timeout: 300_000, maxBuffer: 1024 ** 3 });
  let report;
  try { report = JSON.parse(readFileSync(out, 'utf8')); } catch { return { ok: false, error: null, tree: null, blocked: `deep-app panel-check wrote no report (exit ${result.status ?? result.signal}): ${(result.stderr ?? '').slice(-600)}` }; }
  const status = result.status ?? result.signal;
  const tree = JSON.stringify(report.trees ?? []);
  if (status === 0 && report.result === 'pass') return { ok: true, error: null, tree };
  if (status === 1 && report.result === 'fail') {
    const error = (report.violations ?? []).map((violation) => [violation.kind, violation.node, violation.why].filter(Boolean).join(': ')).join('\n');
    return { ok: false, error, tree };
  }
  return { ok: false, error: null, tree: null, blocked: `deep-app panel-check couldn't tell (exit ${status}, result ${report.result}): ${(result.stderr ?? '').slice(-600)}` };
}

export function probed(dir, theme) {
  const loaded = load(dir, theme);
  if (loaded.blocked) return { panicked: loaded.blocked };
  return { pack: pack(dir), load: loaded };
}

const COUNT = /Refreshed (\d+)/;
const TABS = 4;

function drive(dir, keys, plant) {
  const out = scratch('drive');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^DEEP_/.test(key)));
  const see = { call: 'see', see: { scope: 'panel' } };
  const calls = [{ call: 'launch', launch: { from: 'empty', panel: dir } }, see];
  for (const key of keys) calls.push({ call: 'act', act: { kind: 'press', keys: key } }, see);
  const run = spawnSync(driveBinary(), ['--out', out], {
    input: `${calls.map((call) => JSON.stringify(call)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000,
    env: { ...env, HOME: scratch('home'), ...(plant ? { DEEP_DRIVE_PLANT: plant } : {}) },
  });
  const lines = (run.stdout ?? '').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return { unparsed: line }; } });
  if (lines[0]?.ready !== true) return { error: `deep-drive didn't say {"ready": true} (exit ${run.status ?? run.signal}): ${(run.stderr ?? '').slice(-400)}` };
  const replies = lines.slice(1);
  if (!replies[0]?.ok && replies[0]?.error) return { error: `the panel didn't launch: ${JSON.stringify(replies[0].error)}` };
  const counts = replies.filter((_, at) => at % 2 === 1).map((reply) => { const found = COUNT.exec(JSON.stringify(reply)); return found ? Number(found[1]) : null; });
  return { counts };
}

export function keys(dir, plant) {
  for (let tabs = 1; tabs <= TABS; tabs += 1) {
    const sequence = [...Array(tabs).fill('tab'), 'enter', 'space'];
    const ran = drive(dir, sequence, plant);
    if (ran.error) return { start: null, afterTab: null, afterEnter: null, afterSpace: null, error: ran.error };
    const [start, ...rest] = ran.counts;
    const afterTab = rest[tabs - 1] ?? null;
    const afterEnter = rest[tabs] ?? null;
    const afterSpace = rest[tabs + 1] ?? null;
    if (afterEnter !== afterTab || tabs === TABS) return { start, afterTab, afterEnter, afterSpace, tabs };
  }
  return { start: null, afterTab: null, afterEnter: null, afterSpace: null, error: 'unreachable' };
}

export function runJson(argv, out) {
  const result = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 300_000, maxBuffer: 1024 ** 3 });
  let output;
  try { output = JSON.parse(readFileSync(out, 'utf8')); } catch { output = undefined; }
  return { status: result.status ?? result.signal, stderr: result.stderr ?? '', output };
}
