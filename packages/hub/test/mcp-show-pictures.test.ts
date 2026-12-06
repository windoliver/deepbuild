import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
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

  const hub = net.createServer((sock) => {
    let greeted = false;
    let buffer = '';
    sock.on('error', () => undefined);
    sock.write('{"v":1,"hello":"hub"}\n');
    sock.setEncoding('utf8').on('data', (text: string) => {
      buffer += text;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, end)) as { id?: string; method?: string };
        buffer = buffer.slice(end + 1);
        if (!greeted) { greeted = true; sock.write('{"v":1,"role":"mcp"}\n'); } else if (message.method === 'mcp.call') sock.write(`${JSON.stringify({ v: 1, id: message.id, result: reply })}\n`);
      }
    });
  });
  hub.listen(join(dir, '.deepbuild', 'hub.sock'));
  await once(hub, 'listening');

  const mcp = spawn(process.execPath, [CLI, 'mcp'], { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
  undo.push(() => { mcp.kill('SIGKILL'); hub.close(); });
  let stderr = '';
  mcp.stderr.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
  let out = '';
  const answered = new Promise<{ result: { isError: boolean; content: { type: string; data?: string; mimeType?: string; text?: string }[]; structuredContent: unknown } }>((resolve) => {
    mcp.stdout.setEncoding('utf8').on('data', (text: string) => {
      out += text;
      const end = out.indexOf('\n');
      if (end >= 0) resolve(JSON.parse(out.slice(0, end)));
    });
  });
  mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'deep_show', arguments: { doc: '01JB4867D00000000000000001', include: ['pixels'] } } })}\n`);
  const { result } = await answered;

  expect(result.isError, `deep mcp's stderr: ${stderr}`).toBe(false);
  expect(result.structuredContent).toEqual(reply);
  expect(JSON.parse(result.content[0]!.text!)).toEqual(reply);
  expect(result.content.slice(1)).toEqual([{ type: 'image', data: picture.toString('base64'), mimeType: 'image/png' }]);
}, 20_000);
