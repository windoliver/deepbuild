import { createServer } from 'node:http';
import { imported, tell } from './tell.mjs';

process.on('SIGTERM', () => tell({ toldToEnd: true }));

const server = createServer(async (request, response) => {
  const reply = (status, body) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(body)); };
  let body = '';
  for await (const chunk of request.setEncoding('utf8')) body += chunk;
  if (request.url === '/report') return reply(200, { weights: [], capabilities: ['blender-import@5.3.0'] });
  if (request.url !== '/blender-import') return reply(404, {});
  tell({ asked: 'import' });
  const report = JSON.stringify(imported(JSON.parse(body).params.import));
  return reply(200, { outputs: { report: Buffer.from(report).toString('base64') } });
});
server.listen(0, '127.0.0.1', () => process.stdout.write(`listening http://127.0.0.1:${server.address().port}\n`));
