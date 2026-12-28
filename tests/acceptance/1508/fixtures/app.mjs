import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { isIP } from 'node:net';
import { join, resolve } from 'node:path';
import tls from 'node:tls';

const args = process.argv.slice(2);
const value = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const dir = resolve(value('--pid-dir', '.pids'));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `app.${process.pid}`), '');
process.on('SIGTERM', () => process.exit(0));

const port = Number(process.env.web);
if (!Number.isInteger(port) || port <= 0) { console.error(`app: no port in $web (${process.env.web})`); process.exit(64); }
const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy || '';

function trustedBundles() {
  const out = [];
  for (const variable of ['NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE']) {
    const file = process.env[variable];
    if (!file) continue;
    try { out.push(readFileSync(file, 'utf8')); } catch { continue; }
  }
  return out;
}

function tunnelThroughFilter(to) {
  const proxy = new URL(proxyUrl);
  const auth = proxy.username ? { 'proxy-authorization': `Basic ${Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString('base64')}` } : {};
  return new Promise((done, fail) => {
    const req = http.request({ host: proxy.hostname.replace(/^\[|\]$/g, ''), port: Number(proxy.port || 80), method: 'CONNECT', path: to, headers: { host: to, ...auth }, timeout: 10_000 });
    req.on('connect', (res, sock) => done({ status: res.statusCode, sock }));
    req.on('response', (res) => { res.resume(); done({ status: res.statusCode, sock: undefined }); });
    req.on('timeout', () => req.destroy(Error('CONNECT timed out')));
    req.on('error', fail);
    req.end();
  });
}

async function callThroughFilter(q) {
  const variable = q.get('var') ?? '';
  const held = variable ? process.env[variable] : undefined;
  if (variable && held === undefined) return { error: `the app holds no ${variable}` };
  if (!proxyUrl) return { error: 'the app has no HTTPS_PROXY or https_proxy: no egress filter to send through' };
  const to = q.get('to') ?? '';
  const host = to.slice(0, to.lastIndexOf(':')).replace(/^\[|\]$/g, '');
  const method = q.get('method') ?? 'GET';
  const attempt = q.get('attempt') ?? '';
  const authorization = held !== undefined ? `Bearer ${held}` : q.get('auth') ?? '';
  const body = q.get('body') ?? '';
  let socket;
  try {
    const t = await tunnelThroughFilter(to);
    if (t.status !== 200 || !t.sock) { t.sock?.destroy(); return { status: t.status, upstream: null, error: `the filter answered CONNECT ${t.status}` }; }
    socket = t.sock;
  } catch (e) {
    return { error: `CONNECT through the filter: ${e?.code ?? e?.message ?? e}` };
  }
  let secure;
  try {
    secure = await new Promise((done, fail) => {
      const s = tls.connect({ socket, ca: [...tls.rootCertificates, ...trustedBundles()], ...(isIP(host) ? {} : { servername: host }) });
      s.once('secureConnect', () => done(s));
      s.once('error', fail);
    });
  } catch (e) {
    socket.destroy();
    return { error: `TLS to ${to} through the filter: ${e?.code ?? e?.message ?? e}` };
  }
  const headers = {
    host: to, 'x-dh1508-attempt': attempt, connection: 'close',
    ...(authorization ? { authorization } : {}),
    ...(body ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)) } : {}),
  };
  try {
    return await new Promise((done, fail) => {
      const req = http.request({ createConnection: () => secure, method, path: '/v1/items', headers, timeout: 10_000 }, (res) => {
        res.resume();
        res.on('end', () => done({ status: res.statusCode, upstream: res.headers['x-dh1508-upstream'] ?? null }));
      });
      req.on('timeout', () => req.destroy(Error('request timed out')));
      req.on('error', fail);
      req.end(body || undefined);
    });
  } catch (e) {
    return { error: `${method} ${to}: ${e?.code ?? e?.message ?? e}` };
  } finally {
    secure.destroy();
  }
}

const server = http.createServer(async (req, res) => {
  const send = (body) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const url = new URL(req.url ?? '/', 'http://app.invalid');
  try {
    if (url.pathname === '/health') return send({ ok: true });
    if (url.pathname === '/call') return send(await callThroughFilter(url.searchParams));
  } catch (e) {
    return send({ error: String(e?.message ?? e) });
  }
  res.writeHead(404).end();
});
server.on('error', (error) => { console.error(`app: ${error.message}`); process.exit(65); });
server.listen(port, '127.0.0.1');
