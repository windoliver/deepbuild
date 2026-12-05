import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../../', import.meta.url));
export const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-326r-${name}-`));

export const FAULTS = ['network', 'program', 'focus', 'draw'];
export const AREA = [0, 0, 260, 862];
export const CARD = [264, 4, 1244, 854];

let built;
export function appWithPanelCheck() {
  if (built) return built;
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-app', '--features', 'deep-app/panel-check,deep-app/env-plants', '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) blocked(`cargo build --release --locked -p deep-app --features deep-app/panel-check,deep-app/env-plants failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-app' && message.executable);
  if (!artifact) blocked('cargo built no deep-app executable');
  built = artifact.executable;
  return built;
}

export function copyFixture(name, substitutions = {}) {
  const dir = join(scratch(name.replace('/', '-')), 'panel');
  cpSync(join(fixtures, name), dir, { recursive: true });
  for (const file of readdirSync(dir)) {
    let text = readFileSync(join(dir, file), 'utf8');
    for (const [placeholder, value] of Object.entries(substitutions)) text = text.replaceAll(placeholder, value);
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

export function checkArgv(panel, out, { updates = 1, planted, card = false } = {}) {
  return [
    appWithPanelCheck(), 'panel-check', '--panel', panel, '--origin', 'agent_built', '--window', '1512x982', '--scale', '2',
    '--panel-area', AREA.join(','), '--updates', String(updates), '--out', out,
    ...(card ? ['--card', CARD.join(','), '--question', 'Ship the release?'] : []),
    ...(planted ? ['--planted', planted] : []),
  ];
}

export function readOut(out) {
  try { return JSON.parse(readFileSync(out, 'utf8')); } catch { return undefined; }
}

export function runCheck(panel, options = {}) {
  const out = join(scratch('check'), 'check.json');
  const argv = checkArgv(panel, out, options);
  const result = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 300_000, maxBuffer: 1024 ** 3, env: options.env ?? process.env });
  return { status: result.status ?? result.signal, stderr: result.stderr ?? '', output: readOut(out) };
}

let kit;
export function replicaBinary() {
  if (kit) return kit;
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-replica', '--features', 'deep-replica/env-plants', '--bin', 'deep-replica', '--message-format=json'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) blocked(`cargo build --release --locked -p deep-replica --features deep-replica/env-plants --bin deep-replica failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-3).join(' | ')}`);
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-replica' && message.executable);
  if (!artifact) blocked('cargo built no deep-replica executable');
  kit = artifact.executable;
  return kit;
}

export function panelKit(dir, env = process.env) {
  const result = spawnSync(replicaBinary(), ['--panel-kit', dir], { encoding: 'utf8', timeout: 300_000, env });
  const line = (result.stdout ?? '').split('\n').filter(Boolean).at(-1);
  let verdict;
  try { verdict = JSON.parse(line); } catch { blocked(`deep-replica --panel-kit printed no JSON line (exit ${result.status ?? result.signal}): ${(result.stdout ?? '').slice(-400)} ${(result.stderr ?? '').slice(-400)}`); }
  return { status: result.status ?? result.signal, verdict };
}

export function served(panel, options = {}) {
  const out = join(scratch('serve'), 'check.json');
  const argv = checkArgv(panel, out, options);
  const child = spawn(argv[0], [...argv.slice(1), '--serve'], { stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  const lines = createInterface({ input: child.stdout });
  const seen = [];
  const waiters = [];
  lines.on('line', (line) => {
    let value;
    try { value = JSON.parse(line); } catch { return; }
    const waiter = waiters.findIndex(({ match }) => match(value));
    if (waiter === -1) seen.push(value); else waiters.splice(waiter, 1)[0].resolve(value);
  });
  const exited = new Promise((resolve) => child.on('close', (status, signal) => resolve(status ?? signal)));
  const next = (match, ms = 15_000) => {
    const early = seen.findIndex(match);
    if (early !== -1) return Promise.resolve(seen.splice(early, 1)[0]);
    return new Promise((resolve) => {
      const entry = { match, resolve };
      waiters.push(entry);
      exited.then(() => { const at = waiters.indexOf(entry); if (at !== -1) { waiters.splice(at, 1); resolve(null); } });
      setTimeout(() => { const at = waiters.indexOf(entry); if (at !== -1) { waiters.splice(at, 1); resolve(null); } }, ms);
    });
  };
  const ask = async (command, match) => { child.stdin.write(`${JSON.stringify(command)}\n`); return next(match); };
  const close = async () => { child.stdin.end(); if (child.exitCode === null) child.kill('SIGTERM'); return exited; };
  return { child, next, ask, close, out: () => readOut(out), stderr: () => stderr };
}

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function listener() {
  let connections = 0;
  const server = createServer((socket) => { connections += 1; socket.destroy(); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { port: server.address().port, connections: () => connections, close: () => new Promise((resolve) => server.close(resolve)) };
}

const flatten = (node) => [node, ...(node?.children ?? []).flatMap(flatten)];

export function nodesPast(trees, area = AREA) {
  const [ax, ay, aw, ah] = area;
  return (trees ?? []).flatMap(flatten).filter((node) => {
    const [x, y, w, h] = node?.bounds ?? [];
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return false;
    return x < ax - 1 || y < ay - 1 || x + w > ax + aw + 1 || y + h > ay + ah + 1;
  });
}

export function judgeFaults(runs) {
  const failures = [];
  for (const fault of FAULTS) {
    const run = runs.find((candidate) => candidate.fault === fault);
    if (!run) { failures.push(`${fault}: no run`); continue; }
    const why = [];
    if (run.refusal == null) why.push('not refused');
    else if (!run.refusal.toLowerCase().includes(fault)) why.push(`refused with a message that doesn't say "${fault}": ${JSON.stringify(run.refusal)}`);
    else {
      const other = runs.find((candidate) => candidate.fault !== fault && candidate.refusal === run.refusal);
      if (other) why.push(`refused with the same message as ${other.fault}: ${JSON.stringify(run.refusal)}`);
    }
    if (run.happened) why.push(`it happened: ${run.happened}`);
    if (why.length) failures.push(`${fault}: ${why.join('; ')}`);
  }
  return failures;
}

export function judgeLayouts(runs) {
  return runs.flatMap(({ layout, status, violations, past }) => {
    const caught = status === 1 && (violations ?? []).some((violation) => violation.kind === 'outside_panel' || violation.kind === 'over_card');
    if (caught) return [];
    return [`${layout}: exit ${status}, not refused as outside_panel or over_card${past.length ? `, while ${past.length} of its nodes leave the panel, the first at ${JSON.stringify(past[0].bounds)}` : ''}`];
  });
}
