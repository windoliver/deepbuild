import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { connect, type Socket } from 'node:net';

export class PostgresError extends Error {}

const int32 = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const message = (type: string, body: Buffer): Buffer => Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
const cstring = (s: string): Buffer => Buffer.from(`${s}\0`);
const md5 = (s: string | Buffer): string => createHash('md5').update(s).digest('hex');

interface Postgres { query(sql: string): Promise<Record<string, string | null>[]>; close(): void }

export function addressOf(url: string): string {
  try { const u = new URL(url); return `${u.protocol}//${u.host}${u.pathname}`; } catch { return 'an address that is not a URL'; }
}

export async function openPostgres(url: string, signal: AbortSignal): Promise<Postgres> {
  let u: URL, user: string, password: string, database: string;
  try {
    u = new URL(url);
    user = decodeURIComponent(u.username || 'postgres');
    password = decodeURIComponent(u.password);
    database = decodeURIComponent(u.pathname.slice(1) || user);
  } catch { throw new PostgresError(`${addressOf(url)} isn't a Postgres address this check can read`); }
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') throw new PostgresError(`${u.protocol} isn't a Postgres address`);
  const ssl = u.searchParams.get('sslmode'), sslFlag = u.searchParams.get('ssl');
  if ((ssl !== null && !['disable', 'allow', 'prefer'].includes(ssl)) || (sslFlag !== null && !['false', '0', 'off', 'no'].includes(sslFlag.toLowerCase()))) throw new PostgresError(`${addressOf(url)} asks for SSL, which this check doesn't speak, so it doesn't connect`);
  const loopback = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/.test(u.hostname);
  const socket: Socket = connect({ host: u.hostname.replace(/^\[(.*)\]$/, '$1'), port: Number(u.port || 5432), signal });
  let buffered = Buffer.alloc(0);
  const waiting: ((m: { type: string; body: Buffer } | Error) => void)[] = [];
  const queued: ({ type: string; body: Buffer } | Error)[] = [];
  const deliver = (m: { type: string; body: Buffer } | Error): void => { const w = waiting.shift(); if (w) w(m); else queued.push(m); };
  socket.on('data', (chunk: Buffer) => {
    buffered = Buffer.concat([buffered, chunk]);
    while (buffered.length >= 5) {
      const length = buffered.readInt32BE(1);
      if (length < 4) { deliver(new PostgresError(`${addressOf(url)} answered with something that isn't Postgres`)); socket.destroy(); buffered = Buffer.alloc(0); return; }
      if (buffered.length < length + 1) break;
      deliver({ type: String.fromCharCode(buffered[0]!), body: buffered.subarray(5, length + 1) });
      buffered = buffered.subarray(length + 1);
    }
  });
  socket.on('error', (error) => deliver(new PostgresError(`${addressOf(url)} couldn't be reached: ${error.message}`)));
  socket.on('close', () => deliver(new PostgresError('the database closed the connection')));
  const next = async (): Promise<{ type: string; body: Buffer }> => {
    const m = queued.shift() ?? await new Promise<{ type: string; body: Buffer } | Error>((resolve) => waiting.push(resolve));
    if (m instanceof Error) throw m;
    if (m.type === 'E') throw new PostgresError(fieldsOf(m.body).M ?? 'the database refused');
    return m;
  };
  await new Promise<void>((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); }).catch((error: Error) => { throw new PostgresError(`${addressOf(url)} couldn't be reached: ${error.message}`); });
  try {
    const startup = Buffer.concat([int32(196608), cstring('user'), cstring(user), cstring('database'), cstring(database), Buffer.from([0])]);
    socket.write(Buffer.concat([int32(startup.length + 4), startup]));
    let scram: { nonce: string; bare: string; signature?: Buffer } | undefined;
    for (;;) {
      const m = await next();
      if (m.type === 'Z') break;
      if (m.type !== 'R') continue;
      const code = m.body.readInt32BE(0);
      if (code === 3 && !loopback) throw new PostgresError(`${addressOf(url)} asks for the password in clear text over a connection without SSL, which this check doesn't send off this machine`);
      if (code === 3) socket.write(message('p', cstring(password)));
      else if (code === 5) socket.write(message('p', cstring(`md5${md5(Buffer.concat([Buffer.from(md5(password + user)), m.body.subarray(4, 8)]))}`)));
      else if (code === 10) {
        const nonce = randomBytes(18).toString('base64');
        const bare = `n=,r=${nonce}`;
        scram = { nonce, bare };
        const first = Buffer.from(`n,,${bare}`);
        socket.write(message('p', Buffer.concat([cstring('SCRAM-SHA-256'), int32(first.length), first])));
      } else if (code === 11 && scram) {
        const server = m.body.subarray(4).toString('utf8');
        const f = Object.fromEntries(server.split(',').map((p) => [p[0], p.slice(2)]));
        if (!f.r?.startsWith(scram.nonce)) throw new PostgresError('the database answered the sign-in with a nonce of its own');
        const salted = pbkdf2Sync(password.normalize('NFKC'), Buffer.from(f.s!, 'base64'), Math.min(Number(f.i) || 1, 1_000_000), 32, 'sha256');
        const clientKey = createHmac('sha256', salted).update('Client Key').digest();
        const final = `c=biws,r=${f.r}`;
        const auth = `${scram.bare},${server},${final}`;
        const signature = createHmac('sha256', createHash('sha256').update(clientKey).digest()).update(auth).digest();
        scram.signature = createHmac('sha256', createHmac('sha256', salted).update('Server Key').digest()).update(auth).digest();
        socket.write(message('p', Buffer.from(`${final},p=${Buffer.from(clientKey.map((b, i) => b ^ signature[i]!)).toString('base64')}`)));
      } else if (code === 12 && scram) {
        if (m.body.subarray(4).toString('utf8') !== `v=${scram.signature!.toString('base64')}`) throw new PostgresError('the database\'s sign-in proof doesn\'t match');
      } else if (code !== 0) throw new PostgresError(`the database asks for a sign-in this check doesn't do (${code})`);
    }
  } catch (error) {
    socket.destroy();
    throw error instanceof PostgresError ? error : new PostgresError(`${addressOf(url)} answered with something this check can't read as Postgres`);
  }
  return {
    async query(sql) {
      try {
        socket.write(message('Q', cstring(sql)));
        let names: string[] = [];
        const rows: Record<string, string | null>[] = [];
        for (;;) {
          const m = await next();
          if (m.type === 'Z') return rows;
          if (m.type === 'T') {
            names = [];
            let at = 2;
            for (let i = 0; i < m.body.readInt16BE(0); i++) {
              const end = m.body.indexOf(0, at);
              if (end < 0) throw new PostgresError(`${addressOf(url)} answered a query with columns this check can't read`);
              names.push(m.body.subarray(at, end).toString('utf8'));
              at = end + 19;
            }
          } else if (m.type === 'D') {
            const row: Record<string, string | null> = {};
            let at = 2;
            for (const name of names) {
              const length = m.body.readInt32BE(at);
              at += 4;
              row[name] = length < 0 ? null : m.body.subarray(at, at + length).toString('utf8');
              at += Math.max(0, length);
            }
            rows.push(row);
          }
        }
      } catch (error) {
        throw error instanceof PostgresError ? error : new PostgresError(`${addressOf(url)} answered with something this check can't read as Postgres`);
      }
    },
    close() { if (!socket.destroyed) socket.end(message('X', Buffer.alloc(0))); },
  };
}

function fieldsOf(body: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  for (let at = 0; at < body.length && body[at] !== 0;) {
    const end = body.indexOf(0, at + 1);
    if (end < 0) break;
    out[String.fromCharCode(body[at]!)] = body.subarray(at + 1, end).toString('utf8');
    at = end + 1;
  }
  return out;
}
