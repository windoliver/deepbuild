import { createRequire, syncBuiltinESMExports } from 'node:module';
import { isMainThread } from 'node:worker_threads';

const require = createRequire(import.meta.url);
const timers = require('node:timers');
const promised = require('node:timers/promises');
const unset = timers.clearTimeout;
const live = new Set();
let off = false;

for (const [set, clear] of [['setTimeout', 'clearTimeout'], ['setInterval', 'clearInterval']]) {
  const start = timers[set];
  const once = set === 'setTimeout';
  timers[set] = globalThis[set] = (callback, ms, ...args) => {
    const timer = start((...given) => {
      if (once) live.delete(timer);
      callback(...given);
    }, ms, ...args);
    if (off) unset(timer);
    else live.add(timer);
    return timer;
  };
  timers[clear] = globalThis[clear] = (timer) => {
    live.delete(timer);
    unset(timer);
  };
}
const sleep = promised.setTimeout;
promised.setTimeout = (...args) => (off ? new Promise(() => undefined) : sleep(...args));
syncBuiltinESMExports();

const stopAll = () => {
  off = true;
  for (const timer of live) unset(timer);
  live.clear();
};
const channel = new BroadcastChannel('deep-bench-floor');
channel.unref();
channel.onmessage = stopAll;
if (isMainThread) {
  process.on('SIGUSR2', () => {
    stopAll();
    channel.postMessage('off');
  });
}
