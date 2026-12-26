import { spawn } from 'node:child_process';
import net from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../../cli/dist/main.js', import.meta.url));

export function mcpHub(home: string, said: (message: { [key: string]: any }, sock: net.Socket) => void): net.Server {
  return net.createServer((sock) => {
    let greeted = false;
    let buffer = '';
    sock.on('error', () => undefined);
    sock.write('{"v":1,"hello":"hub"}\n');
    sock.setEncoding('utf8').on('data', (text: string) => {
      buffer += text;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const message = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        if (greeted) said(message, sock);
        else { greeted = true; sock.write('{"v":1,"role":"mcp"}\n'); }
      }
    });
  }).listen(join(home, '.deepbuild', 'hub.sock'));
}

export function deepMcp(home: string) {
  const child = spawn(process.execPath, [CLI, 'mcp'], { cwd: home, env: { PATH: process.env.PATH, HOME: home, TMPDIR: home }, stdio: ['pipe', 'pipe', 'pipe'] });
  const mcp = { child, stderr: '' };
  child.stderr.setEncoding('utf8').on('data', (text: string) => { mcp.stderr += text; });
  return mcp;
}
