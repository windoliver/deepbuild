import { createHook } from 'node:async_hooks';
import { appendFileSync } from 'node:fs';
import { isMainThread, threadId } from 'node:worker_threads';

const FILE = process.env.DEEP_BENCH_WAKERS;
const names = new Map();
const fired = new Map();
Error.stackTraceLimit = 40;
const frames = () => String(new Error().stack).split('\n').slice(3)
  .map((line) => /\/((?:packages|extensions)\/[^:]+):(\d+):\d+\)?$/.exec(line)).filter(Boolean).slice(0, 3)
  .map((m) => `${m[1]}:${m[2]}`).join(' < ') || 'node';

createHook({
  init(id, type, _trigger, resource) {
    if (type === 'PROMISE') return;
    names.set(id, `${type}${type === 'Timeout' ? ` ${resource._idleTimeout} ms` : ''} ${frames()}`);
  },
  before(id) {
    const name = names.get(id);
    if (name) fired.set(name, (fired.get(name) ?? 0) + 1);
  },
  destroy(id) { names.delete(id); },
}).enable();

const write = () => appendFileSync(FILE, `${JSON.stringify({ thread: threadId, fired: Object.fromEntries(fired) })}\n`);
const channel = new BroadcastChannel('deep-bench-wakers');
channel.unref();
channel.onmessage = write;
if (isMainThread) {
  process.on('SIGUSR2', () => {
    write();
    channel.postMessage('write');
  });
}
