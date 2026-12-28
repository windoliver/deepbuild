import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const [mode = 'frames', argument = '', handedLog = ''] = process.argv.slice(2);
const failsAt = mode === 'fails_at' ? Number(argument) : -1;
const relayTo = mode === 'relay' ? argument : '';

let over = false;
const say = (message, then) => process.stdout.write(`${JSON.stringify(message)}\n`, then);
function fail(text) {
  if (over) return;
  over = true;
  if (helper) helper.kill();
  say({ error: text }, () => process.exit(1));
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(type, body) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])) >>> 0, 0);
  return Buffer.concat([head, body, tail]);
}
function pngOf(bgra, width, height) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const to = y * (stride + 1) + 1;
    const from = y * stride;
    for (let x = 0; x < stride; x += 4) {
      raw[to + x] = bgra[from + x + 2];
      raw[to + x + 1] = bgra[from + x + 1];
      raw[to + x + 2] = bgra[from + x];
      raw[to + x + 3] = bgra[from + x + 3];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

let job = null;
let written = 0;
let helper = null;
let helperLines = '';
let ended = false;

function helperSaid(line) {
  let reply;
  try { reply = JSON.parse(line).reply; } catch { return fail(`the build's encode tool answered a line that isn't JSON: ${line.slice(0, 160)}`); }
  if (reply === null || typeof reply !== 'object') return fail(`the build's encode tool answered ${line.slice(0, 160)}`);
  if (reply.error !== undefined || reply.refused !== undefined) return fail(`the build's encode tool failed: ${line.slice(0, 300)}`);
  if (reply.ready !== undefined) return say({ ready: true });
  if (Number.isSafeInteger(reply.frame) && reply.seconds !== undefined) { written++; return say({ frame: reply.frame }); }
  over = true;
  say({ done: true, frames: written, report: { relayed: written } }, () => process.exit(0));
}

function openRelay(message) {
  helper = spawn(relayTo, ['encode-tool'], { stdio: ['pipe', 'pipe', 'ignore'] });
  helper.on('error', (e) => fail(`the build's encode tool didn't start: ${e.message}`));
  helper.on('exit', () => { if (!over) fail('the build\'s encode tool ended before the file was whole'); });
  helper.stdout.on('data', (d) => {
    helperLines += d.toString('utf8');
    for (let at = helperLines.indexOf('\n'); at >= 0; at = helperLines.indexOf('\n')) {
      const line = helperLines.slice(0, at);
      helperLines = helperLines.slice(at + 1);
      if (line.trim() !== '') helperSaid(line);
    }
  });
  helper.stdin.on('error', () => undefined);
  const params = message.params ?? {};
  helper.stdin.write(`${JSON.stringify({
    op: 'export.part', codec: params.codec, rate: message.frame_rate, quality: params.quality ?? 'standard', grain: false,
    keyframe_interval: params.keyframe_interval ?? null, size: message.size, frames: message.frames, first: message.first ?? 0,
    out: message.out, format: 'nv12',
  })}\n`);
}

function open(message) {
  if (job) return fail('a second open');
  const [w, h] = Array.isArray(message.size) ? message.size : [];
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1) return fail(`the open names no size: ${JSON.stringify(message.size)}`);
  if (typeof message.out !== 'string' || !message.out) return fail('the open names no out');
  job = { w, h, out: message.out };
  if (relayTo) {
    if (message.format !== 'nv12') return fail(`the relay takes nv12 frames, not ${JSON.stringify(message.format)}`);
    return openRelay(message);
  }
  if (message.format !== 'bgra8') return fail(`this tool takes bgra8 frames, not ${JSON.stringify(message.format)}`);
  mkdirSync(message.out, { recursive: true });
  say({ ready: true });
}

function frame(head, bytes) {
  if (!job) return fail('a frame came before the open');
  const k = head.frame;
  if (!Number.isSafeInteger(k) || k < 0) return fail(`a frame names no index: ${JSON.stringify(head)}`);
  if (handedLog) appendFileSync(handedLog, `${k}\n`);
  if (k === failsAt) return fail(`the plan: this tool fails at frame ${k}`);
  if (relayTo) {
    helper.stdin.write(`${JSON.stringify({ frame: k, bytes: bytes.length, key: head.key === true })}\n`);
    helper.stdin.write(bytes);
    return undefined;
  }
  if (bytes.length !== job.w * job.h * 4) return fail(`frame ${k} holds ${bytes.length} bytes, not ${job.w * job.h * 4}`);
  writeFileSync(join(job.out, `${String(k).padStart(6, '0')}.png`), pngOf(bytes, job.w, job.h));
  written++;
  return say({ frame: k });
}

function end() {
  if (!job) return fail('the end came before the open');
  if (over) return undefined;
  ended = true;
  if (relayTo) return helper.stdin.write(`${JSON.stringify({ end: true })}\n`);
  over = true;
  return say({ done: true, frames: written, report: { written } }, () => process.exit(0));
}

let buffer = Buffer.alloc(0);
let waiting = null;
function drain() {
  while (!over) {
    if (waiting) {
      if (buffer.length < waiting.bytes) return;
      const head = waiting;
      const bytes = Buffer.from(buffer.subarray(0, head.bytes));
      buffer = buffer.subarray(head.bytes);
      waiting = null;
      frame(head, bytes);
      continue;
    }
    const at = buffer.indexOf(10);
    if (at < 0) return;
    const line = buffer.subarray(0, at).toString('utf8');
    buffer = buffer.subarray(at + 1);
    if (line.trim() === '') continue;
    let message;
    try { message = JSON.parse(line); } catch { fail(`a line that isn't JSON: ${line.slice(0, 120)}`); return; }
    if (message === null || typeof message !== 'object') { fail(`a line that isn't an object: ${line.slice(0, 120)}`); return; }
    if (message.op === 'open') open(message);
    else if (message.end === true) end();
    else if (Number.isSafeInteger(message.frame) && Number.isSafeInteger(message.bytes) && message.bytes >= 0) waiting = message;
    else { fail(`a message this tool doesn't read: ${line.slice(0, 120)}`); return; }
  }
}
process.stdin.on('data', (data) => {
  buffer = buffer.length ? Buffer.concat([buffer, data]) : data;
  drain();
});
process.stdin.on('end', () => { if (!over && !ended) { if (helper) helper.kill(); process.exit(1); } });
process.stdin.on('error', () => process.exit(1));
