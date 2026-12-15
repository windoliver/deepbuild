import { execFileSync } from 'node:child_process';
import net from 'node:net';
import readline from 'node:readline';

const [, , socket, cwd] = process.argv;
const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).trim();
const conns = new Map();
let opened = 0;
let calls = 0;

const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const parsed = (raw) => { try { return JSON.parse(raw); } catch { return undefined; } };

function open(n) {
  const id = ++opened;
  const sock = net.connect(socket);
  const conn = { sock, waiting: new Map() };
  let buffer = '';
  let greeted = false;
  let told = false;
  const tell = (line) => { if (!told) { told = true; say({ n, ...line }); } };
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = parsed(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      if (!line) continue;
      if (!greeted) {
        greeted = true;
        sock.write(`${JSON.stringify({ v: 1, hello: 'mcp', parent: { pid: process.pid, start }, cwd })}\n`);
      } else if (!told) {
        if (typeof line.role === 'string') conns.set(id, conn);
        tell(typeof line.role === 'string' ? { conn: id, role: line.role } : { failed: JSON.stringify(line) });
      } else if (conn.waiting.has(line.id)) {
        const asked = conn.waiting.get(line.id);
        conn.waiting.delete(line.id);
        say({ n: asked, reply: line });
      }
    }
  });
  const gone = (why) => {
    tell({ failed: why });
    for (const asked of conn.waiting.values()) say({ n: asked, failed: why });
    conn.waiting.clear();
    conns.delete(id);
  };
  sock.on('error', (error) => gone(error.code ?? error.message));
  sock.on('close', () => gone('the connection closed'));
}

function call(n, id, method, params) {
  const conn = conns.get(id);
  if (!conn) return say({ n, failed: `no open connection ${id}` });
  const asked = `standin-${++calls}`;
  conn.waiting.set(asked, n);
  conn.sock.write(`${JSON.stringify({ v: 1, id: asked, method, params })}\n`);
}

function close(n, id) {
  conns.get(id)?.sock.destroy();
  say({ n, closed: id });
}

readline.createInterface({ input: process.stdin }).on('line', (raw) => {
  const command = parsed(raw);
  if (command?.op === 'open') open(command.n);
  else if (command?.op === 'call') call(command.n, command.conn, command.method, command.params);
  else if (command?.op === 'close') close(command.n, command.conn);
});
process.stdin.on('end', () => process.exit(0));
