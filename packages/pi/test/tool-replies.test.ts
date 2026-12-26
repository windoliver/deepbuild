import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

type Obj = Record<string, any>;
const { default: deepbuild } = (await import(new URL('../dist/index.js', import.meta.url).href)) as { default(pi: Obj): void };
type Tool = { name: string; execute(id: string, params: Obj): Promise<{ content: Obj[] }> };
const HOME = process.env.HOME;
const ends: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0).reverse()) await end();
  process.env.HOME = HOME;
});

async function toolsOver(answer: (tool: string) => Obj): Promise<{ root: string; tool(name: string): Tool }> {
  const home = mkdtempSync(join(tmpdir(), 'pi-replies-'));
  const root = join(home, '.deepbuild');
  mkdirSync(root);
  process.env.HOME = home;
  const hub = net.createServer((socket) => {
    let buffer = '';
    socket.on('error', () => undefined).write('{"v":1,"hub":true}\n');
    socket.setEncoding('utf8').on('data', (chunk: string) => {
      const lines = (buffer + chunk).split('\n');
      buffer = lines.pop()!;
      for (const text of lines) {
        const asked = JSON.parse(text) as Obj;
        if (asked.hello) socket.write('{"v":1,"role":"mcp"}\n');
        else if (asked.event) socket.write(`${JSON.stringify({ v: 1, ack: asked.id, hold_until_ms: null })}\n${JSON.stringify({ v: 1, exit: 0, stderr: '', stdout: '' })}\n`);
        else if (asked.method === 'mcp.call') socket.write(`${JSON.stringify({ v: 1, id: asked.id, ...answer(asked.params.tool) })}\n`);
      }
    });
  });
  await new Promise<void>((done) => hub.listen(join(root, 'hub.sock'), done));
  const handlers = new Map<string, (event: Obj, ctx: Obj) => unknown>();
  const tools = new Map<string, Tool>();
  deepbuild({ on: (event: string, handler: never) => void handlers.set(event, handler), registerTool: (tool: Obj) => void tools.set(tool.name, tool as Tool), sendUserMessage: () => undefined });
  const ctx = { cwd: home, ui: { notify: () => undefined }, isIdle: () => true, hasPendingMessages: () => false, sessionManager: { getSessionId: () => 's1', getSessionFile: () => join(home, 's1.jsonl') } };
  await handlers.get('session_start')!({ reason: 'startup' }, ctx);
  ends.push(() => rmSync(home, { recursive: true, force: true }), () => void hub.close(), () => handlers.get('session_shutdown')!({ reason: 'quit' }, ctx) as Promise<unknown>);
  return { root, tool: (name) => tools.get(name)! };
}

it('a refused call carries the next call the hub names', async () => {
  const next = { tool: 'deep_search', example_args: { query: 'invoice rounding' } };
  const { tool } = await toolsOver(() => ({ error: { code: 'missing_field', remediation: 'Give query.' }, next }));
  const refused = await tool('deep_search').execute('1', {}).then(() => 'not refused', (error: Error) => error.message);
  expect(JSON.parse(refused)).toEqual({ code: 'missing_field', remediation: 'Give query.', next });
});

it('deep_show hands the agent the pictures it drew, each once', async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('drawn')]);
  const sha256 = createHash('sha256').update(png).digest('hex');
  const { root, tool } = await toolsOver(() => ({ result: { outcome: 'shown', snapshots: [{ sha256 }, { sha256 }, { sha256: 'f'.repeat(64) }] } }));
  mkdirSync(join(root, 'evidence', sha256.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, 'evidence', sha256.slice(0, 2), sha256.slice(2)), png);
  const { content } = await tool('deep_show').execute('1', {});
  expect(content.slice(1)).toEqual([{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }]);
});
