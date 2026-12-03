import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));
const undo: (() => void)[] = [];
afterEach(() => { for (const step of undo.splice(0).reverse()) step(); });

it('a hub line that is JSON but no object (#4407) fails the call in flight as not to be repeated unchecked, and the next call reconnects', async () => {
  const dir = realpathSync(mkdtempSync('/tmp/mcp-line-'));
  undo.push(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, '.deepbuild'));
  const calls: { sock: net.Socket; id: string }[] = [];
  let seen = () => {};
  const hub = net.createServer((sock) => {
    let greeted = false;
    let buffer = '';
    sock.on('error', () => undefined);
    sock.write('{"v":1,"hello":"hub"}\n');
    sock.setEncoding('utf8').on('data', (text: string) => {
      buffer += text;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, end)) as { id?: string };
        buffer = buffer.slice(end + 1);
        if (!greeted) { greeted = true; sock.write('{"v":1,"role":"mcp"}\n'); } else { calls.push({ sock, id: String(message.id) }); seen(); }
      }
    });
  });
  hub.listen(join(dir, '.deepbuild', 'hub.sock'));
  await once(hub, 'listening');
  const call = async (count: number) => { while (calls.length < count) await new Promise<void>((resolve) => { seen = resolve; }); return calls[count - 1]!; };

  const mcp = spawn(process.execPath, [CLI, 'mcp'], { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir }, stdio: ['pipe', 'pipe', 'pipe'] });
  undo.push(() => { mcp.kill('SIGKILL'); hub.close(); for (const { sock } of calls) sock.destroy(); });
  let stderr = '';
  mcp.stderr.setEncoding('utf8').on('data', (text: string) => { stderr += text; });
  const answers = new Map<number, { result?: { isError?: boolean; content?: { text: string }[]; structuredContent?: Record<string, unknown> } }>();
  let answered = () => {};
  let out = '';
  mcp.stdout.setEncoding('utf8').on('data', (text: string) => {
    out += text;
    for (let end = out.indexOf('\n'); end >= 0; end = out.indexOf('\n')) {
      const line = JSON.parse(out.slice(0, end)) as { id: number; result?: { isError?: boolean; content?: { text: string }[]; structuredContent?: Record<string, unknown> } };
      out = out.slice(end + 1);
      answers.set(line.id, line);
    }
    answered();
  });
  const answer = async (id: number) => { while (!answers.has(id) && mcp.exitCode === null) await new Promise<void>((resolve) => { answered = resolve; mcp.once('close', resolve); }); return answers.get(id); };
  const ask = (id: number) => mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'deep_wait', arguments: {} } })}\n`);

  ask(1);
  (await call(1)).sock.write('5\n');
  const failed = await answer(1);
  expect(failed?.result?.isError, `deep mcp's stderr: ${stderr}`).toBe(true);
  expect(JSON.parse(failed!.result!.content![0]!.text)).toMatchObject({ code: 'unavailable', retryable: false });

  ask(2);
  const again = await call(2);
  expect(again.sock).not.toBe(calls[0]!.sock);
  again.sock.write(`${JSON.stringify({ v: 1, id: again.id, result: { reply: 'after' } })}\n`);
  expect((await answer(2))?.result).toMatchObject({ isError: false, structuredContent: { reply: 'after' } });
  expect(stderr).toBe('');
}, 20_000);
