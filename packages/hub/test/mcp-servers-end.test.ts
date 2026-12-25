import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { toolLists } from '../src/mcp-servers.ts';

const SERVER = `
let buffer = '';
const out = (m) => JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n';
process.stdin.setEncoding('utf8').on('data', (chunk) => {
  buffer += chunk;
  let at;
  while ((at = buffer.indexOf('\\n')) >= 0) {
    const m = JSON.parse(buffer.slice(0, at));
    buffer = buffer.slice(at + 1);
    if (m.method === 'server/discover') process.stdout.write(out({ id: m.id, result: { supportedVersions: ['2026-07-28'], _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'late', version: '1.0.0' } } } }));
    if (m.method === 'tools/list') process.stdout.write(out({ id: m.id, result: { tools: [{ name: 'asked' }] } }) + out({ id: m.id + 1, result: { tools: [{ name: 'unasked' }] } }));
  }
});
`;

const home = process.env.HOME;
const made: string[] = [];
afterEach(() => {
  process.env.HOME = home;
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function listed(server: (dir: string) => object) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'mcp-end-')));
  made.push(dir);
  writeFileSync(join(dir, '.claude.json'), JSON.stringify({ mcpServers: { late: server(dir) } }));
  process.env.HOME = dir;
  return toolLists(dir);
}

it('keeps a list as it stood when the last page came, whatever follows it in the same chunk', async () => {
  const read = await listed((dir) => {
    writeFileSync(join(dir, 'server.mjs'), SERVER);
    return { command: process.execPath, args: [join(dir, 'server.mjs')] };
  });
  expect(read.map((l) => [l.server, l.tools.map((t) => t.name)])).toEqual([['late', ['asked']]]);
});

it('reads a server that ends before it lists its tools as unread at once, and says how it ended', async () => {
  const read = await listed(() => ({ command: '/usr/bin/false' }));
  expect(read.map((l) => l.unread)).toEqual(['it ended with exit 1 before it listed its tools']);
});
