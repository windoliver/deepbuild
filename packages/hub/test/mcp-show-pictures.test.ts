import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { deepMcp, mcpHub } from './mcp-stand-in.js';

const undo: (() => void)[] = [];
afterEach(() => { for (const step of undo.splice(0).reverse()) step(); });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('IHDR drawn frame')]);

it('deep_show hands the agent each stored PNG snapshot its reply names as an image, and nothing for a hash the store lacks or a file that is no PNG', async () => {
  const dir = realpathSync(mkdtempSync('/tmp/mcp-pics-'));
  undo.push(() => rmSync(dir, { recursive: true, force: true }));
  const store = (bytes: Buffer) => {
    const sha = createHash('sha256').update(bytes).digest('hex');
    mkdirSync(join(dir, '.deepbuild', 'evidence', sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(dir, '.deepbuild', 'evidence', sha.slice(0, 2), sha.slice(2)), bytes);
    return sha;
  };
  const picture = PNG;
  const drawn = store(picture);
  const notPng = store(Buffer.from('{"issues":[]}'));
  const missing = 'f'.repeat(64);
  const reply = { rev: 1, outcome: 'presented', issues: [], snapshots: [drawn, drawn, notPng, missing].map((sha256) => ({ sha256, w: 2, h: 2 })) };

  const hub = mcpHub(dir, (message, sock) => { if (message.method === 'mcp.call') sock.write(`${JSON.stringify({ v: 1, id: message.id, result: reply })}\n`); });
  await once(hub, 'listening');

  const mcp = deepMcp(dir);
  undo.push(() => { mcp.child.kill('SIGKILL'); hub.close(); });
  let out = '';
  const answered = new Promise<{ result: { isError: boolean; content: { type: string; data?: string; mimeType?: string; text?: string }[]; structuredContent: unknown } }>((resolve) => {
    mcp.child.stdout.setEncoding('utf8').on('data', (text: string) => {
      out += text;
      const end = out.indexOf('\n');
      if (end >= 0) resolve(JSON.parse(out.slice(0, end)));
    });
  });
  mcp.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'deep_show', arguments: { doc: '01JB4867D00000000000000001', include: ['pixels'] } } })}\n`);
  const { result } = await answered;

  expect(result.isError, `deep mcp's stderr: ${mcp.stderr}`).toBe(false);
  expect(result.structuredContent).toEqual(reply);
  expect(JSON.parse(result.content[0]!.text!)).toEqual(reply);
  expect(result.content.slice(1)).toEqual([{ type: 'image', data: picture.toString('base64'), mimeType: 'image/png' }]);
}, 20_000);
