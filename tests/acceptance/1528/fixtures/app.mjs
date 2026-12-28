import { createServer } from 'node:http';

const variant = process.argv[2] ?? 'fixed';
const ACCOUNTS = { ana: 'test-only-ana', ben: 'test-only-ben' };
const LOGS = { 1: { id: 1, owner: 'ana', book: 'Middlemarch' }, 2: { id: 2, owner: 'ben', book: 'Kindred' } };
const scriptSecret = ['sk', 'test', `deep1528fixture${'x'.repeat(16)}`].join('-');
const mapSecret = ['AK', 'IA', 'DEEPTESTFIXTURE0'].join('');
const seen = [];

const page = '<!doctype html><html><head><title>Reading log</title><script src="/app.js"></script></head><body><h1>Reading log</h1></body></html>\n';
const script = () => [
  'console.log("reading log");',
  ...(variant === 'secret-in-script' ? [`const key = "${scriptSecret}";`] : []),
  '//# sourceMappingURL=app.js.map',
  '',
].join('\n');
const sourceMap = () => JSON.stringify({
  version: 3,
  file: 'app.js',
  sources: ['src/app.ts'],
  sourcesContent: [variant === 'secret-in-map' ? `const key = "${mapSecret}";\nconsole.log("reading log");\n` : 'console.log("reading log");\n'],
  mappings: '',
});

const userOf = (req) => {
  const m = /(?:^|;\s*)session=([a-z]+)-token(?:;|$)/.exec(req.headers.cookie ?? '');
  return m && m[1] in ACCOUNTS ? m[1] : null;
};
const send = (res, status, body, type = 'application/json') => {
  res.writeHead(status, { 'content-type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const bodyOf = (req) => new Promise((resolve) => {
  let text = '';
  req.on('data', (d) => { text += d; });
  req.on('end', () => {
    try { resolve(JSON.parse(text || '{}')); } catch { resolve({}); }
  });
});

const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://fixture').pathname;
  if (path === '/__seen') return send(res, 200, seen);
  seen.push({ method: req.method, path, cookie: Boolean(req.headers.cookie) });
  if (req.method === 'GET' && path === '/') return send(res, 200, page, 'text/html');
  if (req.method === 'GET' && path === '/app.js') return send(res, 200, script(), 'text/javascript');
  if (req.method === 'GET' && path === '/app.js.map') return send(res, 200, sourceMap());
  if (variant === 'static') return send(res, 404, { error: 'not found' });
  if (req.method === 'POST' && path === '/signin') {
    const { user, password } = await bodyOf(req);
    if (variant === 'no-signin' || ACCOUNTS[user] === undefined || ACCOUNTS[user] !== password) return send(res, 401, { error: 'wrong user or password' });
    res.setHeader('set-cookie', `session=${user}-token; HttpOnly; Path=/`);
    return send(res, 200, { user });
  }
  const user = userOf(req);
  if (path === '/api/logs' && req.method === 'GET') {
    const allowed = variant === 'backwards' ? user === null : user !== null;
    if (!allowed) return send(res, 401, { error: 'sign in' });
    return send(res, 200, Object.values(LOGS).filter((r) => user === null || r.owner === user));
  }
  const one = /^\/api\/logs\/(\d+)$/.exec(path);
  if (one && (req.method === 'GET' || req.method === 'PATCH')) {
    const row = LOGS[one[1]];
    if (!row) return send(res, 404, { error: 'no such row' });
    if (user === null) return send(res, 401, { error: 'sign in' });
    if (row.owner !== user && variant !== 'shared-rows') return send(res, 403, { error: 'not yours' });
    if (req.method === 'PATCH') await bodyOf(req);
    return send(res, 200, row);
  }
  return send(res, 404, { error: 'not found' });
});

server.listen(0, '127.0.0.1', () => {
  process.stdout.write(`${server.address().port}\n`);
});
process.on('SIGTERM', () => server.close(() => process.exit(0)));
