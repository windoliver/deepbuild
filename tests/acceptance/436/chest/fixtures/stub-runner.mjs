import { appendFileSync, readFileSync } from 'node:fs';
import http from 'node:http';

const here = new URL('./', import.meta.url);
const plan = JSON.parse(readFileSync(new URL('plan.json', here), 'utf8'));
const note = (row) => appendFileSync(new URL('requests.jsonl', here), `${JSON.stringify(row)}\n`);
note({ op: 'start', pid: process.pid });

const server = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (d) => chunks.push(d));
  req.on('end', () => {
    note({ op: 'request', method: req.method, url: req.url, body: Buffer.concat(chunks).toString('utf8') });
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && req.url === '/report') return res.end(JSON.stringify({ weights: [], capabilities: plan.tools }));
    res.statusCode = 404;
    return res.end(JSON.stringify({ error: `the stub runner answers no ${req.url}` }));
  });
});
server.listen(0, '127.0.0.1', () => console.log(`listening http://127.0.0.1:${server.address().port}`));
