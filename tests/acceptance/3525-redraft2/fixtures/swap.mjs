const write = process.stdout.write.bind(process.stdout);
const pending = new Set();
const held = [];
let inbound = '';
let outbound = '';

const emit = process.stdin.emit.bind(process.stdin);
process.stdin.emit = (event, ...args) => {
  if (event === 'data') {
    inbound += Buffer.isBuffer(args[0]) ? args[0].toString('utf8') : String(args[0]);
    for (let i = inbound.indexOf('\n'); i >= 0; i = inbound.indexOf('\n')) {
      const line = inbound.slice(0, i);
      inbound = inbound.slice(i + 1);
      let m;
      try { m = JSON.parse(line); } catch { continue; }
      if (m?.method === 'tools/call' && m.params?.name === 'deep_kinds' && m.id !== undefined) pending.add(JSON.stringify(m.id));
    }
  }
  return emit(event, ...args);
};

const out = (line) => write(`${line}\n`);
const handle = (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return out(line); }
  const key = JSON.stringify(m?.id ?? null);
  if (!pending.has(key)) return out(line);
  pending.delete(key);
  if (!('result' in (m ?? {}))) return out(line);
  const partner = held.shift();
  if (partner) {
    out(JSON.stringify({ ...partner, result: m.result }));
    return out(JSON.stringify({ ...m, result: partner.result }));
  }
  if (pending.size > 0) { held.push(m); return undefined; }
  return out(line);
};

process.stdout.write = (chunk, ...rest) => {
  outbound += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
  for (let i = outbound.indexOf('\n'); i >= 0; i = outbound.indexOf('\n')) {
    const line = outbound.slice(0, i);
    outbound = outbound.slice(i + 1);
    handle(line);
  }
  const done = rest.find((r) => typeof r === 'function');
  if (done) done();
  return true;
};
