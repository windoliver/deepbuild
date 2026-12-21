import { appendFileSync, readFileSync } from 'node:fs';
import http from 'node:http';

const beside = (name) => new URL(name, import.meta.url);
const capabilities = JSON.parse(readFileSync(beside('capabilities.json'), 'utf8'));
const held = capabilities.map((tool) => `/${tool.split('@')[0]}`);

const server = http.createServer((request, response) => {
  const reply = (status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)); };
  if (request.method === 'POST') appendFileSync(beside('posts.log'), `${request.url}\n`);
  request.resume();
  request.on('end', () => {
    if (request.method === 'GET' && request.url === '/report') return reply(200, { weights: [], capabilities });
    if (request.method === 'POST' && held.includes(request.url)) return reply(500, { error: 'this stand-in runner imports nothing' });
    return reply(404, {});
  });
});
server.listen(0, '127.0.0.1', () => process.stdout.write(`listening http://127.0.0.1:${server.address().port}\n`));
