import { existsSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';

const { dir, counts } = workerData;
const rss = () => process.memoryUsage.rss();
const put = (name, value) => {
  writeFileSync(join(dir, `${name}.tmp`), JSON.stringify(value));
  renameSync(join(dir, `${name}.tmp`), join(dir, `${name}.json`));
};

let window = 1;
let phase = 'idle';
let base = 0;
let peak = 0;
let bytes = 0n;
let calls = 0n;
let samples = 0;
let sampler;

const sample = () => {
  samples += 1;
  const now = rss();
  if (now > peak) peak = now;
};

const look = () => {
  if (phase === 'idle' && existsSync(join(dir, `start-${window}`))) {
    phase = 'collecting';
    parentPort.postMessage('collect');
  } else if (phase === 'window' && existsSync(join(dir, `end-${window}`))) {
    clearInterval(sampler);
    sample();
    put(`ended-${window}`, { pid: process.pid, base, peak, samples, bytes: Number(Atomics.load(counts, 0) - bytes), calls: Number(Atomics.load(counts, 1) - calls) });
    window += 1;
    phase = 'idle';
    look();
  }
};

parentPort.on('message', (message) => {
  if (message !== 'collected' || phase !== 'collecting') return;
  phase = 'window';
  base = rss();
  peak = base;
  samples = 0;
  bytes = Atomics.load(counts, 0);
  calls = Atomics.load(counts, 1);
  // deadline: samples the process's resident memory every 2 ms between a window's start and end marks; it waits on nothing
  sampler = setInterval(sample, 2);
  put(`started-${window}`, { pid: process.pid, base, bytes: Number(bytes) });
  look();
});

put('worker', { pid: process.pid });
// deadline: looks for the test's start and end marks every 10 ms, so a mark is seen without fs.watch in a worker thread; it waits on nothing
setInterval(look, 10);
look();
