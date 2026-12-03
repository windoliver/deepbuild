import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';

const cwd = process.cwd();
mkdirSync(join(cwd, '.pids'), { recursive: true });
writeFileSync(join(cwd, '.pids', `server.${process.pid}`), '');
process.on('SIGTERM', () => process.exit(0));

const flags = JSON.parse(readFileSync(join(cwd, 'build.json'), 'utf8')).flags;
const has = (flag) => flags.includes(flag);
const port = Number(process.env.web);

const darkInk = has('dark-333') ? '#333333' : has('dark-4.5') ? '#e12d94' : '#eeeeee';
const narrowActions = has('overlap-12') ? '#actions { gap: 0 } #pay { margin-left: -12px }'
  : has('stacked') ? '#actions { flex-direction: column; align-items: flex-start; gap: 8px }'
  : has('pay-wraps') ? '#pay { position: static }' : '';
const css = `
html, body { margin: 0; padding: 0 }
body { font: 16px/1.5 sans-serif; color: #222222; background: #ffffff }
.page { position: relative; overflow-x: clip }
#actions { display: flex; gap: 8px; margin: 0 }
button { font: 16px sans-serif; width: 100px; height: 32px; color: #000000; background: #dddddd; border: 0; margin: 0; padding: 0 }
${has('pay-at-500') || has('pay-wraps') ?'#pay { position: absolute; left: 500px }' : ''}
@media (prefers-color-scheme: dark) { body { color: ${darkInk}; background: #111111 } }
@media (max-width: 500px) { ${narrowActions} }
`;
const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head>
<body><div class="page">${body}</div></body></html>`;

const cart = () => page('Cart', `
<h1>Cart</h1>
<p>Tea $18.00</p>
<section aria-label="Actions"><form id="actions" method="post" action="/pay">
<button id="add" type="button">Add tea</button>
${has('no-pay') ? '' : '<button id="pay" type="submit">Pay</button>'}
</form></section>`);
const order = (id) => page('Order', `
<h1>Order placed</h1>
<p role="status" aria-label="Order">Order ${id}</p>`);

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const html = (text) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(text); };
  if (url.pathname === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (url.pathname === '/cart') return html(cart());
  if (url.pathname === '/pay' && req.method === 'POST') { res.writeHead(303, { location: `/order/${randomBytes(6).toString('hex')}` }); res.end(); return; }
  const placed = /^\/order\/([0-9a-f]+)$/.exec(url.pathname);
  if (placed) return html(order(placed[1]));
  res.writeHead(404); res.end('not found');
}).listen(port, '127.0.0.1');
