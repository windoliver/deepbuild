import http from 'node:http';

const port = Number(process.env.web);
if (!Number.isInteger(port) || port <= 0) {
  process.stderr.write(`app: no port in $web (${process.env.web})\n`);
  process.exit(64);
}
process.on('SIGTERM', () => process.exit(0));
const server = http.createServer((req, res) => {
  res.writeHead(req.url === '/health' ? 200 : 404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ ok: req.url === '/health' }));
});
server.listen(port, '127.0.0.1', () => process.stdout.write(`listening ${port}\n`));
