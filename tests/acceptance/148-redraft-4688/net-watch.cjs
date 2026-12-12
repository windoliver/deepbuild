const fs = require('node:fs');
const net = require('node:net');
const dns = require('node:dns');
const dgram = require('node:dgram');
const { syncBuiltinESMExports } = require('node:module');
const { threadId } = require('node:worker_threads');

const file = process.env.NET_WATCH_LOG;
const note = (entry) => {
  if (!file) return;
  try {
    fs.appendFileSync(file, `${JSON.stringify({ pid: process.pid, thread: threadId, at: Date.now(), ...entry })}\n`);
  } catch {
    return;
  }
};

const wrapped = (original, before) => {
  const wrapper = function (...args) {
    before(args);
    return original.apply(this, args);
  };
  for (const key of Reflect.ownKeys(original)) {
    if (key === 'length' || key === 'name' || key === 'prototype') continue;
    Object.defineProperty(wrapper, key, Object.getOwnPropertyDescriptor(original, key));
  }
  return wrapper;
};

const destination = (args) => {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (first && typeof first === 'object') return { path: first.path ?? null, host: first.host ?? null, port: first.port ?? null };
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first, host: null, port: null };
  return { path: null, host: typeof args[1] === 'string' ? args[1] : null, port: first ?? null };
};

net.Socket.prototype.connect = wrapped(net.Socket.prototype.connect, (args) => note({ kind: 'connect', ...destination(args) }));

for (const name of ['lookup', 'lookupService', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname', 'resolveMx', 'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse']) {
  for (const holder of [dns, dns.promises]) {
    if (typeof holder[name] !== 'function') continue;
    holder[name] = wrapped(holder[name], (args) => note({ kind: 'dns', call: name, host: String(args[0]) }));
  }
}

for (const name of ['send', 'connect']) {
  dgram.Socket.prototype[name] = wrapped(dgram.Socket.prototype[name], (args) => note({ kind: 'udp', call: name, ports: args.filter((a) => typeof a === 'number') }));
}

if (typeof globalThis.fetch === 'function') {
  globalThis.fetch = wrapped(globalThis.fetch, (args) => note({ kind: 'fetch', url: String(args[0]?.url ?? args[0]) }));
}

syncBuiltinESMExports();
note({ kind: 'loaded' });
