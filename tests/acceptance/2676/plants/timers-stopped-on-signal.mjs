if (process.argv.slice(2).join(' ') === 'hub run') {
  const handles = new Set();
  const { setTimeout: later, setInterval: every, clearTimeout: drop, clearInterval: dropEvery } = globalThis;
  const inert = () => ({ ref() { return this; }, unref() { return this; }, hasRef: () => false, refresh() { return this; }, [Symbol.toPrimitive]: () => 0 });
  let stopped = false;
  globalThis.setTimeout = (...args) => { if (stopped) return inert(); const handle = later(...args); handles.add(handle); return handle; };
  globalThis.setInterval = (...args) => { if (stopped) return inert(); const handle = every(...args); handles.add(handle); return handle; };
  process.on('SIGUSR2', () => {
    stopped = true;
    for (const handle of handles) { drop(handle); dropEvery(handle); }
  });
}
