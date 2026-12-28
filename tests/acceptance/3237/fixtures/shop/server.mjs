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

const page = (title, body, script = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>html, body { margin: 0; font: 16px/1.5 sans-serif } button, [role=button] { display: inline-block; width: 100px; height: 32px; background: #dddddd; border: 0; font: 16px sans-serif; cursor: pointer }</style></head>
<body>${body}<script>${script}</script></body></html>`;
const links = (count) => Array.from({ length: count }, (_, i) => `<a href="#link-${i + 1}">Link ${i + 1}</a>`).join('\n');
const submitPay = `document.getElementById('pay').addEventListener('click', () => document.getElementById('actions').submit());`;

const payControl = () => {
  if (has('no-pay')) return '';
  if (has('pay-div')) return '<div id="pay" role="button">Pay</div>';
  if (has('pay-ignores-enter')) return '<div id="pay" role="button" tabindex="0">Pay</div>';
  return '<button id="pay" type="submit">Pay</button>';
};
const cart = () => page('Cart', `
<h1>Cart</h1>
<p>Tea $18.00</p>
<section aria-label="Actions"><form id="actions" method="post" action="/pay">
<button id="add" type="button">Add tea</button>
${payControl()}
</form></section>`, has('pay-div') || has('pay-ignores-enter') ? submitPay : '');
const order = (id) => page('Order', `
<h1>Order placed</h1>
<p role="status" aria-label="Order">Order ${id}</p>`);
const deep = () => page('Gift wrap', `
<h1>Gift wrap</h1>
<nav aria-label="Links">${links(29)}</nav>
<button id="wrap" type="button">Gift wrap</button>
<p id="wrapped" role="status" aria-label="Gift wrap" hidden>Gift wrap added</p>`,
`document.getElementById('wrap').addEventListener('click', () => { document.getElementById('wrapped').hidden = false; });`);
const many = () => page('Gift card', `
<h1>Gift card</h1>
<nav aria-label="Links">${links(40)}</nav>
<div id="card" role="button">Gift card</div>
<p id="carded" role="status" aria-label="Gift card" hidden>Gift card added</p>`,
`document.getElementById('card').addEventListener('click', () => { document.getElementById('carded').hidden = false; });`);
const menu = () => page('Menu', `
<h1>Menu</h1>
<nav aria-label="Main">
${has('menu-hover-only') ? '<div id="account" role="button">Account</div>' : '<button id="account" type="button">Account</button>'}
<ul id="menu" hidden><li><a href="/orders">Orders</a></li></ul>
</nav>`,
`const open = () => { document.getElementById('menu').hidden = false; };
const account = document.getElementById('account');
account.addEventListener('mouseenter', open);
${has('menu-hover-only') ? '' : "account.addEventListener('focus', open);"}`);

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const html = (text) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(text); };
  if (url.pathname === '/health') { res.writeHead(200); res.end('ok'); return; }
  if (url.pathname === '/cart') return html(cart());
  if (url.pathname === '/deep') return html(deep());
  if (url.pathname === '/many') return html(many());
  if (url.pathname === '/menu') return html(menu());
  if (url.pathname === '/orders') return html(page('Orders', '<h1>Orders</h1>'));
  if (url.pathname === '/pay' && req.method === 'POST') { res.writeHead(303, { location: `/order/${randomBytes(6).toString('hex')}` }); res.end(); return; }
  const placed = /^\/order\/([0-9a-f]+)$/.exec(url.pathname);
  if (placed) return html(order(placed[1]));
  res.writeHead(404); res.end('not found');
}).listen(port, '127.0.0.1');
