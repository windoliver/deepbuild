import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { isMainThread, Worker } from 'node:worker_threads';

const dir = process.env.DH2645_PROBE;
const target = process.env.DH2645_TRANSCRIPT;

const wrap = (owner, name, make) => {
  const was = owner[name];
  const wrapped = make(was);
  for (const key of Object.getOwnPropertySymbols(was)) Object.defineProperty(wrapped, key, Object.getOwnPropertyDescriptor(was, key));
  owner[name] = wrapped;
};

async function install(dir, target) {
  const require = createRequire(import.meta.url);
  const fs = require('node:fs');
  const fsp = require('node:fs/promises');
  const counts = new BigInt64Array(new SharedArrayBuffer(16));
  const named = (path) => {
    if (typeof path === 'string') return resolve(path) === target;
    if (path instanceof URL) return path.protocol === 'file:' && resolve(decodeURIComponent(path.pathname)) === target;
    if (Buffer.isBuffer(path)) return resolve(path.toString('utf8')) === target;
    return false;
  };
  const length = (value) => (typeof value === 'string' ? Buffer.byteLength(value) : value && typeof value.byteLength === 'number' ? value.byteLength : 0);
  let nested = 0;
  const add = (n) => {
    if (nested > 0 || !(n > 0)) return;
    Atomics.add(counts, 0, BigInt(n));
    Atomics.add(counts, 1, 1n);
  };
  const handles = new WeakSet();
  const fds = new Set();
  const track = (path, fd) => {
    if (named(path)) fds.add(fd);
    else fds.delete(fd);
  };
  const ours = (path) => named(path) || (typeof path === 'number' && fds.has(path)) || handles.has(path);

  const openHandle = fsp.open;
  wrap(fsp, 'open', (was) => async function open(path, ...rest) {
    const handle = await was.call(this, path, ...rest);
    if (named(path)) handles.add(handle);
    return handle;
  });
  const sample = await openHandle(process.execPath, 'r');
  const proto = Object.getPrototypeOf(sample);
  await sample.close();
  for (const name of ['read', 'readv']) {
    wrap(proto, name, (was) => async function (...args) {
      const result = await was.apply(this, args);
      if (handles.has(this)) add(result?.bytesRead ?? 0);
      return result;
    });
  }
  wrap(proto, 'readFile', (was) => async function (...args) {
    const result = await was.apply(this, args);
    if (handles.has(this)) add(length(result));
    return result;
  });
  wrap(fsp, 'readFile', (was) => async function readFile(path, ...rest) {
    const result = await was.call(this, path, ...rest);
    if (ours(path)) add(length(result));
    return result;
  });

  wrap(fs, 'openSync', (was) => function openSync(path, ...rest) {
    const fd = was.call(this, path, ...rest);
    track(path, fd);
    return fd;
  });
  wrap(fs, 'open', (was) => function open(path, ...rest) {
    const callback = rest.pop();
    if (typeof callback !== 'function') return was.call(this, path, ...rest, callback);
    return was.call(this, path, ...rest, (error, fd) => {
      if (!error) track(path, fd);
      callback(error, fd);
    });
  });
  wrap(fs, 'closeSync', (was) => function closeSync(fd, ...rest) {
    fds.delete(fd);
    return was.call(this, fd, ...rest);
  });
  wrap(fs, 'close', (was) => function close(fd, ...rest) {
    fds.delete(fd);
    return was.call(this, fd, ...rest);
  });
  wrap(fs, 'readSync', (was) => function readSync(fd, ...rest) {
    const n = was.call(this, fd, ...rest);
    if (fds.has(fd)) add(n);
    return n;
  });
  wrap(fs, 'read', (was) => function read(fd, ...rest) {
    const callback = rest.pop();
    if (typeof callback !== 'function') return was.call(this, fd, ...rest, callback);
    return was.call(this, fd, ...rest, (error, n, buffer) => {
      if (!error && fds.has(fd)) add(n);
      callback(error, n, buffer);
    });
  });
  wrap(fs, 'readFileSync', (was) => function readFileSync(path, ...rest) {
    const mine = ours(path);
    nested += 1;
    let result;
    try {
      result = was.call(this, path, ...rest);
    } finally {
      nested -= 1;
    }
    if (mine) add(length(result));
    return result;
  });
  wrap(fs, 'readFile', (was) => function readFile(path, ...rest) {
    const callback = rest.pop();
    if (typeof callback !== 'function') return was.call(this, path, ...rest, callback);
    const mine = ours(path);
    return was.call(this, path, ...rest, (error, data) => {
      if (!error && mine) add(length(data));
      callback(error, data);
    });
  });
  syncBuiltinESMExports();

  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc');
  const worker = new Worker(new URL('./probe-worker.mjs', import.meta.url), { workerData: { dir, counts }, execArgv: [] });
  worker.on('message', (message) => {
    if (message !== 'collect') return;
    gc();
    gc();
    worker.postMessage('collected');
  });
  worker.on('error', (error) => fs.writeFileSync(join(dir, 'failed.json'), JSON.stringify({ pid: process.pid, error: String(error) })));
  worker.on('exit', (code) => fs.writeFileSync(join(dir, 'failed.json'), JSON.stringify({ pid: process.pid, error: `the probe's worker exited with code ${code}` })));
  worker.unref();
  fs.writeFileSync(join(dir, 'ready.tmp'), JSON.stringify({ pid: process.pid }));
  fs.renameSync(join(dir, 'ready.tmp'), join(dir, 'ready.json'));
}

if (isMainThread && dir && target) {
  delete process.env.DH2645_PROBE;
  delete process.env.DH2645_TRANSCRIPT;
  delete process.env.NODE_OPTIONS;
  await install(dir, resolve(target));
}
