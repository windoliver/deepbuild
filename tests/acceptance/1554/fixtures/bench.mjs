import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { Worker } from 'node:worker_threads';

const { reader, url, iterations, worker } = JSON.parse(readFileSync(new URL('bench.json', import.meta.url), 'utf8'));
const readers = {
  thread: async () => (await import(url)).threadInstructions,
  missing: async () => () => null,
  zero: async () => () => 0,
};
const read = await readers[reader]();
const source = 'function work(n) { let h = 2166136261; for (let i = 0; i < n; i++) h = Math.imul(h ^ i, 16777619); return h >>> 0; }';
const work = new Function(`${source} return work;`)();
let helper = null;
if (worker) {
  helper = new Worker(`${source}\nconst { parentPort } = require('node:worker_threads');\nparentPort.on('message', (n) => parentPort.postMessage(work(n)));`, { eval: true });
  helper.postMessage(1);
  await once(helper, 'message');
} else {
  work(1);
}
const before = read();
const out = helper ? (helper.postMessage(iterations), (await once(helper, 'message'))[0]) : work(iterations);
const after = read();
await helper?.terminate();
const hash = Number.isSafeInteger(before) && Number.isSafeInteger(after) ? after - before : null;
console.log(JSON.stringify({ out, hash }));
