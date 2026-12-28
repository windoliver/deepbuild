import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

export type Line = { [key: string]: any };

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const NODE = process.execPath;
const CLI = join(REPO, 'packages/cli/dist/main.js');
const REPLY_MS = 30_000;

function deepHookMcp(): string[] {
  const bin = process.env.DEEP_BIN_DIR ? join(process.env.DEEP_BIN_DIR, 'deep-hook') : join(REPO, 'target/debug/deep-hook');
  if (!existsSync(bin)) throw Error(`BLOCKED: ${bin} is not built; run cargo build --locked -p deep-hook first`);
  return [bin, 'mcp'];
}

function deepMcp(): string[] {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is not built; run npm ci and npm run build --workspaces first`);
  return [NODE, CLI, 'mcp'];
}

const made: string[] = [];
const started: ChildProcessWithoutNullStreams[] = [];
afterAll(() => {
  for (const child of started.splice(0)) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  for (const path of made.splice(0)) rmSync(path, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

export interface Folder { home: string; worktree: string; checks: string[]; packs: string[] }

const word = (): string => randomBytes(4).toString('hex');

function installPack(home: string, file: string, id: string, version: string): string {
  const ref = `${id}@${version}`;
  writeFileSync(join(home, '.deepbuild', 'packs', file), JSON.stringify({ id, version, ref }));
  return ref;
}

export function backendFolder(): Folder {
  const root = realpathSync(mkdtempSync('/tmp/dh5331-'));
  made.push(root);
  const home = join(root, 'home');
  const worktree = join(root, `payments-${word()}`);
  const checks = ['unit', 'lint', `migrations_${word()}`];
  mkdirSync(join(worktree, '.deepbuild'), { recursive: true });
  writeFileSync(join(worktree, '.deepbuild', 'done.yaml'), [
    'claims:',
    '  done:',
    `    checks: [unit, ${checks[2]}]`,
    'checks:',
    ...checks.map((name) => `  ${name}: { type: command, run: "false" }`),
    '',
  ].join('\n'));
  mkdirSync(join(home, '.deepbuild', 'packs'), { recursive: true });
  mkdirSync(join(home, 'tmp'));
  const packs = [installPack(home, 'b.json', `acme.charts_${word()}`, '1.4.0'), installPack(home, 'a.json', `zeta.maps_${word()}`, '2.0.1')];
  return { home, worktree, checks, packs };
}

function sameEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|TMUX)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, TMPDIR: join(home, 'tmp'), XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`, LC_ALL: 'C' };
}

export class McpServer {
  private readonly waiting = new Map<number, (line: Line | undefined) => void>();
  private ids = 0;
  private stderr = '';

  private constructor(readonly name: string, private readonly child: ChildProcessWithoutNullStreams) {
    createInterface({ input: child.stdout }).on('line', (raw) => {
      let line: Line;
      try { line = JSON.parse(raw) as Line; } catch { return; }
      if (typeof line.id === 'number') this.waiting.get(line.id)?.(line);
    });
    child.stderr.setEncoding('utf8').on('data', (d: string) => { this.stderr = (this.stderr + d).slice(-2000); });
    child.on('close', () => { for (const settle of [...this.waiting.values()]) settle(undefined); });
  }

  static async open(name: string, argv: string[], folder: Folder): Promise<McpServer> {
    const child = spawn(argv[0]!, argv.slice(1), { cwd: folder.worktree, env: sameEnv(folder.home), stdio: ['pipe', 'pipe', 'pipe'] });
    started.push(child);
    const server = new McpServer(name, child);
    const reply = await server.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '2.1.0' } });
    if (!reply?.result) throw Error(`BLOCKED: ${name} did not answer initialize: ${JSON.stringify(reply)} ${server.stderr}`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    return server;
  }

  private request(method: string, params: Line): Promise<Line | undefined> {
    const id = ++this.ids;
    return new Promise((resolve) => {
      // deadline: a server that never answers gives undefined here, which every caller fails on; a reply settles at once and clears it
      const timer = setTimeout(() => settle(undefined), REPLY_MS);
      const settle = (line: Line | undefined) => { clearTimeout(timer); this.waiting.delete(id); resolve(line); };
      this.waiting.set(id, settle);
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  async listedUris(): Promise<string[]> {
    const reply = await this.request('resources/list', {});
    const resources = reply?.result?.resources;
    if (!Array.isArray(resources)) throw Error(`BLOCKED: ${this.name} did not answer resources/list: ${JSON.stringify(reply)} ${this.stderr}`);
    return resources.map((resource: Line) => String(resource.uri));
  }

  async read(uri: string): Promise<{ text: string | undefined; reply: string }> {
    const reply = await this.request('resources/read', { uri });
    const text = reply?.result?.contents?.[0]?.text;
    return { text: typeof text === 'string' ? text : undefined, reply: JSON.stringify(reply ?? null).slice(0, 300) };
  }
}

export async function bothServersIn(folder: Folder): Promise<{ hook: McpServer; node: McpServer }> {
  const node = await McpServer.open('deep mcp', deepMcp(), folder);
  const hook = await McpServer.open('deep-hook mcp', deepHookMcp(), folder);
  return { hook, node };
}

export const isServedPage = (uri: string): boolean => uri === 'deep://llms.txt' || uri.startsWith('deep://guides/') || uri.startsWith('deep://examples/');
