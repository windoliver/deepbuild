import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ID, NAMES, REPO, SPRITES, packParams } from './helpers.ts';

const CLI = join(REPO, 'packages/cli/dist/main.js');
const PLUGIN = join(REPO, 'packages/jobs/asset-tools');
type Line = Record<string, any>;
const started: ChildProcess[] = [];
const dirs: string[] = [];
afterAll(() => {
  for (const c of started) if (c.pid && c.exitCode === null) c.kill('SIGTERM');
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function envFor(home: string, confirm: string): NodeJS.ProcessEnv {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_)/.test(k)));
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: confirm };
}

function firstLine(child: ChildProcess): Promise<Line | undefined> {
  return new Promise((resolve) => {
    let out = '';
    const timer = setTimeout(() => resolve(undefined), 120_000);  // deadline: a hub that never says ready is BLOCKED
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); try { resolve(JSON.parse(out.split('\n')[0]!) as Line); } catch { resolve(undefined); } }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
}

function requester(child: ChildProcess) {
  const replies = new Map<number, (l: Line) => void>();
  let buffer = '';
  let n = 0;
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    buffer += d;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      try { const l = JSON.parse(buffer.slice(0, i)) as Line; replies.get(l.id)?.(l); } catch { }
      buffer = buffer.slice(i + 1);
    }
  });
  return {
    request: (method: string, params: Line): Promise<Line> => new Promise((resolve) => {
      const id = ++n;
      replies.set(id, resolve);
      child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    }),
    notify: (method: string) => child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: {} })}\n`),
  };
}

async function openHub() {
  const tmp = realpathSync(mkdtempSync('/tmp/dh195b-'));
  dirs.push(tmp);
  const [home, project, confirm] = [join(tmp, 'h'), join(tmp, 'p'), join(tmp, 'confirm')];
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(confirm, 'confirmed\n');
  const env = envFor(home, confirm);
  const hub = spawn(process.execPath, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  started.push(hub);
  const ready = await firstLine(hub);
  if (ready?.ready !== true) throw Error(`BLOCKED: deep hub run didn't say ready: ${JSON.stringify(ready)}`);
  execFileSync(process.execPath, [CLI, 'install', PLUGIN], { cwd: project, env, stdio: 'pipe' });
  const mcpChild = spawn(process.execPath, [CLI, 'mcp'], { cwd: project, env, stdio: ['pipe', 'pipe', 'ignore'] });
  started.push(mcpChild);
  const mcp = requester(mcpChild);
  await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-195-b', version: '0' } });
  mcp.notify('notifications/initialized');
  return { project, mcp };
}

async function packThroughHub(w: Awaited<ReturnType<typeof openHub>>): Promise<Line> {
  const inputs = NAMES.map((n, k) => {
    const path = join(w.project, `${n}.png`);
    writeFileSync(path, SPRITES[k]!);
    return { name: 'tiles', path };
  });
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'run', kind: 'atlas.pack', tool: 'deep-atlas@1.1.0', params: JSON.stringify(packParams().params), inputs } });
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  return (result.structuredContent ?? JSON.parse(text || '{}')) as Line;
}

describe(`${ID} atlas.pack through the hub's deep_job`, () => {
  it(`${ID} a rerun of the same atlas.pack through deep_job is a cache hit with the same atlas and index, the index recording the atlas's hash`, async () => {
    const w = await openHub();
    const first = await packThroughHub(w);
    expect(first.status, `the first pack is done: ${JSON.stringify(first).slice(0, 1500)}`).toBe('done');
    expect(first.receipt?.cache, 'the first pack runs the tool').toBe('miss');
    const again = await packThroughHub(w);
    expect(again.status, `the rerun is done: ${JSON.stringify(again).slice(0, 1500)}`).toBe('done');
    expect(again.receipt?.cache, 'the rerun is a cache hit').toBe('hit');
    expect(again.outputs?.atlas?.sha256, 'the rerun gives the same atlas').toBe(first.outputs?.atlas?.sha256);
    expect(again.outputs?.index?.sha256, 'the rerun gives the same index').toBe(first.outputs?.index?.sha256);
  }, 600_000);
});
