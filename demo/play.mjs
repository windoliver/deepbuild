import { spawn, execFileSync } from 'node:child_process';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';

const folder = resolve(process.argv[2] || join(import.meta.dirname, 'book'));
const dist = join(folder, 'dist');
const args = [join(import.meta.dirname, 'build.mjs'), folder];
if (existsSync(join(dist, 'receipt.json'))) execFileSync(process.execPath, args, { stdio: 'inherit' });
else execFileSync(resolve(import.meta.dirname, '../scripts/lease'), [process.execPath, ...args], { stdio: 'inherit' });
const { receipt } = JSON.parse(readFileSync(join(dist, 'receipt.json')));
const paths = new Set(receipt.files.map(f => f.path));
const types = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json',
  '.png': 'image/png', '.mp4': 'video/mp4',
};
const server = createServer((req, res) => {
  const path = req.url.split('?')[0].slice(1) || 'index.html';
  if (!paths.has(path)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' });
  createReadStream(join(dist, 'web', path)).on('error', () => res.destroy()).pipe(res);
});
server.listen(0, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
  console.log('Open', url, 'in a WebGPU browser. Press Control-C to stop.');
  if (process.platform === 'darwin' && process.stdout.isTTY) spawn('open', [url]);
});
