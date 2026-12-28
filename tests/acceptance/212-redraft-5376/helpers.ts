import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };
const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');

export const AC2 = '#212.8e179ad7';
export const BUDGETS = '#212.bc3751ef';

const AGENTS = 8000;
export const BLOCKS = 8;
export const STEPS = 600;
const BUDGET_FUEL = 1_500_000;
const BLOCK_FUEL = 1_000_000;
const PER_BLOCK = AGENTS / BLOCKS;
const MEMORY_BYTES = 64 * 65536;
const WRITES_AT = 131072;
const AGENTS_AT = 262144;
const STRIDE = 16000;
const GRID_AT = 393216;
const SCRATCH_AT = 458752;
const SCRATCH_BYTES = 16384;

const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };
export const inconclusive = (why: string): never => { throw Error(`INCONCLUSIVE: ${why}; this is not a pass`); };
const invalid = (why: string): never => { throw Error(`INVALID: ${why}; this is not a pass`); };

const sha256 = (bytes: string | Buffer): string => createHash('sha256').update(bytes).digest('hex');

function crowdPiece(): JsonObject {
  const text = readFileSync(join(HERE, 'crowd.wat'), 'utf8');
  const held = (JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')) as { crowd: { wat_sha256: string; wasm_base64: string } }).crowd;
  if (held.wat_sha256 !== sha256(text)) invalid('programs.json holds no bytes assembled from crowd.wat as it stands; run node tests/acceptance/212-redraft-5376/assemble.mjs');
  const sha = sha256(Buffer.from(held.wasm_base64, 'base64'));
  const parallel = { blocks: BLOCKS, out: [{ at: 'agents_at', stride: STRIDE }], scratch: [{ at: 'scratch_at', bytes: SCRATCH_BYTES }], fuel: BLOCK_FUEL };
  const crowd = { kind: 'logic@1', params: { program: sha, writes: { pos: { type: 'vec2', count: AGENTS } }, budget: { fuel: BUDGET_FUEL, memory: 4 }, parallel } };
  return { seed: 212, class: 'showpiece', assets: { [sha]: held.wasm_base64 }, items: { crowd } };
}

const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
function cargoEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  delete env['CARGO_TARGET_DIR'];
  return env;
}

let built: string | undefined;
export function releaseLogic(): string {
  if (built) return built;
  const run = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-logic', '--bin', 'deep-logic'], { cwd: REPO, env: cargoEnv(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.error || run.status !== 0) blocked(`cargo build --locked --release -p deep-logic failed: ${run.error?.message ?? run.stderr.slice(-3000)}`);
  const bin = join(REPO, 'target', 'release', 'deep-logic');
  try { accessSync(bin, constants.X_OK); } catch { blocked(`no deep-logic at ${bin} after its build`); }
  built = bin;
  return bin;
}

function logicAnswers(args: string[], calls: JsonObject[], ms: number): JsonObject[] {
  const ran = spawnSync(releaseLogic(), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2048 * 1024 * 1024, timeout: ms, killSignal: 'SIGKILL' });
  const what = `deep-logic ${args.join(' ')}`;
  if ((ran.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') inconclusive(`${what} didn't answer within ${Math.round(ms / 1000)} s and was stopped`);
  if (ran.error) blocked(`${what} couldn't run: ${ran.error.message}`);
  expect(ran.status, `${what} exits 0; stderr: ${(ran.stderr ?? '').slice(-1500)}`).toBe(0);
  const replies = (ran.stdout ?? '').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Json);
  expect(replies.length, `${what} answers each of its ${calls.length} calls once`).toBe(calls.length);
  return replies.map((r, i) => {
    expect(isObject(r), `${what}: reply ${i} is an object`).toBe(true);
    return r as JsonObject;
  });
}

type Form = 'one_instance' | 'worker_buffers';
type Order = 'ascending' | 'descending' | { shuffle: number };
export interface Variant { name: string; form: Form; threads: number; order: Order }

const bakeCall = (steps: number, threads: number, order: Order, peek: boolean): JsonObject => ({
  call: 'bake', piece: crowdPiece(), track: [], steps, threads, block_order: order as Json, arrays: [],
  ...(peek ? { peek: [{ item: 'crowd', at: 0, len: MEMORY_BYTES }] } : {}),
});

export function bakeOf(variant: Variant, steps: number, peek: boolean): JsonObject {
  const [reply] = logicAnswers(['--verdict', variant.form], [bakeCall(steps, variant.threads, variant.order, peek)], 600_000);
  expect(reply!['ok'], `${variant.name}: the bake runs: ${JSON.stringify(reply).slice(0, 800)}`).toBe(true);
  expect(reply!['traps'], `${variant.name}: no step of the crowd traps`).toEqual([]);
  expect(reply!['host'], `${variant.name}: the bake ran as asked`).toMatchObject({ form: variant.form, threads: variant.threads, block_order: variant.order as Json });
  return reply!;
}

export interface Hashes { steps: string[]; deep: { step: number; hash: string }[]; orders: number[][] }

export function hashesOf(reply: JsonObject, what: string): Hashes {
  const rows = reply['steps'] as JsonObject[];
  expect(rows.length, `${what}: one record a step`).toBe(STEPS);
  const crowd = rows.map((r) => (r['items'] as JsonObject)['crowd'] as JsonObject);
  const deep = ((reply['checkpoints'] as JsonObject)['crowd'] as JsonObject[]).map((c) => ({ step: c['step'] as number, hash: c['deep_hash'] as string }));
  return { steps: crowd.map((c) => c['hash'] as string), deep, orders: crowd.map((c) => (c['order'] as number[] | undefined) ?? []) };
}

export type Split = { step: number; by: 'step' | 'deep'; theirs: string; ours: string };

export function firstSplit(reference: Hashes, run: Hashes): Split | null {
  for (let k = 0; k < STEPS; k++) {
    if (run.steps[k] !== reference.steps[k]) return { step: k, by: 'step', theirs: String(run.steps[k]), ours: reference.steps[k]! };
  }
  const at = Math.max(reference.deep.length, run.deep.length);
  for (let i = 0; i < at; i++) {
    const a = reference.deep[i], b = run.deep[i];
    if (a?.step !== b?.step || a?.hash !== b?.hash) return { step: Math.min(a?.step ?? Infinity, b?.step ?? Infinity), by: 'deep', theirs: `${b?.hash} at checkpoint ${b?.step}`, ours: `${a?.hash} at checkpoint ${a?.step}` };
  }
  return null;
}

export const stepsToSee = (split: Split): number => (split.by === 'step' ? split.step + 1 : split.step);

export function memoryOf(reply: JsonObject): Buffer {
  const peeks = reply['peeks'] as JsonObject[];
  return Buffer.from(String(peeks[0]!['hex']), 'hex');
}

export function firstByte(reference: Buffer, run: Buffer): string {
  const end = Math.min(reference.length, run.length);
  let at = 0;
  while (at < end && reference[at] === run[at]) at++;
  if (at === end) return reference.length === run.length ? 'no byte of memory differs' : `memory is ${run.length} bytes where the reference has ${reference.length}`;
  const where = blockAt(at);
  return `first byte that differs: ${at} (0x${run[at]!.toString(16).padStart(2, '0')} where the reference has 0x${reference[at]!.toString(16).padStart(2, '0')}), ${where}`;
}

function blockAt(at: number): string {
  if (at >= WRITES_AT && at < WRITES_AT + AGENTS * 16) {
    const agent = Math.floor((at - WRITES_AT) / 16);
    return `pos of agent ${agent} in the write region, which join copies from block ${Math.floor(agent / PER_BLOCK)}'s slice`;
  }
  if (at >= AGENTS_AT && at < AGENTS_AT + AGENTS * 16) {
    const agent = Math.floor((at - AGENTS_AT) / 16);
    return `agent ${agent} in the out region, block ${Math.floor((at - AGENTS_AT) / STRIDE)}'s slice`;
  }
  if (at >= GRID_AT && at < GRID_AT + 32768) return 'the grid step(k) builds';
  if (at >= SCRATCH_AT && at < SCRATCH_AT + SCRATCH_BYTES) return 'the scratch region';
  return 'outside every region the fixture uses';
}

const CHROME = process.env['CHROME_BIN'] ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PAGE_HTML = `<!doctype html><meta charset="utf-8"><title>#212 web player</title><script type="module">
const post = (body) => fetch('/results', { method: 'POST', body: JSON.stringify(body) });
try {
  const runner = await import('/runner.mjs');
  const request = await (await fetch('/request.json')).json();
  let reply;
  try {
    const r = await runner.bake(request);
    reply = { ok: r.ok, traps: r.traps, checkpoints: r.checkpoints, peeks: r.peeks, steps: (r.steps || []).map((s) => ({ step: s.step, items: s.items })) };
  } catch (e) { reply = { ok: false, code: 'runner_threw', message: String((e && e.stack) || e) }; }
  await post({ userAgent: navigator.userAgent, reply });
} catch (e) { await post({ userAgent: navigator.userAgent, error: String((e && e.stack) || e) }); }
</script>`;

export async function bakeInWebPlayer(steps: number, peek: boolean, ms: number): Promise<JsonObject> {
  if (!existsSync(CHROME)) blocked(`no headless Chrome at ${CHROME} (set CHROME_BIN); the web player's engine runs there`);
  const plan = { call: 'web_plan', piece: crowdPiece(), track: [], steps, ...(peek ? { peek: [{ item: 'crowd', at: 0, len: MEMORY_BYTES }] } : {}) };
  const [planned, runner] = logicAnswers([], [plan, { call: 'web_runner' }], 600_000);
  expect(planned!['ok'], `web_plan gives the web player's request: ${JSON.stringify(planned).slice(0, 800)}`).toBe(true);
  const request = JSON.stringify(planned!['request']);
  const source = String(runner!['source']);
  const profile = mkdtempSync(join(tmpdir(), 'deep-212-5376-chrome-'));
  let settle: (v: JsonObject) => void = () => undefined;
  const posted = new Promise<JsonObject>((done) => { settle = done; });
  const server = createServer((req, res) => {
    const url = req.url ?? '/';
    if (req.method === 'POST' && url === '/results') {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => {
        res.end('ok');
        const body = Buffer.concat(parts).toString('utf8');
        try { settle(JSON.parse(body) as JsonObject); } catch { settle({ error: `unreadable post: ${body.slice(0, 500)}` }); }
      });
      return;
    }
    const send = (type: string, text: string): void => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(text); };
    if (url === '/' || url === '/index.html') send('text/html', PAGE_HTML);
    else if (url === '/runner.mjs') send('text/javascript', source);
    else if (url === '/request.json') send('application/json', request);
    else { res.writeHead(404); res.end(); }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const port = (server.address() as AddressInfo).port;
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--use-mock-keychain', '--password-store=basic', '--disable-background-networking', '--disable-component-update',
    `--user-data-dir=${profile}`, `http://127.0.0.1:${port}/`], { detached: true, stdio: 'ignore' });
  let timer: NodeJS.Timeout | undefined;
  try {
    const late = new Promise<JsonObject>((done) => { timer = setTimeout(() => done({ late: true }), ms); });
    const out = await Promise.race([posted, late]);
    if (out['late'] === true) inconclusive(`headless Chrome posted no reply within ${Math.round(ms / 1000)} s and was stopped`);
    expect(out['error'] ?? null, 'the web player page runs in headless Chrome').toBeNull();
    const reply = out['reply'] as JsonObject;
    expect(reply['ok'], `the web player bakes the crowd: ${JSON.stringify(reply).slice(0, 800)}`).toBe(true);
    expect(reply['traps'], 'no step of the crowd traps in the web player').toEqual([]);
    return reply;
  } finally {
    if (timer) clearTimeout(timer);
    if (chrome.pid) { try { process.kill(-chrome.pid, 'SIGKILL'); } catch {} }
    await new Promise<void>((done) => server.close(() => done()));
    rmSync(profile, { recursive: true, force: true });
  }
}
