import { constants, copyFileSync, chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { NODE, SECOND, cleanup, needBuild, serviceProgram, setUp, shown, tempDir, world, type World } from '../1359/helpers.ts';

afterAll(cleanup, 60 * SECOND);

const ID = '#1359.137e92eb';
const CLAUDE_ENTRY = "~/.claude.json's mcpServers.deepbuild";
const CODEX_ENTRY = "Codex's ~/.codex/config.toml [mcp_servers.deep]";

function brew(version: string, optTo?: string): { prefix: string; cellar: string; opt: string } {
  const prefix = join(tempDir(), 'homebrew');
  const cellar = join(prefix, 'Cellar', 'node', version, 'bin', 'node');
  mkdirSync(join(prefix, 'Cellar', 'node', version, 'bin'), { recursive: true });
  copyFileSync(NODE, cellar, constants.COPYFILE_FICLONE);
  chmodSync(cellar, 0o755);
  mkdirSync(join(prefix, 'opt'));
  if (optTo) {
    if (!existsSync(join(prefix, 'Cellar', 'node', optTo))) {
      const other = join(prefix, 'Cellar', 'node', optTo, 'bin', 'node');
      mkdirSync(dirname(other), { recursive: true });
      writeFileSync(other, `#!/bin/sh\ncase "$*" in *versions.node*) echo ${optTo} ;; *) echo v${optTo} ;; esac\n`);
      chmodSync(other, 0o755);
    }
    symlinkSync(`../Cellar/node/${optTo}`, join(prefix, 'opt', 'node'));
  }
  return { prefix, cellar, opt: join(prefix, 'opt', 'node', 'bin', 'node') };
}

interface McpEntry { command: unknown; args: unknown }

function claudeEntry(w: World): McpEntry | undefined {
  const claudeJson = JSON.parse(readFileSync(join(w.home, '.claude.json'), 'utf8')) as { mcpServers?: Record<string, { command?: unknown; args?: unknown }> };
  const server = claudeJson.mcpServers?.deepbuild;
  return server ? { command: server.command, args: server.args } : undefined;
}

function tomlStrings(raw: string): string[] {
  return [...raw.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((m) => (m[1] !== undefined ? (JSON.parse(`"${m[1]}"`) as string) : m[2]!));
}

function codexEntry(w: World): { entry: McpEntry | undefined; text: string } {
  const file = join(w.home, '.codex', 'config.toml');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const header = /^[ \t]*\[[ \t]*mcp_servers\.deep[ \t]*\][ \t]*$/m.exec(text);
  if (!header) return { entry: undefined, text };
  const after = text.slice(header.index + header[0].length);
  const next = /^[ \t]*\[/m.exec(after);
  const table = next ? after.slice(0, next.index) : after;
  const command = /^[ \t]*command[ \t]*=[ \t]*(.*)$/m.exec(table);
  const args = /^[ \t]*args[ \t]*=[ \t]*\[([\s\S]*?)\]/m.exec(table);
  return { entry: { command: command ? tomlStrings(command[1]!)[0] : undefined, args: args ? tomlStrings(args[1]!) : undefined }, text };
}

function sameFile(a: string, b: string): boolean {
  try { return realpathSync(a) === realpathSync(b); } catch { return false; }
}

function nodePathsIn(entry: McpEntry, nodes: readonly string[]): string[] {
  const words = [entry.command, ...(Array.isArray(entry.args) ? entry.args : [])].filter((word): word is string => typeof word === 'string');
  return words.filter((word) => /(^|\/)node(@[^/]*)?$/.test(word) || nodes.some((node) => word === node || sameFile(word, node)));
}

function expectRunsDeepHookMcp(label: string, entry: McpEntry | undefined, nodes: readonly string[], context: string): void {
  expect.soft(entry, `${label} is missing, so it doesn't run deep-hook mcp: ${context}`).toBeDefined();
  if (!entry) return;
  const shownEntry = JSON.stringify(entry);
  expect.soft(typeof entry.command === 'string' ? basename(entry.command) : entry.command, `${label} must run deep-hook; it runs ${shownEntry}`).toBe('deep-hook');
  expect.soft(typeof entry.command === 'string' && existsSync(entry.command), `${label}'s program must be a deep-hook that exists; it is ${shownEntry}`).toBe(true);
  expect.soft(entry.args, `${label} must give deep-hook the args ["mcp"]; it is ${shownEntry}`).toEqual(['mcp']);
  expect.soft(nodePathsIn(entry, nodes), `${label} must name no Node path; it is ${shownEntry}`).toEqual([]);
}

function expectBothEntriesRunDeepHookMcp(w: World, nodes: readonly string[]): void {
  expectRunsDeepHookMcp(CLAUDE_ENTRY, claudeEntry(w), nodes, readFileSync(join(w.home, '.claude.json'), 'utf8').slice(0, 1500));
  const codex = codexEntry(w);
  expectRunsDeepHookMcp(CODEX_ENTRY, codex.entry, nodes, codex.text.slice(0, 1500));
}

async function setUpUnder(node: string): Promise<World> {
  needBuild();
  const w = world();
  mkdirSync(join(w.home, '.codex'));
  const r = await setUp(w, { node });
  if (!existsSync(join(w.home, '.claude.json'))) throw Error(`deep setup under ${node} wrote no ~/.claude.json: ${shown(r)}`);
  return w;
}

describe(`${ID} the Node path setup writes, and the MCP entries that name none`, () => {
  it(`${ID} under a Homebrew Node whose opt link runs the same Node, the opt path in the login service, and both MCP entries run deep-hook mcp naming no Node path`, async () => {
    const { cellar, opt } = brew('24.22.0', '24.22.0');
    const w = await setUpUnder(cellar);
    expect.soft(serviceProgram(w).argv[0], `the login service ${serviceProgram(w).file} must start ${opt}, which brew upgrade keeps`).toBe(opt);
    expectBothEntriesRunDeepHookMcp(w, [NODE, cellar, opt]);
  }, 300 * SECOND);

  it(`${ID} under a Node outside Homebrew, the Node's own path in the login service, and both MCP entries run deep-hook mcp naming no Node path`, async () => {
    const w = await setUpUnder(NODE);
    expect.soft(serviceProgram(w).argv[0], `the login service ${serviceProgram(w).file} must start ${NODE}`).toBe(NODE);
    expectBothEntriesRunDeepHookMcp(w, [NODE]);
  }, 300 * SECOND);

  it(`${ID} under a Homebrew Node whose opt link runs another version, the Node's own path in the login service, and both MCP entries run deep-hook mcp naming no Node path`, async () => {
    const { cellar, opt } = brew('24.22.0', '25.0.0');
    const w = await setUpUnder(cellar);
    expect.soft(serviceProgram(w).argv[0], `the login service ${serviceProgram(w).file} must start ${cellar}, the Node setup ran under`).toBe(cellar);
    expectBothEntriesRunDeepHookMcp(w, [NODE, cellar, opt]);
  }, 300 * SECOND);
});
