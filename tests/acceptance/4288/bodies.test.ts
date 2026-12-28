import { existsSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { AC2, COPY, LINK, MINUTE, NODE, baseBytes, blocked, cleanup, makeWorld, plantedFailure, run, shown, writePlanted, type World } from './helpers.ts';

afterEach(cleanup);

interface Invocation { script: string; args: (w: World) => string[] }
interface Seen { status: number | null; signal: string | null; stdout: string; stderr: string; removed?: boolean }

const INVOCATIONS: Invocation[] = [
  { script: 'affected.mjs', args: () => ['--list'] },
  { script: 'agent-eval.mjs', args: () => [] },
  { script: 'app-copy-lint.mjs', args: () => ['confirm'] },
  { script: 'bays.mjs', args: () => [] },
  { script: 'budget-table.mjs', args: () => [] },
  { script: 'canvas-skill.mjs', args: () => ['--check'] },
  { script: 'config-eval.mjs', args: () => [] },
  { script: 'known-failures-record.mjs', args: () => [] },
  { script: 'lifecycle.mjs', args: () => [] },
  { script: 'player-sets.mjs', args: (w) => ['--root', w.empty] },
  { script: 'player-shaders.mjs', args: (w) => ['--root', w.empty] },
  { script: 'proof-binaries.mjs', args: () => [] },
  { script: 'shards.mjs', args: (w) => [w.empty, '1'] },
  { script: 'skill.mjs', args: () => [] },
  { script: 'throttle.mjs', args: () => [] },
  { script: 'throttle.mjs', args: () => ['load', '--x'] },
  { script: 'tool-load.mjs', args: () => [] },
  { script: 'train.mjs', args: () => [] },
  { script: 'verdict-proofs.mjs', args: () => ['nope'] },
];

const ARMED = `const once = process.once.bind(process), on = process.on.bind(process);
const told = (event) => { if (event === 'disconnect' && process.connected) process.send('armed'); };
process.once = (event, listener) => { const self = once(event, listener); told(event); return self; };
process.on = (event, listener) => { const self = on(event, listener); told(event); return self; };
process.addListener = process.on;
`;

const sameText = (w: World, text: string): string => text.replaceAll(w.link, w.copy).replaceAll(LINK, COPY);

function watchedRun(w: World, script: string, side: string): Promise<Seen> {
  const preload = join(w.dir, 'armed.mjs');
  if (!existsSync(preload)) writeFileSync(preload, ARMED);
  const folder = join(w.dir, `watched-${side}`);
  writePlanted(join(folder, 'held'), 'a run directory the watcher removes when its parent goes\n');
  return new Promise((resolve, reject) => {
    const child = spawn(NODE, ['--import', pathToFileURL(preload).href, script, folder], { cwd: w.empty, env: w.env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], timeout: 2 * MINUTE, killSignal: 'SIGKILL' });
    let stdout = '', stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (text: string) => { stdout += text; });
    child.stderr!.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
    child.on('message', (message) => { if (message === 'armed' && child.connected) child.disconnect(); });
    child.once('error', (error) => reject(Error(`BLOCKED: node could not start ${script}: ${error.message}`)));
    child.once('exit', (status, signal) => resolve({ status, signal, stdout, stderr: stderr.replaceAll(folder, '<watched>'), removed: !existsSync(folder) }));
  });
}

async function startedBy(w: World, root: string, side: string, { script, args }: Invocation): Promise<Seen> {
  const path = join(root, 'scripts', script);
  if (script === 'proof-binaries.mjs') return watchedRun(w, path, side);
  const ran = await run(NODE, [path, ...args(w)], w.env, w.empty);
  return { status: ran.status, signal: ran.signal, stdout: sameText(w, ran.stdout), stderr: sameText(w, ran.stderr) };
}

const ranItsBody = (seen: Seen, script: string): boolean => (script === 'proof-binaries.mjs' ? seen.removed === true : seen.status !== 0 || Boolean(seen.stdout || seen.stderr));

async function inTurns<T, R>(items: readonly T[], width: number, each: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < items.length) { const at = next++; out[at] = await each(items[at]!); }
  }));
  return out;
}

async function eachScriptByBothPaths(plant?: (copy: string) => void): Promise<void> {
  const w = makeWorld(plant);
  const sides = await inTurns(INVOCATIONS, 4, async (invocation) => {
    const real = await startedBy(w, w.copy, 'real', invocation);
    const linked = await startedBy(w, w.link, 'link', invocation);
    return { invocation, real, linked };
  });
  const named = (invocation: Invocation): string => `scripts/${invocation.script} ${invocation.args(w).join(' ')}`.trim();
  for (const { invocation, real } of sides) {
    if (!ranItsBody(real, invocation.script)) blocked(`${shown(named(invocation))} by its real path showed no sign of running its body (${shown(JSON.stringify(real))}), so comparing it through the link proves nothing; pick another invocation`);
  }
  const differ = sides.filter(({ real, linked }) => JSON.stringify(real) !== JSON.stringify(linked));
  const detail = differ.map(({ invocation, real, linked }) => `${named(invocation)}: by its real path ${shown(JSON.stringify(real), 300)}, through the link ${shown(JSON.stringify(linked), 300)}`).join('; ');
  expect(differ.map(({ invocation }) => invocation.script), `${AC2} started through a link, these scripts didn't print the same lines and exit with the same status as by their real path, differ: ${JSON.stringify([...new Set(differ.map(({ invocation }) => invocation.script))])}: ${detail}`).toEqual([]);
}

async function baysThroughTheLink(): Promise<void> {
  const w = makeWorld();
  const usage = 'BLOCKED bays: usage: bays.mjs <base|change> -- <command>';
  for (const root of [w.copy, w.link]) {
    const ran = await run(NODE, [join(root, 'scripts', 'bays.mjs')], w.env, w.empty);
    const said = shown(JSON.stringify(ran));
    expect(ran.stdout.split('\n'), `${AC2} node ${shown(root)}/scripts/bays.mjs with no arguments prints its usage line: ${said}`).toContain(usage);
    expect(ran.status, `${AC2} node ${shown(root)}/scripts/bays.mjs with no arguments exits 2: ${said}`).toBe(2);
  }
}

describe(`${AC2} each of the eighteen scripts does the same through a link as by its real path`, () => {
  it(`${AC2} through the link, node scripts/bays.mjs with no arguments prints its usage line and exits 2, as by its real path`, baysThroughTheLink, 2 * MINUTE);

  it(`${AC2} through the link, affected.mjs --list and each of the other scripts for its named invocation print the same lines and exit with the same status as by the real path`, () => eachScriptByBothPaths(), 6 * MINUTE);

  it(`${AC2} (wrong program) a planted verdict-proofs.mjs that keeps the base's comparison skips its body through the link and fails, naming verdict-proofs.mjs alone`, async () => {
    const right = await plantedFailure(() => eachScriptByBothPaths());
    if (right) blocked(`the right program fails this criterion itself, so its wrong program proves nothing: ${right.slice(0, 400)}`);
    const planted = baseBytes('scripts/verdict-proofs.mjs');
    const failure = await plantedFailure(() => eachScriptByBothPaths((copy) => writePlanted(join(copy, 'scripts', 'verdict-proofs.mjs'), planted)));
    expect(failure).toMatch(/differ: \["verdict-proofs\.mjs"\]/);
  }, 12 * MINUTE);
});
