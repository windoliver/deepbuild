import { randomBytes } from 'node:crypto';
import http from 'node:http';

const port = Number(process.env.web);
process.on('SIGTERM', () => process.exit(0));

const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title></head>
<body><main>${body}</main></body></html>`;

const cart = page('Cart', `
<h1>Cart</h1>
<p>Tea $18.00</p>
<section aria-label="Actions"><form method="post" action="/pay">
<button id="add" type="button">Add tea</button>
<button id="pay" type="submit">Pay</button>
</form></section>`);
const order = (id) => page('Order', `
<h1>Order placed</h1>
<p role="status" aria-label="Order">Order ${id}</p>`);

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const html = (text) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(text); };
  if (url.pathname === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (url.pathname === '/cart') return html(cart);
  if (url.pathname === '/pay' && req.method === 'POST') { res.writeHead(303, { location: `/order/${randomBytes(6).toString('hex')}` }); res.end(); return; }
  const placed = /^\/order\/([0-9a-f]+)$/.exec(url.pathname);
  if (placed) return html(order(placed[1]));
  res.writeHead(404); res.end('not found');
}).listen(port, '127.0.0.1');
