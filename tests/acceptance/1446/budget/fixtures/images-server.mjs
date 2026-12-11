import { createCipheriv, createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { crc32, deflateSync } from 'node:zlib';

const [log] = process.argv.slice(2);
const clock = () => performance.timeOrigin + performance.now();
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, sum]);
}

function opaqueNoisePng(prompt, seed, width, height) {
  const row = 1 + width * 3;
  const key = createHash('sha256').update(`${prompt}\n${seed}\n${width}x${height}`).digest();
  const raw = createCipheriv('aes-256-ctr', key, Buffer.alloc(16)).update(Buffer.alloc(row * height));
  for (let y = 0; y < height; y++) raw[y * row] = 0;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 0 })), chunk('IEND', Buffer.alloc(0))]);
}

const server = createServer((req, res) => {
  const received = clock();
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    const call = { method: req.method, path: req.url, received };
    let body = {};
    try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { body = {}; }
    const size = /^(\d+)x(\d+)$/.exec(String(body.size ?? ''));
    if (req.method !== 'POST' || !String(req.url).endsWith('/images/generations') || !size || typeof body.prompt !== 'string') {
      appendFileSync(log, `${JSON.stringify({ ...call, status: 404 })}\n`);
      res.writeHead(404, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'no such route' }));
      return;
    }
    const seed = Number.isInteger(body.seed) ? body.seed : 0;
    const png = opaqueNoisePng(body.prompt, seed, Number(size[1]), Number(size[2]));
    const answer = Buffer.from(JSON.stringify({ created: Math.floor(Date.now() / 1000), data: [{ b64_json: png.toString('base64') }] }));
    Object.assign(call, { status: 200, model: body.model, prompt: body.prompt, size: body.size, seed: body.seed ?? null, steps: body.num_inference_steps ?? null, bytes: answer.length, png_bytes: png.length, png_sha256: createHash('sha256').update(png).digest('hex') });
    res.on('finish', () => appendFileSync(log, `${JSON.stringify({ ...call, finished: clock() })}\n`));
    call.answered = clock();
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': String(answer.length) }).end(answer);
  });
});

server.listen(0, '127.0.0.1', () => process.stdout.write(`${JSON.stringify({ port: server.address().port })}\n`));
