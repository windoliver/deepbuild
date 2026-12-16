import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Refused, readInput } from '../erode/plate.mjs';
import { hydro } from './hydro.mjs';

function positive(name, v, fallback) {
  const x = v ?? fallback;
  if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0) throw new Refused(`${name} is ${JSON.stringify(v)}, not a number above 0`);
  return x;
}

function paramsOf(p) {
  if (typeof p !== 'object' || p === null) throw new Refused('the job has no params');
  const width = p.width ?? {};
  if (typeof width !== 'object' || width === null || Array.isArray(width)) throw new Refused('width is no {a, b}');
  const b = width.b ?? 0.5;
  if (typeof b !== 'number' || !Number.isFinite(b) || b < 0) throw new Refused(`width.b is ${JSON.stringify(width.b)}, not a number from 0`);
  return { threshold: positive('threshold', p.threshold), width: { a: positive('width.a', width.a, 2), b }, freeboard: positive('freeboard', p.freeboard) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {}, out } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const p = paramsOf(params);
  const from = inputs.heights === undefined ? undefined : Buffer.from(inputs.heights, 'base64');
  const wrote = hydro(readInput(from, params), p);
  if (typeof out === 'string') {
    for (const [n, b] of Object.entries(wrote)) writeFileSync(join(out, n), b);
    answer = { files: Object.keys(wrote) };
  } else {
    answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
  }
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `hydro: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
